# Checkout API — card payments with stock control

NestJS backend for a single-product checkout: the customer picks a product, enters card and
delivery data, pays through a payment gateway sandbox and sees the final status with the stock
updated. Hexagonal architecture, Railway Oriented Programming with `neverthrow`, PostgreSQL and
AWS Lambda.

| | |
|---|---|
| **App (frontend)** | https://main.d86yopmznjvlk.amplifyapp.com |
| **API** | https://2iwyztijhe.execute-api.us-east-1.amazonaws.com/api/v1 |
| **Swagger** | https://2iwyztijhe.execute-api.us-east-1.amazonaws.com/api/v1/docs |
| **Frontend repo** | `<URL_REPO_FRONT>` |

---

## 1. Deployment architecture (AWS `us-east-1`)

```mermaid
flowchart LR
  U[Browser] -->|HTTPS| A[Amplify Hosting<br/>React SPA]
  U -->|HTTPS · card data only| G[(Payment gateway<br/>tokenization)]
  A -->|HTTPS /api/v1| H[API Gateway<br/>HTTP API]
  H --> L[AWS Lambda<br/>NestJS · Node 22 · arm64<br/>deployed with AWS SAM]
  L -->|SSL :5432| R[(Amazon RDS<br/>PostgreSQL 16<br/>checkout-db)]
  L -->|HTTPS · private key| G
  G -.->|webhook POST /payments/events| H
```

| Layer | Service | Notes |
|---|---|---|
| Frontend | Amplify Hosting | Static SPA served over HTTPS |
| API entry | API Gateway (HTTP API) | Single `ANY /{proxy+}` route, throttling 25 req/s, burst 50 |
| Compute | AWS Lambda | `nodejs22.x`, `arm64`, 1024 MB, 29 s timeout, handler `dist/lambda.handler` |
| Database | Amazon RDS PostgreSQL 16 | Instance `checkout-db`, `db.t4g.micro`, encrypted storage, SSL connections |

**Where the data lives.** All persistent data — products and stock, customers, transactions
and deliveries — is stored in RDS PostgreSQL. The Lambda is stateless; it only keeps a small
connection pool (`max: 3`) per warm container. Card numbers and CVCs are never stored anywhere
in this system (see [Payment flow](#4-payment-flow)).

**Credentials are never in the repo.** The connection string reaches the Lambda as the
`DatabaseUrl` SAM parameter, declared with `NoEcho: true` (as are the gateway private key and
secrets), and is exposed to the function only as an environment variable. `.env.example` only
contains local defaults and placeholders.

---

## 2. Code architecture

### Hexagonal (ports & adapters)

```
src/
├── domain/                          # Pure business rules, no framework or I/O
│   ├── models/                      # Product, Customer, Transaction, Delivery
│   ├── services/pricing.ts          # Quantity limits, stock check, amount calculation
│   ├── ports/                       # Interfaces the domain depends on
│   │   ├── repositories.ts          #   Product/Customer/Transaction/Delivery repositories
│   │   ├── payment-gateway.ts       #   PaymentGateway
│   │   └── app-config.ts            #   AppConfig
│   └── errors.ts                    # DomainError: the failure track of every use case
├── application/
│   ├── shared.ts                    # requireFound helper, TransactionDetails
│   └── use-cases/                   # CreateTransaction, GetTransaction, SettleTransaction,
│                                    # HandlePaymentEvent and read-only queries
├── infrastructure/                  # Adapters
│   ├── config/load-config.ts        # Env loading, fails fast on missing variables
│   ├── persistence/                 # PostgreSQL repositories (node-postgres) + mappers
│   ├── payment/                     # Gateway REST adapter, integrity/event signatures
│   ├── http/                        # Controllers, DTOs, presenters, Result → HTTP mapping
│   └── infrastructure.module.ts     # Binds ports to adapters
├── app.module.ts                    # Use cases, controllers, global throttler
├── bootstrap.ts                     # Shared app setup: helmet, CORS, validation, Swagger
├── main.ts                          # Local HTTP server
└── lambda.ts                        # Lambda handler (@codegenie/serverless-express)
db/migrations/001_init.sql           # Schema
scripts/                             # migrate.ts, seed.ts, package-lambda.sh
template.yaml                        # AWS SAM template
```

Controllers only validate input and translate results to HTTP. Business logic lives in the use
cases, which depend on ports (injected through Nest tokens such as `PAYMENT_GATEWAY`), never on
concrete adapters. Swapping PostgreSQL or the gateway means writing a new adapter, not touching
the domain.

### Railway Oriented Programming with `neverthrow`

Every repository, gateway call and use case returns `ResultAsync<T, DomainError>` instead of
throwing. Steps are chained with `andThen` / `map`; the first failure switches to the error
track and the remaining steps are skipped. Side effects like logging use `andTee` / `orTee` so
they never alter the result. The HTTP layer unwraps the result once, at the end of the railway
(`infrastructure/http/result-to-http.ts`), mapping each `DomainError` code to a status
(`NOT_FOUND` → 404, `VALIDATION` → 400, `OUT_OF_STOCK` → 409, `PAYMENT_GATEWAY` → 502,
`PERSISTENCE` → 500, `INVALID_SIGNATURE` → 401).

From `src/application/use-cases/create-transaction.use-case.ts`:

```ts
execute(
  input: CreateTransactionInput,
): ResultAsync<TransactionDetails, DomainError> {
  return validateQuantity(input.quantity)
    .asyncAndThen(() => this.products.findById(input.productId))
    .andThen(requireFound<Product>('Producto'))
    .andThen((product) => ensureStock(product, input.quantity))
    .andThen((product) =>
      this.customers
        .upsertByEmail(input.customer)
        .map((customer) => ({ product, customer })),
    )
    .andThen(({ product, customer }) =>
      this.createPendingTransaction(input, product, customer),
    )
    .andThen((ctx) => this.createDelivery(input, ctx))
    .andThen((ctx) => this.charge(input, ctx))
    .andThen((transaction) =>
      this.deliveries
        .findByTransactionId(transaction.id)
        .map((delivery) => ({ transaction, delivery })),
    );
}
```

Inside `charge`, a gateway failure is recovered with `orElse` and turned into an `ERROR`
transaction, so the client always gets a final, persisted answer instead of a lost payment.

---

## 3. Payment flow

1. **Acceptance tokens.** The SPA calls `GET /payments/acceptance-tokens`; the API fetches the
   terms and personal-data acceptance tokens from the gateway using the public key.
2. **Client-side tokenization.** The SPA sends the card directly to the gateway and receives a
   `tok_…` token. Card number and CVC never reach this API or the database.
3. **PENDING transaction.** `POST /transactions` validates the quantity (1–5) and stock, upserts
   the customer by email, computes the amounts **on the server**
   (`price × quantity + BASE_FEE_IN_CENTS + DELIVERY_FEE_IN_CENTS`), stores the transaction in
   `PENDING` with a unique reference (`TX-<timestamp>-<random>`) and creates its delivery in
   `PENDING`.
4. **Integrity signature.** The card token is charged with the private key and the signature
   `SHA256(reference + amountInCents + currency + integritySecret)`, so the amount cannot be
   tampered with.
5. **Polling.** If the gateway answers `PENDING`, the gateway id is stored and the SPA polls
   `GET /transactions/:id`. While the transaction is `PENDING` each poll queries the gateway; a
   gateway hiccup returns the stored transaction instead of failing.
6. **Idempotent settlement.** On a final status the transaction is moved with
   `UPDATE … WHERE id = $1 AND status = 'PENDING'`. If no row is updated it was already settled
   (by a poll or the webhook) and no side effect runs again.
7. **Atomic stock decrement.** On `APPROVED`:
   `UPDATE products SET stock = stock - $2 WHERE id = $1 AND stock >= $2`. If it succeeds the
   delivery becomes `ASSIGNED`; if stock ran out concurrently the delivery is `CANCELLED` and a
   warning is logged. On `DECLINED` / `VOIDED` / `ERROR` the delivery is `CANCELLED` and stock
   is untouched.
8. **Webhook with checksum.** `POST /payments/events` recomputes
   `SHA256(values of signature.properties + timestamp + eventsSecret)`, compares it in constant
   time (`timingSafeEqual`), finds the transaction by reference and settles it through the same
   idempotent path. Invalid checksums return 401.

---

## 4. Endpoints

Base path: `/api/v1`. The full contract (DTOs, validation rules, examples, error responses) is
in [Swagger](https://2iwyztijhe.execute-api.us-east-1.amazonaws.com/api/v1/docs).

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Health check (not throttled) |
| GET | `/products` | Products with available stock |
| GET | `/products/:id` | Product detail and stock |
| POST | `/transactions` | Create a PENDING transaction + delivery and charge the card token |
| GET | `/transactions/:id` | Transaction status; syncs with the gateway while PENDING |
| GET | `/customers/:id` | Customer with masked email and phone |
| GET | `/deliveries/:id` | Delivery status |
| GET | `/payments/acceptance-tokens` | Terms and personal-data acceptance tokens |
| POST | `/payments/events` | Gateway webhook, checksum verified (not throttled) |

All `:id` parameters must be UUIDs.

---

## 5. Data model

Schema: [`db/migrations/001_init.sql`](db/migrations/001_init.sql). Every table also has
`created_at` and `updated_at` (`TIMESTAMPTZ`).

```mermaid
erDiagram
  PRODUCTS ||--o{ TRANSACTIONS : "is bought in"
  CUSTOMERS ||--o{ TRANSACTIONS : pays
  TRANSACTIONS ||--|| DELIVERIES : generates
  CUSTOMERS ||--o{ DELIVERIES : receives
  PRODUCTS ||--o{ DELIVERIES : ships

  PRODUCTS {
    uuid id PK
    varchar name "120"
    text description
    text image_url
    int price_in_cents "CHECK > 0"
    int stock "CHECK >= 0"
    timestamptz created_at
    timestamptz updated_at
  }
  CUSTOMERS {
    uuid id PK
    varchar full_name "120"
    varchar email UK "160"
    varchar phone "20"
    timestamptz created_at
    timestamptz updated_at
  }
  TRANSACTIONS {
    uuid id PK
    varchar reference UK "64"
    enum status "PENDING|APPROVED|DECLINED|VOIDED|ERROR, indexed"
    int quantity "CHECK > 0"
    int product_amount_in_cents
    int base_fee_in_cents
    int delivery_fee_in_cents
    int total_amount_in_cents
    char currency "3, default COP"
    varchar gateway_transaction_id UK "64, nullable"
    text status_message "nullable"
    varchar card_brand "20, nullable"
    char card_last_four "4, nullable"
    uuid product_id FK
    uuid customer_id FK
    timestamptz created_at
    timestamptz updated_at
  }
  DELIVERIES {
    uuid id PK
    enum status "PENDING|ASSIGNED|CANCELLED"
    varchar address_line "200"
    varchar city "80"
    varchar region "80"
    varchar postal_code "12, nullable"
    varchar phone "20"
    uuid transaction_id FK "UNIQUE"
    uuid customer_id FK
    uuid product_id FK
    timestamptz created_at
    timestamptz updated_at
  }
```

Amounts are integers in COP cents. Of the card, only brand and last four digits (returned by
the gateway) are stored. A `schema_migrations` table is created by `scripts/migrate.ts` to track
applied migrations.

---

## 6. Security (OWASP)

| Control | Implementation |
|---|---|
| Security headers | `helmet` with CSP, HSTS (1 year, `includeSubDomains`, `preload`); `x-powered-by` disabled |
| CORS | Only origins in `CORS_ORIGINS`, methods `GET`/`POST`, header `Content-Type` |
| Throttling | `@nestjs/throttler`: 60 req/min per client IP (`trust proxy` so the real IP is used behind API Gateway) + API Gateway 25 req/s, burst 50 |
| Strict validation | Global `ValidationPipe` with `whitelist` + `forbidNonWhitelisted`; DTO rules for names, emails, Colombian phones, postal codes, `tok_…` card tokens, 1–36 installments, 1–5 units; UUID pipe on path params |
| Injection | Parameterized SQL (`$1, $2…`) in every repository and script |
| Amount tampering | Amounts recomputed server-side and signed with the integrity secret |
| Webhook authenticity | Checksum verified with constant-time comparison |
| Card data | Tokenized in the browser; the API only receives the token, stores brand + last four |
| Data exposure | `GET /customers/:id` masks email and phone; errors return codes and messages, no stack traces |
| Transport | HTTPS on Amplify and API Gateway; SSL between Lambda and RDS |
| Secrets | Only via environment variables / SAM `NoEcho` parameters; app fails fast if one is missing |
| Logging | Use-case logs contain only ids, references, statuses, amounts and quantities — no card, email, phone or address |

---

## 7. Logs and observability

Nest's `Logger` writes to stdout, which Lambda ships to **CloudWatch Logs**.

| Use case | What is logged |
|---|---|
| `CreateTransaction` | Transaction created (id, reference, status, total, currency, productId, quantity); gateway response (reference, gateway id, status); gateway failure → transaction marked `ERROR` (warn) |
| `GetTransaction` | Transaction synced with the gateway while PENDING (reference, status) |
| `SettleTransaction` | Transaction settled (reference, status); settlement skipped because it was already final (debug); stock decremented (productId, quantity); APPROVED without stock to decrement (warn); delivery assigned / cancelled (reference, transactionId, status) |
| `HandlePaymentEvent` | Payment event received (reference, status); event rejected for invalid signature (warn) |
| HTTP layer | Errors mapped to 5xx (`PAYMENT_GATEWAY`, `PERSISTENCE`) with their cause |

Tail production logs:

```bash
sam logs --stack-name checkout-api --tail
```

---

## 8. Run locally

Requirements: Node 22, Docker.

```bash
# 1. PostgreSQL
docker run -d --name checkout-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=checkout -p 5432:5432 postgres:16

# 2. Environment
cp .env.example .env          # set your gateway sandbox keys

# 3. Install, migrate, seed, run
npm install
npm run db:migrate
npm run db:seed               # 3 demo products
npm run start:dev             # http://localhost:3000/api/v1/docs
```

### Environment variables

| Variable | Required | Description |
|---|---|---|
| `PORT` | No (3000) | Local HTTP port |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `DATABASE_SSL` | No (`false`) | `true` to connect with SSL (RDS) |
| `CORS_ORIGINS` | No (`http://localhost:5173`) | Comma-separated allowed origins |
| `BASE_FEE_IN_CENTS` | No (300000) | Fixed base fee added to every order, COP cents |
| `DELIVERY_FEE_IN_CENTS` | No (1000000) | Delivery fee, COP cents |
| `PAYMENT_API_URL` | Yes | Payment gateway REST base URL (sandbox) |
| `PAYMENT_PUBLIC_KEY` | Yes | Gateway public key, e.g. `pub_stagtest_xxx` |
| `PAYMENT_PRIVATE_KEY` | Yes | Gateway private key, e.g. `prv_stagtest_xxx` |
| `PAYMENT_INTEGRITY_SECRET` | Yes | Secret for the transaction integrity signature |
| `PAYMENT_EVENTS_SECRET` | Yes | Secret for verifying webhook checksums |

---

## 9. Tests

Jest + ts-jest, unit tests for domain, use cases, repositories (mocked `Queryable`), gateway
adapter and HTTP layer. A global 80% threshold makes the run fail if coverage drops.

```bash
npm run test:cov
```

```
Test Suites: 9 passed, 9 total
Tests:       96 passed, 96 total
Statements   : 100% ( 522/522 )
Branches     : 98.4% ( 123/125 )
Functions    : 100% ( 165/165 )
Lines        : 100% ( 432/432 )
```

Excluded from coverage: `*.module.ts`, `main.ts`, `lambda.ts`, `bootstrap.ts`, `index.ts` and
test utilities.

---

## 10. Deploy to AWS

Prerequisites: AWS CLI and AWS SAM CLI configured for `us-east-1`.

### 10.1 Create the RDS instance

```bash
# Security group allowing PostgreSQL
VPC_ID=$(aws ec2 describe-vpcs --filters Name=isDefault,Values=true \
  --query 'Vpcs[0].VpcId' --output text)

SG_ID=$(aws ec2 create-security-group --group-name checkout-db-sg \
  --description "PostgreSQL for checkout-api" --vpc-id "$VPC_ID" \
  --query GroupId --output text)

aws ec2 authorize-security-group-ingress --group-id "$SG_ID" \
  --protocol tcp --port 5432 --cidr 0.0.0.0/0

# PostgreSQL 16 instance
aws rds create-db-instance \
  --db-instance-identifier checkout-db \
  --engine postgres --engine-version 16 \
  --db-instance-class db.t4g.micro \
  --allocated-storage 20 --storage-encrypted \
  --master-username checkout_admin \
  --master-user-password '<STRONG_PASSWORD>' \
  --db-name checkout \
  --vpc-security-group-ids "$SG_ID" \
  --publicly-accessible

aws rds wait db-instance-available --db-instance-identifier checkout-db
aws rds describe-db-instances --db-instance-identifier checkout-db \
  --query 'DBInstances[0].Endpoint.Address' --output text
```

### 10.2 Run migrations against RDS

```bash
DATABASE_URL='postgresql://checkout_admin:<STRONG_PASSWORD>@<RDS_ENDPOINT>:5432/checkout' \
DATABASE_SSL=true npm run db:migrate

DATABASE_URL='postgresql://checkout_admin:<STRONG_PASSWORD>@<RDS_ENDPOINT>:5432/checkout' \
DATABASE_SSL=true npm run db:seed
```

### 10.3 Build and deploy the Lambda

```bash
npm run package:lambda   # nest build + production node_modules into .lambda/
sam deploy --guided      # stack name: checkout-api, region: us-east-1
```

`sam deploy --guided` asks for the parameters in `template.yaml`:

| Parameter | NoEcho | Default | Description |
|---|---|---|---|
| `DatabaseUrl` | ✔ | — | `postgresql://user:password@host:5432/checkout` (RDS endpoint) |
| `CorsOrigins` | | — | Comma-separated SPA origins, e.g. the Amplify URL |
| `PaymentApiUrl` | | sandbox URL | Gateway REST base URL |
| `PaymentPublicKey` | | — | `pub_stagtest_xxx` |
| `PaymentPrivateKey` | ✔ | — | `prv_stagtest_xxx` |
| `PaymentIntegritySecret` | ✔ | — | Integrity signature secret |
| `PaymentEventsSecret` | ✔ | — | Webhook checksum secret |
| `BaseFeeInCents` | | 300000 | Base fee, COP cents |
| `DeliveryFeeInCents` | | 1000000 | Delivery fee, COP cents |

The template sets `DATABASE_SSL=true` and `NODE_ENV=production` on the function. Stack outputs
`ApiUrl` and `SwaggerUrl` give the deployed URLs. Do not let SAM save `NoEcho` values into a
committed `samconfig.toml`.

### 10.4 Update a parameter

Pass the parameter that changes. Values passed on the command line replace the
`parameter_overrides` saved in `samconfig.toml`; omitted parameters of an existing stack keep
their previous value. Review the change set SAM prints before confirming.

```bash
sam deploy --stack-name checkout-api \
  --parameter-overrides CorsOrigins=https://main.d86yopmznjvlk.amplifyapp.com
```

### 10.5 Network decisions

- **Lambda outside a VPC.** The function must call the payment gateway on the public internet.
  Inside a VPC that would require a NAT Gateway (fixed hourly cost plus data processing); outside
  the VPC it has internet egress for free.
- **RDS publicly accessible, but protected.** Because the Lambda has no VPC or fixed IP, RDS has
  to accept connections from the internet on port 5432. It is protected by a strong master
  password, SSL connections (RDS for PostgreSQL 16 enforces `rds.force_ssl` by default) and
  encrypted storage. For a production system, see the trade-offs below.

---

## 11. Technical decisions and trade-offs

- **Hexagonal + ROP:** explicit error tracks and ports make use cases easy to unit test with
  mocks; the cost is more boilerplate than plain services with exceptions.
- **Raw SQL with `pg` instead of an ORM:** full control over atomic, conditional updates
  (idempotent settlement, stock decrement); the cost is manual mapping.
- **Polling + webhook:** polling gives the SPA an answer without depending on webhook delivery;
  the webhook covers clients that leave. Both share one idempotent settlement path.
- **Stock decremented on approval, not reserved at creation:** no reservation cleanup needed; in
  a race the last approved payment can end with a cancelled delivery (logged as a warning).
- **Lambda outside VPC + public RDS:** avoids NAT Gateway cost for a test project; production
  would use a VPC, private RDS, RDS Proxy and a NAT or VPC endpoints.
- **SSL without certificate verification:** the pool uses `rejectUnauthorized: false`, so
  traffic is encrypted but the RDS certificate is not pinned; bundling the RDS CA would close
  this.
- **Secrets as `NoEcho` parameters → env vars:** simple and kept out of the repo; Secrets
  Manager or SSM Parameter Store would add rotation and auditing.
- **Small connection pool (3) per container:** keeps RDS connections bounded as Lambda scales.

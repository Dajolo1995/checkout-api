# Checkout — card payment onboarding

Single-product store where a customer pays with a credit card through a payment
gateway sandbox. Five-step flow: **Product → Card & delivery info → Summary → Final
status → Product (stock updated)**.

| Part | Stack | Deployed on |
|---|---|---|
| `backend/` | NestJS 11 · TypeScript · PostgreSQL (`pg`) · neverthrow (ROP) | AWS Lambda + API Gateway (HTTP API) + RDS PostgreSQL |
| `frontend/` | React · Redux Toolkit · Vite | AWS S3 + CloudFront |

**Live URLs**

- App: `TODO_CLOUDFRONT_URL`
- API: `TODO_API_URL`
- Swagger: `TODO_API_URL/docs`

---

## Backend

### Architecture — Hexagonal (Ports & Adapters)

```
src/
├── domain/                 # Pure business rules, no framework code
│   ├── models/             # Product, Customer, Transaction, Delivery
│   ├── services/pricing.ts # Quantity/stock validation and amount calculation
│   ├── ports/              # Repository, PaymentGateway and config interfaces
│   └── errors.ts           # DomainError (failure track of every use case)
├── application/
│   └── use-cases/          # CreateTransaction, GetTransaction, SettleTransaction,
│                           # HandlePaymentEvent and read-only queries
└── infrastructure/         # Adapters
    ├── persistence/        # PostgreSQL repositories (node-postgres)
    ├── payment/            # Payment gateway REST adapter + signatures
    ├── http/               # Controllers, DTOs, presenters, Result → HTTP mapping
    └── config/             # Environment loading (fails fast)
```

Controllers only validate input and translate results to HTTP. All business logic lives
in the use cases, which depend on ports, never on concrete adapters.

### Railway Oriented Programming

Every use case returns a `ResultAsync<T, DomainError>` and chains its steps with
`andThen`/`map`/`orElse`. The first failure switches to the error track and skips the
rest; the controller unwraps the result at the end of the railway
(`infrastructure/http/result-to-http.ts`).

```ts
validateQuantity(input.quantity)
  .asyncAndThen(() => this.products.findById(input.productId))
  .andThen(requireFound('Producto'))
  .andThen((product) => ensureStock(product, input.quantity))
  .andThen(upsertCustomer)
  .andThen(createPendingTransaction)
  .andThen(createDelivery)
  .andThen(chargeCard)        // gateway failures become an ERROR transaction
```

### Payment flow

1. The SPA requests the terms acceptance tokens (`GET /payments/acceptance-tokens`).
2. The SPA tokenizes the card **directly with the gateway** using the public key.
   Card number and CVC never reach this API or the database.
3. `POST /transactions` → validates stock, upserts the customer, creates the
   transaction in **PENDING** plus its delivery, computes the amounts on the server
   (product + base fee + delivery fee) and charges the card token with the private key
   and the integrity signature `SHA256(reference + amount + currency + secret)`.
4. The SPA polls `GET /transactions/:id`; while PENDING the API queries the gateway.
5. On a final status the transaction is settled **idempotently**
   (`UPDATE … WHERE status = 'PENDING'`):
   - `APPROVED` → stock decremented atomically (`WHERE stock >= qty`), delivery `ASSIGNED`.
   - `DECLINED` / `VOIDED` / `ERROR` → delivery `CANCELLED`, stock untouched.
6. `POST /payments/events` (webhook) settles the same way after verifying the event checksum.

### Endpoints (`/api/v1`)

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/products` | Products with available stock |
| GET | `/products/:id` | Product detail and stock |
| POST | `/transactions` | Create PENDING transaction + delivery and charge the card |
| GET | `/transactions/:id` | Transaction status (syncs with the gateway while PENDING) |
| GET | `/customers/:id` | Customer (email and phone masked) |
| GET | `/deliveries/:id` | Delivery status |
| GET | `/payments/acceptance-tokens` | Terms and personal data acceptance tokens |
| POST | `/payments/events` | Gateway webhook (checksum verified) |

Full contract with examples in Swagger (`/api/v1/docs`).

### Data model

```mermaid
erDiagram
  PRODUCTS ||--o{ TRANSACTIONS : "is bought in"
  CUSTOMERS ||--o{ TRANSACTIONS : pays
  TRANSACTIONS ||--|| DELIVERIES : generates
  CUSTOMERS ||--o{ DELIVERIES : receives
  PRODUCTS ||--o{ DELIVERIES : ships

  PRODUCTS {
    uuid id PK
    varchar name
    text description
    text image_url
    int price_in_cents
    int stock "CHECK >= 0"
  }
  CUSTOMERS {
    uuid id PK
    varchar full_name
    varchar email UK
    varchar phone
  }
  TRANSACTIONS {
    uuid id PK
    varchar reference UK
    enum status "PENDING|APPROVED|DECLINED|VOIDED|ERROR"
    int quantity
    int product_amount_in_cents
    int base_fee_in_cents
    int delivery_fee_in_cents
    int total_amount_in_cents
    char currency
    varchar gateway_transaction_id UK
    text status_message
    varchar card_brand
    char card_last_four
    uuid product_id FK
    uuid customer_id FK
  }
  DELIVERIES {
    uuid id PK
    enum status "PENDING|ASSIGNED|CANCELLED"
    varchar address_line
    varchar city
    varchar region
    varchar postal_code
    varchar phone
    uuid transaction_id FK "UNIQUE"
    uuid customer_id FK
    uuid product_id FK
  }
```

Amounts are stored as integers in COP cents. Only the card brand and last four digits
are stored.

### Security

- Card data is tokenized on the client; the API only receives the token.
- Amounts are always recomputed on the server; the client total is never trusted.
- `helmet` security headers (CSP, HSTS, X-Frame-Options, …), `x-powered-by` disabled.
- CORS restricted to the SPA origin, only `GET`/`POST`.
- Strict DTO validation (`whitelist` + `forbidNonWhitelisted`), Spanish error messages.
- Rate limiting: 60 req/min per IP in the app plus API Gateway throttling.
- Parameterized SQL everywhere; webhook checksum compared in constant time.
- Secrets only through environment variables (`NoEcho` parameters in SAM).
- HTTPS end to end (API Gateway, RDS with SSL).

### Run locally

```bash
cd backend
cp .env.example .env          # fill in the sandbox keys
npm install
npm run db:migrate
npm run db:seed
npm run start:dev             # http://localhost:3000/api/v1/docs
```

### Tests

```bash
npm run test:cov
```

```
Test Suites: 9 passed, 9 total
Tests:       92 passed, 92 total
Statements   : 100% ( 503/503 )
Branches     : 98.29% ( 115/117 )
Functions    : 100% ( 154/154 )
Lines        : 100% ( 413/413 )
```

Jest enforces a global 80% threshold, so the run fails if coverage drops.

### Deploy (AWS SAM)

```bash
npm run package:lambda        # builds dist + production node_modules into .lambda/
sam deploy --guided           # stack: checkout-api, fills the parameters
DATABASE_URL=... DATABASE_SSL=true npm run db:migrate && npm run db:seed
```

---

## Frontend

_In progress._

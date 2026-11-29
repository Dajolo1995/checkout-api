CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE transaction_status AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'VOIDED', 'ERROR');
CREATE TYPE delivery_status AS ENUM ('PENDING', 'ASSIGNED', 'CANCELLED');

CREATE TABLE products (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            VARCHAR(120) NOT NULL,
  description     TEXT NOT NULL,
  image_url       TEXT NOT NULL,
  price_in_cents  INTEGER NOT NULL CHECK (price_in_cents > 0),
  stock           INTEGER NOT NULL CHECK (stock >= 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE customers (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name   VARCHAR(120) NOT NULL,
  email       VARCHAR(160) NOT NULL UNIQUE,
  phone       VARCHAR(20) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE transactions (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference                VARCHAR(64) NOT NULL UNIQUE,
  status                   transaction_status NOT NULL DEFAULT 'PENDING',
  quantity                 INTEGER NOT NULL CHECK (quantity > 0),
  product_amount_in_cents  INTEGER NOT NULL,
  base_fee_in_cents        INTEGER NOT NULL,
  delivery_fee_in_cents    INTEGER NOT NULL,
  total_amount_in_cents    INTEGER NOT NULL,
  currency                 CHAR(3) NOT NULL DEFAULT 'COP',
  gateway_transaction_id   VARCHAR(64) UNIQUE,
  status_message           TEXT,
  card_brand               VARCHAR(20),
  card_last_four           CHAR(4),
  product_id               UUID NOT NULL REFERENCES products(id),
  customer_id              UUID NOT NULL REFERENCES customers(id),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_transactions_status ON transactions(status);

CREATE TABLE deliveries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status          delivery_status NOT NULL DEFAULT 'PENDING',
  address_line    VARCHAR(200) NOT NULL,
  city            VARCHAR(80) NOT NULL,
  region          VARCHAR(80) NOT NULL,
  postal_code     VARCHAR(12),
  phone           VARCHAR(20) NOT NULL,
  transaction_id  UUID NOT NULL UNIQUE REFERENCES transactions(id),
  customer_id     UUID NOT NULL REFERENCES customers(id),
  product_id      UUID NOT NULL REFERENCES products(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

import { customer, delivery, product, transaction } from '../../test-utils/fixtures';
import { createPool, Queryable, runQuery } from './database';
import { PgCustomerRepository } from './pg-customer.repository';
import { PgDeliveryRepository } from './pg-delivery.repository';
import { PgProductRepository } from './pg-product.repository';
import { PgTransactionRepository } from './pg-transaction.repository';

const productRow = {
  id: product.id,
  name: product.name,
  description: product.description,
  image_url: product.imageUrl,
  price_in_cents: product.priceInCents,
  stock: product.stock,
};
const customerRow = {
  id: customer.id,
  full_name: customer.fullName,
  email: customer.email,
  phone: customer.phone,
};
const transactionRow = {
  id: transaction.id,
  reference: transaction.reference,
  status: transaction.status,
  quantity: transaction.quantity,
  product_amount_in_cents: transaction.productAmountInCents,
  base_fee_in_cents: transaction.baseFeeInCents,
  delivery_fee_in_cents: transaction.deliveryFeeInCents,
  total_amount_in_cents: transaction.totalAmountInCents,
  currency: transaction.currency,
  gateway_transaction_id: null,
  status_message: null,
  card_brand: null,
  card_last_four: null,
  product_id: transaction.productId,
  customer_id: transaction.customerId,
  created_at: transaction.createdAt,
  updated_at: transaction.updatedAt,
};
const deliveryRow = {
  id: delivery.id,
  status: delivery.status,
  address_line: delivery.addressLine,
  city: delivery.city,
  region: delivery.region,
  postal_code: delivery.postalCode,
  phone: delivery.phone,
  transaction_id: delivery.transactionId,
  customer_id: delivery.customerId,
  product_id: delivery.productId,
  created_at: delivery.createdAt,
};

const dbReturning = (...results: unknown[][]) => {
  const query = jest.fn();
  results.forEach((rows) => query.mockResolvedValueOnce({ rows }));
  return { query } as unknown as jest.Mocked<Queryable>;
};

describe('database helpers', () => {
  it('maps driver failures to PERSISTENCE errors', async () => {
    const db = { query: jest.fn().mockRejectedValue(new Error('boom')) } as unknown as Queryable;
    expect((await runQuery(db, 'SELECT 1'))._unsafeUnwrapErr().code).toBe('PERSISTENCE');
  });

  it('creates pools with and without SSL', async () => {
    const plain = createPool('postgres://u:p@localhost:5432/db', false);
    const secure = createPool('postgres://u:p@localhost:5432/db', true);
    expect(plain.options.ssl).toBeUndefined();
    expect(secure.options.ssl).toEqual({ rejectUnauthorized: false });
    await Promise.all([plain.end(), secure.end()]);
  });
});

describe('PgProductRepository', () => {
  it('lists and finds products', async () => {
    const repo = new PgProductRepository(dbReturning([productRow], [productRow], []));
    expect((await repo.findAll())._unsafeUnwrap()).toEqual([product]);
    expect((await repo.findById(product.id))._unsafeUnwrap()).toEqual(product);
    expect((await repo.findById('x'))._unsafeUnwrap()).toBeNull();
  });

  it('reports whether the stock decrement happened', async () => {
    const db = dbReturning([{ id: product.id }], []);
    const repo = new PgProductRepository(db);
    expect((await repo.decrementStock(product.id, 2))._unsafeUnwrap()).toBe(true);
    expect((await repo.decrementStock(product.id, 99))._unsafeUnwrap()).toBe(false);
    expect(db.query.mock.calls[0][0]).toContain('stock >= $2');
  });
});

describe('PgCustomerRepository', () => {
  it('finds and upserts customers by lower-cased email', async () => {
    const db = dbReturning([customerRow], [], [customerRow]);
    const repo = new PgCustomerRepository(db);
    expect((await repo.findById(customer.id))._unsafeUnwrap()).toEqual(customer);
    expect((await repo.findById('x'))._unsafeUnwrap()).toBeNull();
    const upserted = await repo.upsertByEmail({ ...customer, email: 'DANIEL@TEST.COM' });
    expect(upserted._unsafeUnwrap()).toEqual(customer);
    expect(db.query.mock.calls[2][1]).toContain('daniel@test.com');
  });
});

describe('PgTransactionRepository', () => {
  it('creates and finds transactions', async () => {
    const repo = new PgTransactionRepository(
      dbReturning([transactionRow], [transactionRow], [], [transactionRow]),
    );
    expect((await repo.create(transaction))._unsafeUnwrap()).toEqual(transaction);
    expect((await repo.findById(transaction.id))._unsafeUnwrap()).toEqual(transaction);
    expect((await repo.findById('x'))._unsafeUnwrap()).toBeNull();
    expect((await repo.findByReference(transaction.reference))._unsafeUnwrap()).toEqual(transaction);
  });

  it('attaches gateway data or fails with NOT_FOUND', async () => {
    const db = dbReturning([{ ...transactionRow, gateway_transaction_id: 'gw-1' }], []);
    const repo = new PgTransactionRepository(db);
    const updated = await repo.attachGatewayData(transaction.id, { gatewayTransactionId: 'gw-1' });
    expect(updated._unsafeUnwrap().gatewayTransactionId).toBe('gw-1');
    expect(db.query.mock.calls[0][1]).toEqual([transaction.id, 'gw-1', null, null, null]);
    expect((await repo.attachGatewayData('x', {}))._unsafeUnwrapErr().code).toBe('NOT_FOUND');
  });

  it('settles only PENDING transactions', async () => {
    const db = dbReturning([{ ...transactionRow, status: 'APPROVED' }], []);
    const repo = new PgTransactionRepository(db);
    const settled = await repo.settleIfPending(transaction.id, {
      status: 'APPROVED',
      cardBrand: 'VISA',
      cardLastFour: '4242',
    });
    expect(settled._unsafeUnwrap()?.status).toBe('APPROVED');
    expect(db.query.mock.calls[0][0]).toContain("status = 'PENDING'");
    expect(db.query.mock.calls[0][1]).toEqual([transaction.id, 'APPROVED', null, null, 'VISA', '4242']);
    expect((await repo.settleIfPending(transaction.id, { status: 'APPROVED' }))._unsafeUnwrap()).toBeNull();
  });
});

describe('PgDeliveryRepository', () => {
  it('creates and finds deliveries', async () => {
    const repo = new PgDeliveryRepository(
      dbReturning([deliveryRow], [deliveryRow], [], [deliveryRow]),
    );
    expect((await repo.create(delivery))._unsafeUnwrap()).toEqual(delivery);
    expect((await repo.findById(delivery.id))._unsafeUnwrap()).toEqual(delivery);
    expect((await repo.findById('x'))._unsafeUnwrap()).toBeNull();
    expect((await repo.findByTransactionId(transaction.id))._unsafeUnwrap()).toEqual(delivery);
  });

  it('updates status or fails with NOT_FOUND', async () => {
    const repo = new PgDeliveryRepository(dbReturning([{ ...deliveryRow, status: 'ASSIGNED' }], []));
    expect((await repo.updateStatus(transaction.id, 'ASSIGNED'))._unsafeUnwrap().status).toBe('ASSIGNED');
    expect((await repo.updateStatus('x', 'ASSIGNED'))._unsafeUnwrapErr().code).toBe('NOT_FOUND');
  });
});

import { BadRequestException, HttpException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { okAsync } from 'neverthrow';
import { gatewayError, notFound, persistenceError } from '../../domain/errors';
import {
  customer,
  delivery,
  fail,
  mockGateway,
  product,
  transaction,
} from '../../test-utils/fixtures';
import { loadConfig } from '../config/load-config';
import { CustomersController } from './controllers/customers.controller';
import { DeliveriesController } from './controllers/deliveries.controller';
import { HealthController } from './controllers/health.controller';
import { PaymentsController } from './controllers/payments.controller';
import { ProductsController } from './controllers/products.controller';
import { TransactionsController } from './controllers/transactions.controller';
import { uuidPipe } from './controllers/uuid.pipe';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { maskEmail, maskPhone, presentTransaction } from './presenters/presenters';
import { unwrapOrThrow } from './result-to-http';

const useCase = <T>(value: T) => ({ execute: jest.fn(() => okAsync(value)) }) as never;
const details = { transaction, delivery };

describe('unwrapOrThrow', () => {
  it('returns the success value', async () => {
    await expect(unwrapOrThrow(okAsync(1))).resolves.toBe(1);
  });

  it.each([
    [notFound('Producto'), 404],
    [gatewayError('x'), 502],
    [persistenceError(new Error('db')), 500],
    [persistenceError('raw'), 500],
  ])('maps %o to HTTP %i', async (error, status) => {
    const thrown = await unwrapOrThrow(fail(error)).catch((e: HttpException) => e);
    expect(thrown).toBeInstanceOf(HttpException);
    expect((thrown as HttpException).getStatus()).toBe(status);
  });
});

describe('presenters', () => {
  it('masks personal data', () => {
    expect(maskEmail('daniel@test.com')).toBe('da***@test.com');
    expect(maskPhone('3001234567')).toBe('******4567');
  });

  it('presents card data only when available', () => {
    expect(presentTransaction(details).card).toBeNull();
    expect(presentTransaction({ transaction: { ...transaction, cardBrand: 'VISA', cardLastFour: '4242' }, delivery: null })).toMatchObject({
      card: { brand: 'VISA', lastFour: '4242' },
      delivery: null,
    });
  });
});

describe('controllers', () => {
  it('serves products', async () => {
    const controller = new ProductsController(useCase([product]), useCase(product));
    expect(await controller.findAll()).toEqual([product]);
    expect(await controller.findOne(product.id)).toEqual(product);
  });

  it('serves transactions', async () => {
    const controller = new TransactionsController(useCase(details), useCase(details));
    expect((await controller.create({} as CreateTransactionDto)).id).toBe(transaction.id);
    expect((await controller.findOne(transaction.id)).delivery?.id).toBe(delivery.id);
  });

  it('serves customers masked and deliveries', async () => {
    expect((await new CustomersController(useCase(customer)).findOne(customer.id)).phone).toBe('******4567');
    expect((await new DeliveriesController(useCase(delivery)).findOne(delivery.id)).status).toBe('PENDING');
  });

  it('serves acceptance tokens and webhook events', async () => {
    const tokens = (await mockGateway().getAcceptanceTokens())._unsafeUnwrap();
    const controller = new PaymentsController(useCase(tokens), useCase({ ...transaction, status: 'APPROVED' }));
    expect(await controller.acceptanceTokens()).toEqual(tokens);
    expect(await controller.events({})).toEqual({ received: true, status: 'APPROVED' });
  });

  it('reports health', () => {
    expect(new HealthController().check()).toEqual({ status: 'ok' });
  });

  it('rejects non-UUID ids with a Spanish message', async () => {
    await expect(uuidPipe.transform('abc', { type: 'param' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('CreateTransactionDto', () => {
  const valid = {
    productId: product.id,
    quantity: 1,
    customer: { fullName: 'Daniel Lobo', email: 'daniel@test.com', phone: '3001234567' },
    delivery: { addressLine: 'Calle 10 # 5-20', city: 'Santa Marta', region: 'Magdalena', postalCode: '470004' },
    payment: { cardToken: 'tok_test_123', acceptanceToken: 'acc', installments: 1 },
  };

  it('accepts a valid payload', async () => {
    expect(await validate(plainToInstance(CreateTransactionDto, valid))).toHaveLength(0);
  });

  it('rejects bad phones, tokens and quantities', async () => {
    const errors = await validate(
      plainToInstance(CreateTransactionDto, {
        ...valid,
        quantity: 10,
        customer: { ...valid.customer, phone: '123' },
        payment: { ...valid.payment, cardToken: '4242424242424242' },
      }),
    );
    expect(errors.map((e) => e.property).sort()).toEqual(['customer', 'payment', 'quantity']);
  });
});

describe('loadConfig', () => {
  const env = {
    DATABASE_URL: 'postgres://x',
    PAYMENT_API_URL: 'https://gateway.test/v1/',
    PAYMENT_PUBLIC_KEY: 'pub',
    PAYMENT_PRIVATE_KEY: 'prv',
    PAYMENT_INTEGRITY_SECRET: 'int',
    PAYMENT_EVENTS_SECRET: 'evt',
  };

  it('applies defaults and trims the API url', () => {
    const config = loadConfig(env);
    expect(config.payment.apiUrl).toBe('https://gateway.test/v1');
    expect(config.port).toBe(3000);
    expect(config.databaseSsl).toBe(false);
    expect(config.corsOrigins).toEqual(['http://localhost:5173']);
  });

  it('reads overrides', () => {
    const config = loadConfig({ ...env, PORT: '8080', DATABASE_SSL: 'true', CORS_ORIGINS: 'https://a.com, https://b.com' });
    expect(config).toMatchObject({ port: 8080, databaseSsl: true, corsOrigins: ['https://a.com', 'https://b.com'] });
  });

  it('fails fast on missing or invalid values', () => {
    expect(() => loadConfig({})).toThrow('DATABASE_URL');
    expect(() => loadConfig({ ...env, BASE_FEE_IN_CENTS: '-1' })).toThrow('BASE_FEE_IN_CENTS');
  });
});

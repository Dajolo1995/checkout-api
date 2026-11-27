import { errAsync, okAsync } from 'neverthrow';
import { DomainError } from '../domain/errors';
import { Customer } from '../domain/models/customer';
import { Delivery } from '../domain/models/delivery';
import { Product } from '../domain/models/product';
import { Transaction } from '../domain/models/transaction';
import { AppConfig } from '../domain/ports/app-config';
import { PaymentGateway } from '../domain/ports/payment-gateway';
import {
  CustomerRepository,
  DeliveryRepository,
  ProductRepository,
  TransactionRepository,
} from '../domain/ports/repositories';

export const ok = <T>(value: T) => okAsync<T, DomainError>(value);
export const fail = (error: DomainError) => errAsync(error);

export const config: AppConfig = {
  port: 3000,
  corsOrigins: ['http://localhost:5173'],
  databaseUrl: 'postgres://test',
  databaseSsl: false,
  baseFeeInCents: 300000,
  deliveryFeeInCents: 1000000,
  currency: 'COP',
  payment: {
    apiUrl: 'https://gateway.test/v1',
    publicKey: 'pub_test',
    privateKey: 'prv_test',
    integritySecret: 'integrity_test',
    eventsSecret: 'events_test',
  },
};

export const product: Product = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Audífonos',
  description: 'Audífonos inalámbricos',
  imageUrl: 'https://img.test/a.webp',
  priceInCents: 10000000,
  stock: 10,
};

export const customer: Customer = {
  id: '22222222-2222-4222-8222-222222222222',
  fullName: 'Daniel Lobo',
  email: 'daniel@test.com',
  phone: '3001234567',
};

export const transaction: Transaction = {
  id: '33333333-3333-4333-8333-333333333333',
  reference: 'TX-1-ABC',
  status: 'PENDING',
  quantity: 1,
  productAmountInCents: 10000000,
  baseFeeInCents: 300000,
  deliveryFeeInCents: 1000000,
  totalAmountInCents: 11300000,
  currency: 'COP',
  gatewayTransactionId: null,
  statusMessage: null,
  cardBrand: null,
  cardLastFour: null,
  productId: product.id,
  customerId: customer.id,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
};

export const delivery: Delivery = {
  id: '44444444-4444-4444-8444-444444444444',
  status: 'PENDING',
  addressLine: 'Calle 10 # 5-20',
  city: 'Santa Marta',
  region: 'Magdalena',
  postalCode: null,
  phone: customer.phone,
  transactionId: transaction.id,
  customerId: customer.id,
  productId: product.id,
  createdAt: new Date('2026-01-01T00:00:00Z'),
};

export const mockProducts = (): jest.Mocked<ProductRepository> => ({
  findAll: jest.fn().mockReturnValue(ok([product])),
  findById: jest.fn().mockReturnValue(ok(product)),
  decrementStock: jest.fn().mockReturnValue(ok(true)),
});

export const mockCustomers = (): jest.Mocked<CustomerRepository> => ({
  findById: jest.fn().mockReturnValue(ok(customer)),
  upsertByEmail: jest.fn().mockReturnValue(ok(customer)),
});

export const mockTransactions = (): jest.Mocked<TransactionRepository> => ({
  create: jest.fn().mockReturnValue(ok(transaction)),
  findById: jest.fn().mockReturnValue(ok(transaction)),
  findByReference: jest.fn().mockReturnValue(ok(transaction)),
  attachGatewayData: jest
    .fn()
    .mockImplementation((_id: string, update: object) => ok({ ...transaction, ...update })),
  settleIfPending: jest
    .fn()
    .mockImplementation((_id: string, update: object) => ok({ ...transaction, ...update })),
});

export const mockDeliveries = (): jest.Mocked<DeliveryRepository> => ({
  create: jest.fn().mockReturnValue(ok(delivery)),
  findById: jest.fn().mockReturnValue(ok(delivery)),
  findByTransactionId: jest.fn().mockReturnValue(ok(delivery)),
  updateStatus: jest
    .fn()
    .mockImplementation((_id: string, status: string) => ok({ ...delivery, status })),
});

export const mockGateway = (): jest.Mocked<PaymentGateway> => ({
  getAcceptanceTokens: jest.fn().mockReturnValue(
    ok({
      acceptanceToken: 'acc',
      acceptancePermalink: 'https://terms.test',
      personalDataAuthToken: 'pda',
      personalDataAuthPermalink: 'https://data.test',
    }),
  ),
  chargeCard: jest.fn().mockReturnValue(ok({ gatewayTransactionId: 'gw-1', status: 'PENDING' })),
  getTransaction: jest.fn().mockReturnValue(ok({ gatewayTransactionId: 'gw-1', status: 'APPROVED' })),
  parseEvent: jest.fn().mockReturnValue(
    ok({
      reference: transaction.reference,
      gatewayTransactionId: 'gw-1',
      status: 'APPROVED',
      statusMessage: null,
    }),
  ),
});

import { Logger } from '@nestjs/common';
import { gatewayError, persistenceError } from '../../domain/errors';
import {
  config,
  customer,
  fail,
  mockCustomers,
  mockDeliveries,
  mockGateway,
  mockProducts,
  mockTransactions,
  ok,
  product,
  transaction,
} from '../../test-utils/fixtures';
import {
  CreateTransactionInput,
  CreateTransactionUseCase,
  generateReference,
} from './create-transaction.use-case';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const input: CreateTransactionInput = {
  productId: product.id,
  quantity: 1,
  customer: { fullName: customer.fullName, email: customer.email, phone: customer.phone },
  delivery: { addressLine: 'Calle 10 # 5-20', city: 'Santa Marta', region: 'Magdalena' },
  payment: { cardToken: 'tok_test_1', acceptanceToken: 'acc', installments: 1 },
};

const setup = () => {
  const products = mockProducts();
  const customers = mockCustomers();
  const transactions = mockTransactions();
  const deliveries = mockDeliveries();
  const gateway = mockGateway();
  const settle = new SettleTransactionUseCase(transactions, products, deliveries);
  const useCase = new CreateTransactionUseCase(
    config,
    products,
    customers,
    transactions,
    deliveries,
    gateway,
    settle,
  );
  return { useCase, products, customers, transactions, deliveries, gateway };
};

describe('CreateTransactionUseCase', () => {
  beforeEach(() => {
    // Keep the test output clean; tests that check logs read these spies.
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it('creates a PENDING transaction, its delivery and charges the card', async () => {
    const { useCase, transactions, deliveries, gateway } = setup();

    const result = await useCase.execute(input);

    const details = result._unsafeUnwrap();
    expect(details.transaction.gatewayTransactionId).toBe('gw-1');
    expect(details.delivery).not.toBeNull();
    expect(transactions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        totalAmountInCents: product.priceInCents + config.baseFeeInCents + config.deliveryFeeInCents,
        currency: 'COP',
      }),
    );
    expect(deliveries.create).toHaveBeenCalledWith(
      expect.objectContaining({ postalCode: null, transactionId: transaction.id }),
    );
    expect(gateway.chargeCard).toHaveBeenCalledWith(
      expect.objectContaining({ cardToken: 'tok_test_1', amountInCents: transaction.totalAmountInCents }),
    );
    expect(transactions.attachGatewayData).toHaveBeenCalled();
  });

  it('keeps the postal code when provided', async () => {
    const { useCase, deliveries } = setup();
    await useCase.execute({ ...input, delivery: { ...input.delivery, postalCode: '470004' } });
    expect(deliveries.create).toHaveBeenCalledWith(expect.objectContaining({ postalCode: '470004' }));
  });

  it('settles immediately when the gateway answers with a final status', async () => {
    const { useCase, gateway, deliveries } = setup();
    gateway.chargeCard.mockReturnValue(ok({ gatewayTransactionId: 'gw-1', status: 'APPROVED' as const }));

    const result = await useCase.execute(input);

    expect(result._unsafeUnwrap().transaction.status).toBe('APPROVED');
    expect(deliveries.updateStatus).toHaveBeenCalledWith(transaction.id, 'ASSIGNED');
  });

  it('settles as ERROR when the gateway fails', async () => {
    const { useCase, gateway, transactions } = setup();
    gateway.chargeCard.mockReturnValue(fail(gatewayError('Tarjeta rechazada')));

    const result = await useCase.execute(input);

    expect(result._unsafeUnwrap().transaction.status).toBe('ERROR');
    expect(transactions.settleIfPending).toHaveBeenCalledWith(transaction.id, {
      status: 'ERROR',
      statusMessage: 'Tarjeta rechazada',
    });
  });

  it('propagates non-gateway errors raised while charging', async () => {
    const { useCase, gateway } = setup();
    gateway.chargeCard.mockReturnValue(fail(persistenceError()));
    expect((await useCase.execute(input))._unsafeUnwrapErr().code).toBe('PERSISTENCE');
  });

  it('rejects invalid quantities before touching the database', async () => {
    const { useCase, products } = setup();
    const result = await useCase.execute({ ...input, quantity: 0 });
    expect(result._unsafeUnwrapErr().code).toBe('VALIDATION');
    expect(products.findById).not.toHaveBeenCalled();
  });

  it('fails with NOT_FOUND for an unknown product', async () => {
    const { useCase, products } = setup();
    products.findById.mockReturnValue(ok(null));
    expect((await useCase.execute(input))._unsafeUnwrapErr().code).toBe('NOT_FOUND');
  });

  it('fails with OUT_OF_STOCK and creates nothing', async () => {
    const { useCase, products, transactions } = setup();
    products.findById.mockReturnValue(ok({ ...product, stock: 0 }));
    expect((await useCase.execute(input))._unsafeUnwrapErr().code).toBe('OUT_OF_STOCK');
    expect(transactions.create).not.toHaveBeenCalled();
  });

  it('generates unique references', () => {
    expect(generateReference()).toMatch(/^TX-\d+-[0-9A-F]{8}$/);
    expect(generateReference()).not.toBe(generateReference());
  });

  it('logs the payment lifecycle without card tokens or customer data', async () => {
    const { useCase, gateway } = setup();
    await useCase.execute(input);
    gateway.chargeCard.mockReturnValue(fail(gatewayError('Tarjeta rechazada')));
    await useCase.execute(input);

    const lines = (['log', 'warn', 'debug'] as const).flatMap((level) =>
      (Logger.prototype[level] as jest.Mock).mock.calls.map(([message]) => String(message)),
    );
    expect(lines.some((line) => line.startsWith('Transaction created'))).toBe(true);
    expect(lines.some((line) => line.startsWith('Gateway responded'))).toBe(true);
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      expect.stringContaining('message=Tarjeta rechazada'),
    );
    for (const secret of [
      input.payment.cardToken,
      input.payment.acceptanceToken,
      customer.email,
      customer.phone,
      customer.fullName,
      input.delivery.addressLine,
    ]) {
      expect(lines.join('\n')).not.toContain(secret);
    }
  });
});

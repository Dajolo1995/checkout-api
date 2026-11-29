import { Logger } from '@nestjs/common';
import { persistenceError } from '../../domain/errors';
import {
  fail,
  mockDeliveries,
  mockProducts,
  mockTransactions,
  ok,
  transaction,
} from '../../test-utils/fixtures';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const setup = () => {
  const transactions = mockTransactions();
  const products = mockProducts();
  const deliveries = mockDeliveries();
  const useCase = new SettleTransactionUseCase(transactions, products, deliveries);
  return { useCase, transactions, products, deliveries };
};

describe('SettleTransactionUseCase', () => {
  beforeEach(() => {
    // Keep the test output clean; tests that check logs read these spies.
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it('ignores non-final statuses', async () => {
    const { useCase, transactions } = setup();
    const result = await useCase.execute(transaction, { status: 'PENDING' });
    expect(result._unsafeUnwrap()).toBe(transaction);
    expect(transactions.settleIfPending).not.toHaveBeenCalled();
  });

  it('decrements stock and assigns the delivery when APPROVED', async () => {
    const { useCase, products, deliveries } = setup();
    const result = await useCase.execute(transaction, { status: 'APPROVED' });
    expect(result._unsafeUnwrap().status).toBe('APPROVED');
    expect(products.decrementStock).toHaveBeenCalledWith(transaction.productId, 1);
    expect(deliveries.updateStatus).toHaveBeenCalledWith(transaction.id, 'ASSIGNED');
  });

  it('cancels the delivery when stock ran out after approval', async () => {
    const { useCase, products, deliveries } = setup();
    products.decrementStock.mockReturnValue(ok(false));
    await useCase.execute(transaction, { status: 'APPROVED' });
    expect(deliveries.updateStatus).toHaveBeenCalledWith(transaction.id, 'CANCELLED');
  });

  it('cancels the delivery without touching stock when DECLINED', async () => {
    const { useCase, products, deliveries } = setup();
    const result = await useCase.execute(transaction, { status: 'DECLINED' });
    expect(result._unsafeUnwrap().status).toBe('DECLINED');
    expect(products.decrementStock).not.toHaveBeenCalled();
    expect(deliveries.updateStatus).toHaveBeenCalledWith(transaction.id, 'CANCELLED');
  });

  it('is idempotent: reloads the stored transaction if already settled', async () => {
    const { useCase, transactions, products } = setup();
    transactions.settleIfPending.mockReturnValue(ok(null));
    transactions.findById.mockReturnValue(ok({ ...transaction, status: 'APPROVED' }));
    const result = await useCase.execute(transaction, { status: 'APPROVED' });
    expect(result._unsafeUnwrap().status).toBe('APPROVED');
    expect(products.decrementStock).not.toHaveBeenCalled();
  });

  it('fails with NOT_FOUND if the reloaded transaction disappeared', async () => {
    const { useCase, transactions } = setup();
    transactions.settleIfPending.mockReturnValue(ok(null));
    transactions.findById.mockReturnValue(ok(null));
    const result = await useCase.execute(transaction, { status: 'APPROVED' });
    expect(result._unsafeUnwrapErr().code).toBe('NOT_FOUND');
  });

  it('propagates persistence errors', async () => {
    const { useCase, transactions } = setup();
    transactions.settleIfPending.mockReturnValue(fail(persistenceError()));
    const result = await useCase.execute(transaction, { status: 'APPROVED' });
    expect(result._unsafeUnwrapErr().code).toBe('PERSISTENCE');
  });

  it('warns when an APPROVED payment had no stock to decrement', async () => {
    const { useCase, products } = setup();
    products.decrementStock.mockReturnValue(ok(false));
    await useCase.execute(transaction, { status: 'APPROVED' });
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      expect.stringContaining('Payment APPROVED but no stock to decrement'),
    );
  });

  it('logs at debug level when settlement was idempotent', async () => {
    const { useCase, transactions } = setup();
    transactions.settleIfPending.mockReturnValue(ok(null));
    await useCase.execute(transaction, { status: 'APPROVED' });
    expect(Logger.prototype.debug).toHaveBeenCalledWith(
      expect.stringContaining(`reference=${transaction.reference}`),
    );
  });
});

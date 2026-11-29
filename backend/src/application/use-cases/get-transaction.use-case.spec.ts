import { Logger } from '@nestjs/common';
import { gatewayError, persistenceError } from '../../domain/errors';
import {
  fail,
  mockDeliveries,
  mockGateway,
  mockProducts,
  mockTransactions,
  ok,
  transaction,
} from '../../test-utils/fixtures';
import { GetTransactionUseCase } from './get-transaction.use-case';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const pending = { ...transaction, gatewayTransactionId: 'gw-1' };

const setup = () => {
  const transactions = mockTransactions();
  const deliveries = mockDeliveries();
  const gateway = mockGateway();
  const settle = new SettleTransactionUseCase(transactions, mockProducts(), deliveries);
  transactions.findById.mockReturnValue(ok(pending));
  const useCase = new GetTransactionUseCase(transactions, deliveries, gateway, settle);
  return { useCase, transactions, gateway };
};

describe('GetTransactionUseCase', () => {
  beforeEach(() => {
    // Keep the test output clean; tests that check logs read these spies.
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it('syncs a PENDING transaction with the gateway and settles it', async () => {
    const { useCase, gateway } = setup();
    const result = await useCase.execute(transaction.id);
    expect(gateway.getTransaction).toHaveBeenCalledWith('gw-1');
    expect(result._unsafeUnwrap().transaction.status).toBe('APPROVED');
  });

  it('keeps it PENDING while the gateway is still processing', async () => {
    const { useCase, gateway } = setup();
    gateway.getTransaction.mockReturnValue(ok({ gatewayTransactionId: 'gw-1', status: 'PENDING' as const }));
    expect((await useCase.execute(transaction.id))._unsafeUnwrap().transaction.status).toBe('PENDING');
  });

  it('returns the stored transaction when the gateway is unreachable', async () => {
    const { useCase, gateway } = setup();
    gateway.getTransaction.mockReturnValue(fail(gatewayError('down')));
    expect((await useCase.execute(transaction.id))._unsafeUnwrap().transaction).toEqual(pending);
  });

  it('propagates persistence errors from settlement', async () => {
    const { useCase, transactions } = setup();
    transactions.settleIfPending.mockReturnValue(fail(persistenceError()));
    expect((await useCase.execute(transaction.id))._unsafeUnwrapErr().code).toBe('PERSISTENCE');
  });

  it('does not call the gateway for final transactions', async () => {
    const { useCase, transactions, gateway } = setup();
    transactions.findById.mockReturnValue(ok({ ...pending, status: 'APPROVED' }));
    await useCase.execute(transaction.id);
    expect(gateway.getTransaction).not.toHaveBeenCalled();
  });

  it('does not call the gateway when there is no gateway id', async () => {
    const { useCase, transactions, gateway } = setup();
    transactions.findById.mockReturnValue(ok(transaction));
    await useCase.execute(transaction.id);
    expect(gateway.getTransaction).not.toHaveBeenCalled();
  });

  it('fails with NOT_FOUND for unknown ids', async () => {
    const { useCase, transactions } = setup();
    transactions.findById.mockReturnValue(ok(null));
    expect((await useCase.execute('x'))._unsafeUnwrapErr().code).toBe('NOT_FOUND');
  });
});

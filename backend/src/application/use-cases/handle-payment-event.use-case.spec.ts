import { Logger } from '@nestjs/common';
import { invalidSignature } from '../../domain/errors';
import {
  fail,
  mockDeliveries,
  mockGateway,
  mockProducts,
  mockTransactions,
  ok,
  transaction,
} from '../../test-utils/fixtures';
import { HandlePaymentEventUseCase } from './handle-payment-event.use-case';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

const setup = () => {
  const gateway = mockGateway();
  const transactions = mockTransactions();
  const settle = new SettleTransactionUseCase(transactions, mockProducts(), mockDeliveries());
  const useCase = new HandlePaymentEventUseCase(gateway, transactions, settle);
  return { useCase, gateway, transactions };
};

describe('HandlePaymentEventUseCase', () => {
  beforeEach(() => {
    // Keep the test output clean; tests that check logs read these spies.
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it('settles the transaction referenced by a valid event', async () => {
    const { useCase, transactions } = setup();
    const result = await useCase.execute({});
    expect(transactions.findByReference).toHaveBeenCalledWith(transaction.reference);
    expect(result._unsafeUnwrap().status).toBe('APPROVED');
  });

  it('ignores events with non-final statuses', async () => {
    const { useCase, gateway, transactions } = setup();
    gateway.parseEvent.mockReturnValue(
      ok({ reference: 'r', gatewayTransactionId: 'gw-1', status: 'PENDING', statusMessage: null }),
    );
    expect((await useCase.execute({}))._unsafeUnwrap()).toBe(transaction);
    expect(transactions.settleIfPending).not.toHaveBeenCalled();
  });

  it('rejects events with an invalid signature', async () => {
    const { useCase, gateway } = setup();
    gateway.parseEvent.mockReturnValue(fail(invalidSignature()));
    expect((await useCase.execute({}))._unsafeUnwrapErr().code).toBe('INVALID_SIGNATURE');
  });

  it('fails with NOT_FOUND for unknown references', async () => {
    const { useCase, transactions } = setup();
    transactions.findByReference.mockReturnValue(ok(null));
    expect((await useCase.execute({}))._unsafeUnwrapErr().code).toBe('NOT_FOUND');
  });

  it('warns when the event signature is invalid', async () => {
    const { useCase, gateway } = setup();
    gateway.parseEvent.mockReturnValue(fail(invalidSignature()));
    await useCase.execute({});
    expect(Logger.prototype.warn).toHaveBeenCalledWith('Payment event rejected: invalid signature');
  });
});

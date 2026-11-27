import { Inject, Injectable } from '@nestjs/common';
import { okAsync, ResultAsync } from 'neverthrow';
import { DomainError } from '../../domain/errors';
import { isFinalStatus, Transaction } from '../../domain/models/transaction';
import {
  PAYMENT_GATEWAY,
  PaymentGateway,
} from '../../domain/ports/payment-gateway';
import {
  TRANSACTION_REPOSITORY,
  TransactionRepository,
} from '../../domain/ports/repositories';
import { requireFound } from '../shared';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

/** Processes the gateway webhook (transaction.updated events). */
@Injectable()
export class HandlePaymentEventUseCase {
  constructor(
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    @Inject(TRANSACTION_REPOSITORY)
    private readonly transactions: TransactionRepository,
    private readonly settle: SettleTransactionUseCase,
  ) {}

  execute(payload: unknown): ResultAsync<Transaction, DomainError> {
    return this.gateway.parseEvent(payload).andThen((event) =>
      this.transactions
        .findByReference(event.reference)
        .andThen(requireFound<Transaction>('Transacción'))
        .andThen((transaction) =>
          isFinalStatus(event.status)
            ? this.settle.execute(transaction, {
                status: event.status,
                gatewayTransactionId: event.gatewayTransactionId,
                statusMessage: event.statusMessage,
              })
            : okAsync(transaction),
        ),
    );
  }
}

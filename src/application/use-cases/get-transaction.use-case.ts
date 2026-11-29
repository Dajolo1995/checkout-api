import { Inject, Injectable, Logger } from '@nestjs/common';
import { errAsync, okAsync, ResultAsync } from 'neverthrow';
import { DomainError } from '../../domain/errors';
import { isFinalStatus, Transaction } from '../../domain/models/transaction';
import {
  PAYMENT_GATEWAY,
  PaymentGateway,
} from '../../domain/ports/payment-gateway';
import {
  DELIVERY_REPOSITORY,
  DeliveryRepository,
  TRANSACTION_REPOSITORY,
  TransactionRepository,
} from '../../domain/ports/repositories';
import { requireFound, TransactionDetails } from '../shared';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

/**
 * Returns a transaction. While it is PENDING the gateway is queried, so the
 * client can poll this endpoint until the payment reaches a final status.
 */
@Injectable()
export class GetTransactionUseCase {
  private readonly logger = new Logger(GetTransactionUseCase.name);

  constructor(
    @Inject(TRANSACTION_REPOSITORY)
    private readonly transactions: TransactionRepository,
    @Inject(DELIVERY_REPOSITORY)
    private readonly deliveries: DeliveryRepository,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly settle: SettleTransactionUseCase,
  ) {}

  execute(id: string): ResultAsync<TransactionDetails, DomainError> {
    return this.transactions
      .findById(id)
      .andThen(requireFound<Transaction>('Transacción'))
      .andThen((transaction) => this.syncIfPending(transaction))
      .andThen((transaction) =>
        this.deliveries
          .findByTransactionId(transaction.id)
          .map((delivery) => ({ transaction, delivery })),
      );
  }

  private syncIfPending(
    transaction: Transaction,
  ): ResultAsync<Transaction, DomainError> {
    if (transaction.status !== 'PENDING' || !transaction.gatewayTransactionId) {
      return okAsync(transaction);
    }

    return this.gateway
      .getTransaction(transaction.gatewayTransactionId)
      .andTee((result) =>
        this.logger.log(
          `Transaction synced with gateway reference=${transaction.reference} status=${result.status}`,
        ),
      )
      .andThen((result) =>
        isFinalStatus(result.status)
          ? this.settle.execute(transaction, result)
          : okAsync(transaction),
      )
      .orElse((error) =>
        // A gateway hiccup must not hide the stored transaction.
        error.code === 'PAYMENT_GATEWAY' ? okAsync(transaction) : errAsync(error),
      );
  }
}

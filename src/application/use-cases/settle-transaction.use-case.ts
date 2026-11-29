import { Inject, Injectable, Logger } from '@nestjs/common';
import { okAsync, ResultAsync } from 'neverthrow';
import { DomainError } from '../../domain/errors';
import {
  GatewayUpdate,
  isFinalStatus,
  Transaction,
} from '../../domain/models/transaction';
import {
  DELIVERY_REPOSITORY,
  DeliveryRepository,
  PRODUCT_REPOSITORY,
  ProductRepository,
  TRANSACTION_REPOSITORY,
  TransactionRepository,
} from '../../domain/ports/repositories';
import { requireFound } from '../shared';

/**
 * Applies a final gateway result: updates the transaction, assigns or
 * cancels the delivery and decrements stock. Safe to call more than once.
 */
@Injectable()
export class SettleTransactionUseCase {
  private readonly logger = new Logger(SettleTransactionUseCase.name);

  constructor(
    @Inject(TRANSACTION_REPOSITORY)
    private readonly transactions: TransactionRepository,
    @Inject(PRODUCT_REPOSITORY)
    private readonly products: ProductRepository,
    @Inject(DELIVERY_REPOSITORY)
    private readonly deliveries: DeliveryRepository,
  ) {}

  execute(
    transaction: Transaction,
    update: GatewayUpdate,
  ): ResultAsync<Transaction, DomainError> {
    if (!isFinalStatus(update.status)) return okAsync(transaction);

    return this.transactions
      .settleIfPending(transaction.id, update)
      .andTee((settled) =>
        settled
          ? this.logger.log(
              `Transaction settled reference=${settled.reference} status=${settled.status}`,
            )
          : this.logger.debug(
              `Settlement skipped (idempotent), already settled reference=${transaction.reference}`,
            ),
      )
      .andThen((settled) =>
        settled ? this.applyEffects(settled) : this.reload(transaction.id),
      );
  }

  private applyEffects(transaction: Transaction) {
    if (transaction.status !== 'APPROVED') {
      return this.deliveries
        .updateStatus(transaction.id, 'CANCELLED')
        .andTee(() => this.logDelivery(transaction, 'CANCELLED'))
        .map(() => transaction);
    }

    return this.products
      .decrementStock(transaction.productId, transaction.quantity)
      .andTee((decremented) =>
        decremented
          ? this.logger.log(
              `Stock decremented productId=${transaction.productId} quantity=${transaction.quantity}`,
            )
          : this.logger.warn(
              `Payment APPROVED but no stock to decrement reference=${transaction.reference} productId=${transaction.productId} quantity=${transaction.quantity}`,
            ),
      )
      .andThen((decremented) => {
        const status = decremented ? 'ASSIGNED' : 'CANCELLED';
        return this.deliveries
          .updateStatus(transaction.id, status)
          .andTee(() => this.logDelivery(transaction, status));
      })
      .map(() => transaction);
  }

  private logDelivery(
    transaction: Transaction,
    status: 'ASSIGNED' | 'CANCELLED',
  ) {
    const action = status === 'ASSIGNED' ? 'assigned' : 'cancelled';
    this.logger.log(
      `Delivery ${action} reference=${transaction.reference} transactionId=${transaction.id} status=${status}`,
    );
  }

  private reload(id: string) {
    return this.transactions
      .findById(id)
      .andThen(requireFound<Transaction>('Transacción'));
  }
}

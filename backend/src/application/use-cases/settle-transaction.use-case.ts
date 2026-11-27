import { Inject, Injectable } from '@nestjs/common';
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
      .andThen((settled) =>
        settled ? this.applyEffects(settled) : this.reload(transaction.id),
      );
  }

  private applyEffects(transaction: Transaction) {
    if (transaction.status !== 'APPROVED') {
      return this.deliveries
        .updateStatus(transaction.id, 'CANCELLED')
        .map(() => transaction);
    }

    return this.products
      .decrementStock(transaction.productId, transaction.quantity)
      .andThen((decremented) =>
        this.deliveries.updateStatus(
          transaction.id,
          decremented ? 'ASSIGNED' : 'CANCELLED',
        ),
      )
      .map(() => transaction);
  }

  private reload(id: string) {
    return this.transactions
      .findById(id)
      .andThen(requireFound<Transaction>('Transacción'));
  }
}

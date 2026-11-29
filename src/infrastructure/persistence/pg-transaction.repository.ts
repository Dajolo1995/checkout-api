import { Inject, Injectable } from '@nestjs/common';
import { errAsync, okAsync, ResultAsync } from 'neverthrow';
import { DomainError, notFound } from '../../domain/errors';
import {
  GatewayUpdate,
  NewTransaction,
  Transaction,
} from '../../domain/models/transaction';
import { TransactionRepository } from '../../domain/ports/repositories';
import { firstOrNull, PG_POOL, Queryable, runQuery } from './database';
import { toTransaction, TransactionRow } from './mappers';

const toNullable = (rows: TransactionRow[]) => {
  const row = firstOrNull(rows);
  return row ? toTransaction(row) : null;
};

@Injectable()
export class PgTransactionRepository implements TransactionRepository {
  constructor(@Inject(PG_POOL) private readonly db: Queryable) {}

  create(transaction: NewTransaction): ResultAsync<Transaction, DomainError> {
    return runQuery<TransactionRow>(
      this.db,
      `INSERT INTO transactions (
         reference, quantity, product_amount_in_cents, base_fee_in_cents,
         delivery_fee_in_cents, total_amount_in_cents, currency, product_id, customer_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        transaction.reference,
        transaction.quantity,
        transaction.productAmountInCents,
        transaction.baseFeeInCents,
        transaction.deliveryFeeInCents,
        transaction.totalAmountInCents,
        transaction.currency,
        transaction.productId,
        transaction.customerId,
      ],
    ).map((rows) => toTransaction(rows[0]));
  }

  findById(id: string): ResultAsync<Transaction | null, DomainError> {
    return runQuery<TransactionRow>(
      this.db,
      'SELECT * FROM transactions WHERE id = $1',
      [id],
    ).map(toNullable);
  }

  findByReference(reference: string): ResultAsync<Transaction | null, DomainError> {
    return runQuery<TransactionRow>(
      this.db,
      'SELECT * FROM transactions WHERE reference = $1',
      [reference],
    ).map(toNullable);
  }

  attachGatewayData(
    id: string,
    update: Omit<GatewayUpdate, 'status'>,
  ): ResultAsync<Transaction, DomainError> {
    return runQuery<TransactionRow>(
      this.db,
      `UPDATE transactions SET
         gateway_transaction_id = COALESCE($2, gateway_transaction_id),
         status_message = COALESCE($3, status_message),
         card_brand = COALESCE($4, card_brand),
         card_last_four = COALESCE($5, card_last_four),
         updated_at = now()
       WHERE id = $1 RETURNING *`,
      [
        id,
        update.gatewayTransactionId ?? null,
        update.statusMessage ?? null,
        update.cardBrand ?? null,
        update.cardLastFour ?? null,
      ],
    )
      .map(toNullable)
      .andThen((transaction) =>
        transaction ? okAsync(transaction) : errAsync(notFound('Transacción')),
      );
  }

  settleIfPending(
    id: string,
    update: GatewayUpdate,
  ): ResultAsync<Transaction | null, DomainError> {
    return runQuery<TransactionRow>(
      this.db,
      `UPDATE transactions SET
         status = $2,
         gateway_transaction_id = COALESCE($3, gateway_transaction_id),
         status_message = COALESCE($4, status_message),
         card_brand = COALESCE($5, card_brand),
         card_last_four = COALESCE($6, card_last_four),
         updated_at = now()
       WHERE id = $1 AND status = 'PENDING' RETURNING *`,
      [
        id,
        update.status,
        update.gatewayTransactionId ?? null,
        update.statusMessage ?? null,
        update.cardBrand ?? null,
        update.cardLastFour ?? null,
      ],
    ).map(toNullable);
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { errAsync, okAsync, ResultAsync } from 'neverthrow';
import { DomainError, notFound } from '../../domain/errors';
import {
  Delivery,
  DeliveryStatus,
  NewDelivery,
} from '../../domain/models/delivery';
import { DeliveryRepository } from '../../domain/ports/repositories';
import { firstOrNull, PG_POOL, Queryable, runQuery } from './database';
import { DeliveryRow, toDelivery } from './mappers';

const toNullable = (rows: DeliveryRow[]) => {
  const row = firstOrNull(rows);
  return row ? toDelivery(row) : null;
};

@Injectable()
export class PgDeliveryRepository implements DeliveryRepository {
  constructor(@Inject(PG_POOL) private readonly db: Queryable) {}

  create(delivery: NewDelivery): ResultAsync<Delivery, DomainError> {
    return runQuery<DeliveryRow>(
      this.db,
      `INSERT INTO deliveries (
         address_line, city, region, postal_code, phone,
         transaction_id, customer_id, product_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        delivery.addressLine,
        delivery.city,
        delivery.region,
        delivery.postalCode,
        delivery.phone,
        delivery.transactionId,
        delivery.customerId,
        delivery.productId,
      ],
    ).map((rows) => toDelivery(rows[0]));
  }

  findById(id: string): ResultAsync<Delivery | null, DomainError> {
    return runQuery<DeliveryRow>(
      this.db,
      'SELECT * FROM deliveries WHERE id = $1',
      [id],
    ).map(toNullable);
  }

  findByTransactionId(
    transactionId: string,
  ): ResultAsync<Delivery | null, DomainError> {
    return runQuery<DeliveryRow>(
      this.db,
      'SELECT * FROM deliveries WHERE transaction_id = $1',
      [transactionId],
    ).map(toNullable);
  }

  updateStatus(
    transactionId: string,
    status: DeliveryStatus,
  ): ResultAsync<Delivery, DomainError> {
    return runQuery<DeliveryRow>(
      this.db,
      `UPDATE deliveries SET status = $2, updated_at = now()
       WHERE transaction_id = $1 RETURNING *`,
      [transactionId, status],
    )
      .map(toNullable)
      .andThen((delivery) =>
        delivery ? okAsync(delivery) : errAsync(notFound('Entrega')),
      );
  }
}

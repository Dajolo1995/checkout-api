import { Inject, Injectable } from '@nestjs/common';
import { ResultAsync } from 'neverthrow';
import { DomainError } from '../../domain/errors';
import { Product } from '../../domain/models/product';
import { ProductRepository } from '../../domain/ports/repositories';
import { firstOrNull, PG_POOL, Queryable, runQuery } from './database';
import { ProductRow, toProduct } from './mappers';

const COLUMNS = 'id, name, description, image_url, price_in_cents, stock';

@Injectable()
export class PgProductRepository implements ProductRepository {
  constructor(@Inject(PG_POOL) private readonly db: Queryable) {}

  findAll(): ResultAsync<Product[], DomainError> {
    return runQuery<ProductRow>(
      this.db,
      `SELECT ${COLUMNS} FROM products ORDER BY name`,
    ).map((rows) => rows.map(toProduct));
  }

  findById(id: string): ResultAsync<Product | null, DomainError> {
    return runQuery<ProductRow>(
      this.db,
      `SELECT ${COLUMNS} FROM products WHERE id = $1`,
      [id],
    ).map((rows) => {
      const row = firstOrNull(rows);
      return row ? toProduct(row) : null;
    });
  }

  decrementStock(id: string, quantity: number): ResultAsync<boolean, DomainError> {
    // Conditional update keeps stock consistent under concurrent payments.
    return runQuery<{ id: string }>(
      this.db,
      `UPDATE products SET stock = stock - $2, updated_at = now()
       WHERE id = $1 AND stock >= $2 RETURNING id`,
      [id, quantity],
    ).map((rows) => rows.length > 0);
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { ResultAsync } from 'neverthrow';
import { DomainError } from '../../domain/errors';
import { Customer, NewCustomer } from '../../domain/models/customer';
import { CustomerRepository } from '../../domain/ports/repositories';
import { firstOrNull, PG_POOL, Queryable, runQuery } from './database';
import { CustomerRow, toCustomer } from './mappers';

@Injectable()
export class PgCustomerRepository implements CustomerRepository {
  constructor(@Inject(PG_POOL) private readonly db: Queryable) {}

  findById(id: string): ResultAsync<Customer | null, DomainError> {
    return runQuery<CustomerRow>(
      this.db,
      'SELECT id, full_name, email, phone FROM customers WHERE id = $1',
      [id],
    ).map((rows) => {
      const row = firstOrNull(rows);
      return row ? toCustomer(row) : null;
    });
  }

  upsertByEmail(customer: NewCustomer): ResultAsync<Customer, DomainError> {
    return runQuery<CustomerRow>(
      this.db,
      `INSERT INTO customers (full_name, email, phone) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE
         SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone, updated_at = now()
       RETURNING id, full_name, email, phone`,
      [customer.fullName, customer.email.toLowerCase(), customer.phone],
    ).map((rows) => toCustomer(rows[0]));
  }
}

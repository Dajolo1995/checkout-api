import { errAsync, okAsync, ResultAsync } from 'neverthrow';
import { DomainError, notFound } from '../domain/errors';
import { Delivery } from '../domain/models/delivery';
import { Transaction } from '../domain/models/transaction';

/** Switches to the failure track when a lookup returns nothing. */
export const requireFound =
  <T>(entity: string) =>
  (value: T | null): ResultAsync<T, DomainError> =>
    value === null ? errAsync(notFound(entity)) : okAsync(value);

export interface TransactionDetails {
  transaction: Transaction;
  delivery: Delivery | null;
}

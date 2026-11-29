import { ResultAsync } from 'neverthrow';
import { Pool, PoolConfig, QueryResultRow } from 'pg';
import { DomainError, persistenceError } from '../../domain/errors';

export const PG_POOL = Symbol('PG_POOL');

/** Minimal surface of pg.Pool used by the repositories (easy to mock). */
export interface Queryable {
  query<R extends QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: R[] }>;
}

export const createPool = (connectionString: string, ssl: boolean): Pool => {
  const config: PoolConfig = {
    connectionString,
    // Small pool: every Lambda container keeps its own connections.
    max: 3,
    idleTimeoutMillis: 10000,
    ssl: ssl ? { rejectUnauthorized: false } : undefined,
  };
  return new Pool(config);
};

export const runQuery = <R extends QueryResultRow>(
  db: Queryable,
  text: string,
  values: unknown[] = [],
): ResultAsync<R[], DomainError> =>
  ResultAsync.fromPromise(
    db.query<R>(text, values).then((result) => result.rows),
    (error) => persistenceError(error),
  );

export const firstOrNull = <R>(rows: R[]): R | null => rows[0] ?? null;

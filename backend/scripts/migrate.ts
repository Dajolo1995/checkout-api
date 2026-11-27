import 'dotenv/config';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { createPool } from '../src/infrastructure/persistence/database';

const MIGRATIONS_DIR = join(__dirname, '..', 'db', 'migrations');

/** Applies pending SQL migrations in order, each inside its own transaction. */
const migrate = async () => {
  const pool = createPool(process.env.DATABASE_URL ?? '', process.env.DATABASE_SSL === 'true');
  try {
    await pool.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
    );
    const { rows } = await pool.query<{ name: string }>('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.name));
    const files = readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort();

    for (const file of files.filter((name) => !applied.has(name))) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
        console.log(`Applied ${file}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }
    console.log('Migrations up to date');
  } finally {
    await pool.end();
  }
};

migrate().catch((error) => {
  console.error(error);
  process.exit(1);
});

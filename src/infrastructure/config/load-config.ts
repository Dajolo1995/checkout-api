import { AppConfig } from '../../domain/ports/app-config';

type Env = Record<string, string | undefined>;

const required = (env: Env, name: string): string => {
  const value = env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
};

const integer = (env: Env, name: string, fallback: number): number => {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Env var ${name} must be a non-negative integer`);
  }
  return value;
};

export const loadConfig = (env: Env = process.env): AppConfig => ({
  port: integer(env, 'PORT', 3000),
  corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  databaseUrl: required(env, 'DATABASE_URL'),
  databaseSsl: env.DATABASE_SSL === 'true',
  baseFeeInCents: integer(env, 'BASE_FEE_IN_CENTS', 300000),
  deliveryFeeInCents: integer(env, 'DELIVERY_FEE_IN_CENTS', 1000000),
  currency: 'COP',
  payment: {
    apiUrl: required(env, 'PAYMENT_API_URL').replace(/\/$/, ''),
    publicKey: required(env, 'PAYMENT_PUBLIC_KEY'),
    privateKey: required(env, 'PAYMENT_PRIVATE_KEY'),
    integritySecret: required(env, 'PAYMENT_INTEGRITY_SECRET'),
    eventsSecret: required(env, 'PAYMENT_EVENTS_SECRET'),
  },
});

import { createHash, timingSafeEqual } from 'crypto';

export const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

/** Integrity signature: SHA256(reference + amountInCents + currency + secret). */
export const integritySignature = (
  reference: string,
  amountInCents: number,
  currency: string,
  integritySecret: string,
) => sha256(`${reference}${amountInCents}${currency}${integritySecret}`);

/** Reads a dotted path such as "transaction.id" from an object. */
export const readPath = (source: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (acc, key) =>
        acc !== null && typeof acc === 'object'
          ? (acc as Record<string, unknown>)[key]
          : undefined,
      source,
    );

/** Event checksum: SHA256(values of signature.properties + timestamp + secret). */
export const eventChecksum = (
  data: unknown,
  properties: string[],
  timestamp: number | string,
  eventsSecret: string,
) =>
  sha256(
    properties.map((property) => String(readPath(data, property))).join('') +
      `${timestamp}${eventsSecret}`,
  );

export const safeEqualHex = (a: string, b: string) => {
  const left = Buffer.from(a.toLowerCase());
  const right = Buffer.from(b.toLowerCase());
  return left.length === right.length && timingSafeEqual(left, right);
};

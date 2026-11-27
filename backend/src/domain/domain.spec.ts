import { product } from '../test-utils/fixtures';
import * as errors from './errors';
import { isFinalStatus } from './models/transaction';
import {
  calculateAmounts,
  ensureStock,
  MAX_UNITS_PER_ORDER,
  validateQuantity,
} from './services/pricing';

describe('pricing', () => {
  it.each([1, MAX_UNITS_PER_ORDER])('accepts quantity %i', (quantity) => {
    expect(validateQuantity(quantity)._unsafeUnwrap()).toBe(quantity);
  });

  it.each([0, MAX_UNITS_PER_ORDER + 1, 1.5])('rejects quantity %p', (quantity) => {
    expect(validateQuantity(quantity)._unsafeUnwrapErr().code).toBe('VALIDATION');
  });

  it('passes when there is enough stock', () => {
    expect(ensureStock(product, product.stock).isOk()).toBe(true);
  });

  it('fails with OUT_OF_STOCK when stock is short', () => {
    expect(ensureStock(product, product.stock + 1)._unsafeUnwrapErr().code).toBe(
      'OUT_OF_STOCK',
    );
  });

  it('adds base and delivery fees to the product amount', () => {
    expect(
      calculateAmounts(product, 2, { baseFeeInCents: 300, deliveryFeeInCents: 700 }),
    ).toEqual({
      productAmountInCents: product.priceInCents * 2,
      baseFeeInCents: 300,
      deliveryFeeInCents: 700,
      totalAmountInCents: product.priceInCents * 2 + 1000,
    });
  });
});

describe('transaction status', () => {
  it.each(['APPROVED', 'DECLINED', 'VOIDED', 'ERROR'])('%s is final', (status) => {
    expect(isFinalStatus(status)).toBe(true);
  });

  it.each(['PENDING', 'UNKNOWN'])('%s is not final', (status) => {
    expect(isFinalStatus(status)).toBe(false);
  });
});

describe('errors', () => {
  it('builds every error with its code', () => {
    expect(errors.notFound('Producto')).toMatchObject({
      code: 'NOT_FOUND',
      message: 'Producto no encontrado',
    });
    expect(errors.validationError('x').code).toBe('VALIDATION');
    expect(errors.outOfStock().code).toBe('OUT_OF_STOCK');
    expect(errors.gatewayError('x', 'cause')).toMatchObject({
      code: 'PAYMENT_GATEWAY',
      cause: 'cause',
    });
    expect(errors.persistenceError('db').code).toBe('PERSISTENCE');
    expect(errors.invalidSignature().code).toBe('INVALID_SIGNATURE');
  });
});

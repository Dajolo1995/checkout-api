import { err, ok, Result } from 'neverthrow';
import { DomainError, outOfStock, validationError } from '../errors';
import { Product } from '../models/product';

export const MAX_UNITS_PER_ORDER = 5;

export interface Fees {
  baseFeeInCents: number;
  deliveryFeeInCents: number;
}

export interface OrderAmounts {
  productAmountInCents: number;
  baseFeeInCents: number;
  deliveryFeeInCents: number;
  totalAmountInCents: number;
}

export const validateQuantity = (
  quantity: number,
): Result<number, DomainError> =>
  Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_UNITS_PER_ORDER
    ? ok(quantity)
    : err(
        validationError(
          `La cantidad debe estar entre 1 y ${MAX_UNITS_PER_ORDER} unidades`,
        ),
      );

export const ensureStock = (
  product: Product,
  quantity: number,
): Result<Product, DomainError> =>
  product.stock >= quantity ? ok(product) : err(outOfStock());

/** Amounts are always computed server-side; the client total is never trusted. */
export const calculateAmounts = (
  product: Product,
  quantity: number,
  fees: Fees,
): OrderAmounts => {
  const productAmountInCents = product.priceInCents * quantity;
  return {
    productAmountInCents,
    baseFeeInCents: fees.baseFeeInCents,
    deliveryFeeInCents: fees.deliveryFeeInCents,
    totalAmountInCents:
      productAmountInCents + fees.baseFeeInCents + fees.deliveryFeeInCents,
  };
};

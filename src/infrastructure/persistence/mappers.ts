import { Customer } from '../../domain/models/customer';
import { Delivery, DeliveryStatus } from '../../domain/models/delivery';
import { Product } from '../../domain/models/product';
import { Transaction, TransactionStatus } from '../../domain/models/transaction';

export interface ProductRow {
  id: string;
  name: string;
  description: string;
  image_url: string;
  price_in_cents: number;
  stock: number;
}

export interface CustomerRow {
  id: string;
  full_name: string;
  email: string;
  phone: string;
}

export interface TransactionRow {
  id: string;
  reference: string;
  status: TransactionStatus;
  quantity: number;
  product_amount_in_cents: number;
  base_fee_in_cents: number;
  delivery_fee_in_cents: number;
  total_amount_in_cents: number;
  currency: string;
  gateway_transaction_id: string | null;
  status_message: string | null;
  card_brand: string | null;
  card_last_four: string | null;
  product_id: string;
  customer_id: string;
  created_at: Date;
  updated_at: Date;
}

export interface DeliveryRow {
  id: string;
  status: DeliveryStatus;
  address_line: string;
  city: string;
  region: string;
  postal_code: string | null;
  phone: string;
  transaction_id: string;
  customer_id: string;
  product_id: string;
  created_at: Date;
}

export const toProduct = (row: ProductRow): Product => ({
  id: row.id,
  name: row.name,
  description: row.description,
  imageUrl: row.image_url,
  priceInCents: row.price_in_cents,
  stock: row.stock,
});

export const toCustomer = (row: CustomerRow): Customer => ({
  id: row.id,
  fullName: row.full_name,
  email: row.email,
  phone: row.phone,
});

export const toTransaction = (row: TransactionRow): Transaction => ({
  id: row.id,
  reference: row.reference,
  status: row.status,
  quantity: row.quantity,
  productAmountInCents: row.product_amount_in_cents,
  baseFeeInCents: row.base_fee_in_cents,
  deliveryFeeInCents: row.delivery_fee_in_cents,
  totalAmountInCents: row.total_amount_in_cents,
  currency: row.currency,
  gatewayTransactionId: row.gateway_transaction_id,
  statusMessage: row.status_message,
  cardBrand: row.card_brand,
  cardLastFour: row.card_last_four,
  productId: row.product_id,
  customerId: row.customer_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const toDelivery = (row: DeliveryRow): Delivery => ({
  id: row.id,
  status: row.status,
  addressLine: row.address_line,
  city: row.city,
  region: row.region,
  postalCode: row.postal_code,
  phone: row.phone,
  transactionId: row.transaction_id,
  customerId: row.customer_id,
  productId: row.product_id,
  createdAt: row.created_at,
});

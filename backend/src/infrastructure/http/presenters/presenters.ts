import { TransactionDetails } from '../../../application/shared';
import { Customer } from '../../../domain/models/customer';
import { Delivery } from '../../../domain/models/delivery';
import { Product } from '../../../domain/models/product';

export const presentProduct = (product: Product) => ({
  id: product.id,
  name: product.name,
  description: product.description,
  imageUrl: product.imageUrl,
  priceInCents: product.priceInCents,
  stock: product.stock,
});

export const presentDelivery = (delivery: Delivery) => ({
  id: delivery.id,
  status: delivery.status,
  addressLine: delivery.addressLine,
  city: delivery.city,
  region: delivery.region,
  postalCode: delivery.postalCode,
  transactionId: delivery.transactionId,
  productId: delivery.productId,
  createdAt: delivery.createdAt,
});

export const maskEmail = (email: string) => {
  const [user, domain] = email.split('@');
  return `${user.slice(0, 2)}***@${domain}`;
};

export const maskPhone = (phone: string) => `******${phone.slice(-4)}`;

/** Personal data is masked: the endpoint is reachable by id only. */
export const presentCustomer = (customer: Customer) => ({
  id: customer.id,
  fullName: customer.fullName,
  email: maskEmail(customer.email),
  phone: maskPhone(customer.phone),
});

export const presentTransaction = ({ transaction, delivery }: TransactionDetails) => ({
  id: transaction.id,
  reference: transaction.reference,
  status: transaction.status,
  statusMessage: transaction.statusMessage,
  quantity: transaction.quantity,
  amounts: {
    productInCents: transaction.productAmountInCents,
    baseFeeInCents: transaction.baseFeeInCents,
    deliveryFeeInCents: transaction.deliveryFeeInCents,
    totalInCents: transaction.totalAmountInCents,
    currency: transaction.currency,
  },
  card: transaction.cardLastFour
    ? { brand: transaction.cardBrand, lastFour: transaction.cardLastFour }
    : null,
  productId: transaction.productId,
  customerId: transaction.customerId,
  delivery: delivery ? presentDelivery(delivery) : null,
  createdAt: transaction.createdAt,
  updatedAt: transaction.updatedAt,
});

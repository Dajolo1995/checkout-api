import { ResultAsync } from 'neverthrow';
import { DomainError } from '../errors';
import { Customer, NewCustomer } from '../models/customer';
import { Delivery, DeliveryStatus, NewDelivery } from '../models/delivery';
import { Product } from '../models/product';
import {
  GatewayUpdate,
  NewTransaction,
  Transaction,
} from '../models/transaction';

export const PRODUCT_REPOSITORY = Symbol('PRODUCT_REPOSITORY');
export const CUSTOMER_REPOSITORY = Symbol('CUSTOMER_REPOSITORY');
export const TRANSACTION_REPOSITORY = Symbol('TRANSACTION_REPOSITORY');
export const DELIVERY_REPOSITORY = Symbol('DELIVERY_REPOSITORY');

export interface ProductRepository {
  findAll(): ResultAsync<Product[], DomainError>;
  findById(id: string): ResultAsync<Product | null, DomainError>;
  /** Atomic decrement; resolves false when there is not enough stock. */
  decrementStock(id: string, quantity: number): ResultAsync<boolean, DomainError>;
}

export interface CustomerRepository {
  findById(id: string): ResultAsync<Customer | null, DomainError>;
  upsertByEmail(customer: NewCustomer): ResultAsync<Customer, DomainError>;
}

export interface TransactionRepository {
  create(transaction: NewTransaction): ResultAsync<Transaction, DomainError>;
  findById(id: string): ResultAsync<Transaction | null, DomainError>;
  findByReference(reference: string): ResultAsync<Transaction | null, DomainError>;
  /** Stores gateway data while the transaction is still PENDING (status untouched). */
  attachGatewayData(
    id: string,
    update: Omit<GatewayUpdate, 'status'>,
  ): ResultAsync<Transaction, DomainError>;
  /**
   * Moves a PENDING transaction to a final status.
   * Resolves null when it was already final, which makes settlement idempotent.
   */
  settleIfPending(
    id: string,
    update: GatewayUpdate,
  ): ResultAsync<Transaction | null, DomainError>;
}

export interface DeliveryRepository {
  create(delivery: NewDelivery): ResultAsync<Delivery, DomainError>;
  findById(id: string): ResultAsync<Delivery | null, DomainError>;
  findByTransactionId(
    transactionId: string,
  ): ResultAsync<Delivery | null, DomainError>;
  updateStatus(
    transactionId: string,
    status: DeliveryStatus,
  ): ResultAsync<Delivery, DomainError>;
}

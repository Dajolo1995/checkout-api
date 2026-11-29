import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { errAsync, okAsync, ResultAsync } from 'neverthrow';
import { DomainError } from '../../domain/errors';
import { Customer, NewCustomer } from '../../domain/models/customer';
import { Product } from '../../domain/models/product';
import { GatewayUpdate, Transaction } from '../../domain/models/transaction';
import { APP_CONFIG, AppConfig } from '../../domain/ports/app-config';
import {
  PAYMENT_GATEWAY,
  PaymentGateway,
} from '../../domain/ports/payment-gateway';
import {
  CUSTOMER_REPOSITORY,
  CustomerRepository,
  DELIVERY_REPOSITORY,
  DeliveryRepository,
  PRODUCT_REPOSITORY,
  ProductRepository,
  TRANSACTION_REPOSITORY,
  TransactionRepository,
} from '../../domain/ports/repositories';
import {
  calculateAmounts,
  ensureStock,
  validateQuantity,
} from '../../domain/services/pricing';
import { requireFound, TransactionDetails } from '../shared';
import { SettleTransactionUseCase } from './settle-transaction.use-case';

export interface CreateTransactionInput {
  productId: string;
  quantity: number;
  customer: NewCustomer;
  delivery: {
    addressLine: string;
    city: string;
    region: string;
    postalCode?: string;
  };
  payment: {
    cardToken: string;
    acceptanceToken: string;
    acceptPersonalAuth?: string;
    installments: number;
  };
}

interface Context {
  product: Product;
  customer: Customer;
  transaction: Transaction;
}

export const generateReference = () =>
  `TX-${Date.now()}-${randomBytes(4).toString('hex').toUpperCase()}`;

@Injectable()
export class CreateTransactionUseCase {
  private readonly logger = new Logger(CreateTransactionUseCase.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PRODUCT_REPOSITORY) private readonly products: ProductRepository,
    @Inject(CUSTOMER_REPOSITORY)
    private readonly customers: CustomerRepository,
    @Inject(TRANSACTION_REPOSITORY)
    private readonly transactions: TransactionRepository,
    @Inject(DELIVERY_REPOSITORY)
    private readonly deliveries: DeliveryRepository,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly settle: SettleTransactionUseCase,
  ) {}

  execute(
    input: CreateTransactionInput,
  ): ResultAsync<TransactionDetails, DomainError> {
    return validateQuantity(input.quantity)
      .asyncAndThen(() => this.products.findById(input.productId))
      .andThen(requireFound<Product>('Producto'))
      .andThen((product) => ensureStock(product, input.quantity))
      .andThen((product) =>
        this.customers
          .upsertByEmail(input.customer)
          .map((customer) => ({ product, customer })),
      )
      .andThen(({ product, customer }) =>
        this.createPendingTransaction(input, product, customer),
      )
      .andThen((ctx) => this.createDelivery(input, ctx))
      .andThen((ctx) => this.charge(input, ctx))
      .andThen((transaction) =>
        this.deliveries
          .findByTransactionId(transaction.id)
          .map((delivery) => ({ transaction, delivery })),
      );
  }

  private createPendingTransaction(
    input: CreateTransactionInput,
    product: Product,
    customer: Customer,
  ): ResultAsync<Context, DomainError> {
    const amounts = calculateAmounts(product, input.quantity, this.config);
    return this.transactions
      .create({
        reference: generateReference(),
        quantity: input.quantity,
        currency: this.config.currency,
        productId: product.id,
        customerId: customer.id,
        ...amounts,
      })
      // Only ids, amounts and status: never customer or payment data.
      .andTee((transaction) =>
        this.logger.log(
          `Transaction created id=${transaction.id} reference=${transaction.reference} status=${transaction.status} total=${transaction.totalAmountInCents} ${transaction.currency} productId=${transaction.productId} quantity=${transaction.quantity}`,
        ),
      )
      .map((transaction) => ({ product, customer, transaction }));
  }

  private createDelivery(input: CreateTransactionInput, ctx: Context) {
    return this.deliveries
      .create({
        addressLine: input.delivery.addressLine,
        city: input.delivery.city,
        region: input.delivery.region,
        postalCode: input.delivery.postalCode ?? null,
        phone: ctx.customer.phone,
        transactionId: ctx.transaction.id,
        customerId: ctx.customer.id,
        productId: ctx.product.id,
      })
      .map(() => ctx);
  }

  /**
   * Gateway failures do not break the chain: the transaction is settled as
   * ERROR so the client always gets a final, persisted answer.
   */
  private charge(
    input: CreateTransactionInput,
    { customer, transaction }: Context,
  ): ResultAsync<Transaction, DomainError> {
    return this.gateway
      .chargeCard({
        reference: transaction.reference,
        amountInCents: transaction.totalAmountInCents,
        currency: transaction.currency,
        customerEmail: customer.email,
        customerFullName: customer.fullName,
        customerPhone: customer.phone,
        cardToken: input.payment.cardToken,
        installments: input.payment.installments,
        acceptanceToken: input.payment.acceptanceToken,
        acceptPersonalAuth: input.payment.acceptPersonalAuth,
      })
      .andTee((result) =>
        this.logger.log(
          `Gateway responded reference=${transaction.reference} gatewayTransactionId=${result.gatewayTransactionId} status=${result.status}`,
        ),
      )
      .orTee((error) => {
        if (error.code === 'PAYMENT_GATEWAY') {
          this.logger.warn(
            `Gateway failed, marking transaction as ERROR reference=${transaction.reference} message=${error.message}`,
          );
        }
      })
      .map((result): GatewayUpdate => result)
      .orElse((error) =>
        error.code === 'PAYMENT_GATEWAY'
          ? okAsync<GatewayUpdate, DomainError>({
              status: 'ERROR',
              statusMessage: error.message,
            })
          : errAsync(error),
      )
      .andThen((update) =>
        update.status === 'PENDING'
          ? this.transactions.attachGatewayData(transaction.id, update)
          : this.settle.execute(transaction, update),
      );
  }
}

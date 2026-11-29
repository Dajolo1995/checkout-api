import { Global, Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { APP_CONFIG, AppConfig } from '../domain/ports/app-config';
import { PAYMENT_GATEWAY } from '../domain/ports/payment-gateway';
import {
  CUSTOMER_REPOSITORY,
  DELIVERY_REPOSITORY,
  PRODUCT_REPOSITORY,
  TRANSACTION_REPOSITORY,
} from '../domain/ports/repositories';
import { loadConfig } from './config/load-config';
import { CardPaymentGatewayAdapter } from './payment/card-payment-gateway.adapter';
import { createPool, PG_POOL } from './persistence/database';
import { PgCustomerRepository } from './persistence/pg-customer.repository';
import { PgDeliveryRepository } from './persistence/pg-delivery.repository';
import { PgProductRepository } from './persistence/pg-product.repository';
import { PgTransactionRepository } from './persistence/pg-transaction.repository';

/** Wires every port of the domain to its adapter. */
@Global()
@Module({
  providers: [
    { provide: APP_CONFIG, useFactory: () => loadConfig() },
    {
      provide: PG_POOL,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        createPool(config.databaseUrl, config.databaseSsl),
    },
    { provide: PRODUCT_REPOSITORY, useClass: PgProductRepository },
    { provide: CUSTOMER_REPOSITORY, useClass: PgCustomerRepository },
    { provide: TRANSACTION_REPOSITORY, useClass: PgTransactionRepository },
    { provide: DELIVERY_REPOSITORY, useClass: PgDeliveryRepository },
    { provide: PAYMENT_GATEWAY, useClass: CardPaymentGatewayAdapter },
  ],
  exports: [
    APP_CONFIG,
    PRODUCT_REPOSITORY,
    CUSTOMER_REPOSITORY,
    TRANSACTION_REPOSITORY,
    DELIVERY_REPOSITORY,
    PAYMENT_GATEWAY,
  ],
})
export class InfrastructureModule implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onModuleDestroy() {
    await this.pool.end();
  }
}

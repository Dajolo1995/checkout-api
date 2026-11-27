import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { CreateTransactionUseCase } from './application/use-cases/create-transaction.use-case';
import { GetTransactionUseCase } from './application/use-cases/get-transaction.use-case';
import { HandlePaymentEventUseCase } from './application/use-cases/handle-payment-event.use-case';
import {
  GetAcceptanceTokensUseCase,
  GetCustomerUseCase,
  GetDeliveryUseCase,
  GetProductsUseCase,
  GetProductUseCase,
} from './application/use-cases/queries.use-case';
import { SettleTransactionUseCase } from './application/use-cases/settle-transaction.use-case';
import { CustomersController } from './infrastructure/http/controllers/customers.controller';
import { DeliveriesController } from './infrastructure/http/controllers/deliveries.controller';
import { HealthController } from './infrastructure/http/controllers/health.controller';
import { PaymentsController } from './infrastructure/http/controllers/payments.controller';
import { ProductsController } from './infrastructure/http/controllers/products.controller';
import { TransactionsController } from './infrastructure/http/controllers/transactions.controller';
import { InfrastructureModule } from './infrastructure/infrastructure.module';

@Module({
  imports: [
    InfrastructureModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 60 }]),
  ],
  controllers: [
    HealthController,
    ProductsController,
    TransactionsController,
    CustomersController,
    DeliveriesController,
    PaymentsController,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    SettleTransactionUseCase,
    CreateTransactionUseCase,
    GetTransactionUseCase,
    HandlePaymentEventUseCase,
    GetProductsUseCase,
    GetProductUseCase,
    GetCustomerUseCase,
    GetDeliveryUseCase,
    GetAcceptanceTokensUseCase,
  ],
})
export class AppModule {}

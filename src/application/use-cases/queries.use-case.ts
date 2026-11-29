import { Inject, Injectable } from '@nestjs/common';
import { ResultAsync } from 'neverthrow';
import { DomainError } from '../../domain/errors';
import { Customer } from '../../domain/models/customer';
import { Delivery } from '../../domain/models/delivery';
import { Product } from '../../domain/models/product';
import {
  AcceptanceTokens,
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
} from '../../domain/ports/repositories';
import { requireFound } from '../shared';

@Injectable()
export class GetProductsUseCase {
  constructor(
    @Inject(PRODUCT_REPOSITORY) private readonly products: ProductRepository,
  ) {}

  execute(): ResultAsync<Product[], DomainError> {
    return this.products.findAll();
  }
}

@Injectable()
export class GetProductUseCase {
  constructor(
    @Inject(PRODUCT_REPOSITORY) private readonly products: ProductRepository,
  ) {}

  execute(id: string): ResultAsync<Product, DomainError> {
    return this.products.findById(id).andThen(requireFound<Product>('Producto'));
  }
}

@Injectable()
export class GetCustomerUseCase {
  constructor(
    @Inject(CUSTOMER_REPOSITORY)
    private readonly customers: CustomerRepository,
  ) {}

  execute(id: string): ResultAsync<Customer, DomainError> {
    return this.customers
      .findById(id)
      .andThen(requireFound<Customer>('Cliente'));
  }
}

@Injectable()
export class GetDeliveryUseCase {
  constructor(
    @Inject(DELIVERY_REPOSITORY)
    private readonly deliveries: DeliveryRepository,
  ) {}

  execute(id: string): ResultAsync<Delivery, DomainError> {
    return this.deliveries
      .findById(id)
      .andThen(requireFound<Delivery>('Entrega'));
  }
}

@Injectable()
export class GetAcceptanceTokensUseCase {
  constructor(
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  execute(): ResultAsync<AcceptanceTokens, DomainError> {
    return this.gateway.getAcceptanceTokens();
  }
}

import {
  customer,
  delivery,
  mockCustomers,
  mockDeliveries,
  mockGateway,
  mockProducts,
  ok,
  product,
} from '../../test-utils/fixtures';
import {
  GetAcceptanceTokensUseCase,
  GetCustomerUseCase,
  GetDeliveryUseCase,
  GetProductsUseCase,
  GetProductUseCase,
} from './queries.use-case';

describe('query use cases', () => {
  it('lists products', async () => {
    expect((await new GetProductsUseCase(mockProducts()).execute())._unsafeUnwrap()).toEqual([product]);
  });

  it('gets a product or NOT_FOUND', async () => {
    const products = mockProducts();
    const useCase = new GetProductUseCase(products);
    expect((await useCase.execute(product.id))._unsafeUnwrap()).toEqual(product);
    products.findById.mockReturnValue(ok(null));
    expect((await useCase.execute('x'))._unsafeUnwrapErr().code).toBe('NOT_FOUND');
  });

  it('gets a customer or NOT_FOUND', async () => {
    const customers = mockCustomers();
    const useCase = new GetCustomerUseCase(customers);
    expect((await useCase.execute(customer.id))._unsafeUnwrap()).toEqual(customer);
    customers.findById.mockReturnValue(ok(null));
    expect((await useCase.execute('x'))._unsafeUnwrapErr().code).toBe('NOT_FOUND');
  });

  it('gets a delivery or NOT_FOUND', async () => {
    const deliveries = mockDeliveries();
    const useCase = new GetDeliveryUseCase(deliveries);
    expect((await useCase.execute(delivery.id))._unsafeUnwrap()).toEqual(delivery);
    deliveries.findById.mockReturnValue(ok(null));
    expect((await useCase.execute('x'))._unsafeUnwrapErr().code).toBe('NOT_FOUND');
  });

  it('returns the acceptance tokens', async () => {
    const result = await new GetAcceptanceTokensUseCase(mockGateway()).execute();
    expect(result._unsafeUnwrap().acceptanceToken).toBe('acc');
  });
});

import { Controller, Get, Param } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GetProductsUseCase,
  GetProductUseCase,
} from '../../../application/use-cases/queries.use-case';
import { presentProduct } from '../presenters/presenters';
import { unwrapOrThrow } from '../result-to-http';
import { uuidPipe } from './uuid.pipe';

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly getProducts: GetProductsUseCase,
    private readonly getProduct: GetProductUseCase,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lista los productos con su stock disponible' })
  @ApiOkResponse({ description: 'Productos de la tienda' })
  async findAll() {
    const products = await unwrapOrThrow(this.getProducts.execute());
    return products.map(presentProduct);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle y stock de un producto' })
  async findOne(@Param('id', uuidPipe) id: string) {
    return presentProduct(await unwrapOrThrow(this.getProduct.execute(id)));
  }
}

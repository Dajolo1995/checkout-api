import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetCustomerUseCase } from '../../../application/use-cases/queries.use-case';
import { presentCustomer } from '../presenters/presenters';
import { unwrapOrThrow } from '../result-to-http';
import { uuidPipe } from './uuid.pipe';

@ApiTags('customers')
@Controller('customers')
export class CustomersController {
  constructor(private readonly getCustomer: GetCustomerUseCase) {}

  @Get(':id')
  @ApiOperation({ summary: 'Datos del cliente (correo y celular enmascarados)' })
  async findOne(@Param('id', uuidPipe) id: string) {
    return presentCustomer(await unwrapOrThrow(this.getCustomer.execute(id)));
  }
}

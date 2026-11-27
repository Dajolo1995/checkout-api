import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetDeliveryUseCase } from '../../../application/use-cases/queries.use-case';
import { presentDelivery } from '../presenters/presenters';
import { unwrapOrThrow } from '../result-to-http';
import { uuidPipe } from './uuid.pipe';

@ApiTags('deliveries')
@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly getDelivery: GetDeliveryUseCase) {}

  @Get(':id')
  @ApiOperation({ summary: 'Estado de una entrega' })
  async findOne(@Param('id', uuidPipe) id: string) {
    return presentDelivery(await unwrapOrThrow(this.getDelivery.execute(id)));
  }
}

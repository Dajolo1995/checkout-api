import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CreateTransactionUseCase } from '../../../application/use-cases/create-transaction.use-case';
import { GetTransactionUseCase } from '../../../application/use-cases/get-transaction.use-case';
import { CreateTransactionDto } from '../dto/create-transaction.dto';
import { presentTransaction } from '../presenters/presenters';
import { unwrapOrThrow } from '../result-to-http';
import { uuidPipe } from './uuid.pipe';

@ApiTags('transactions')
@Controller('transactions')
export class TransactionsController {
  constructor(
    private readonly createTransaction: CreateTransactionUseCase,
    private readonly getTransaction: GetTransactionUseCase,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Crea la transacción en PENDING y la cobra con la tarjeta tokenizada',
  })
  @ApiCreatedResponse({ description: 'Transacción creada (puede seguir en PENDING)' })
  @ApiBadRequestResponse({ description: 'Datos inválidos' })
  @ApiNotFoundResponse({ description: 'Producto no encontrado' })
  @ApiConflictResponse({ description: 'Sin stock suficiente' })
  async create(@Body() dto: CreateTransactionDto) {
    return presentTransaction(
      await unwrapOrThrow(this.createTransaction.execute(dto)),
    );
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta la transacción; si sigue PENDING sincroniza con la pasarela',
  })
  async findOne(@Param('id', uuidPipe) id: string) {
    return presentTransaction(await unwrapOrThrow(this.getTransaction.execute(id)));
  }
}

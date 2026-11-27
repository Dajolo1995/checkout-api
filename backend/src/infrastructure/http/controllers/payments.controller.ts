import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { HandlePaymentEventUseCase } from '../../../application/use-cases/handle-payment-event.use-case';
import { GetAcceptanceTokensUseCase } from '../../../application/use-cases/queries.use-case';
import { unwrapOrThrow } from '../result-to-http';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly getAcceptanceTokens: GetAcceptanceTokensUseCase,
    private readonly handlePaymentEvent: HandlePaymentEventUseCase,
  ) {}

  @Get('acceptance-tokens')
  @ApiOperation({ summary: 'Tokens y enlaces de términos que el cliente debe aceptar' })
  acceptanceTokens() {
    return unwrapOrThrow(this.getAcceptanceTokens.execute());
  }

  @Post('events')
  @HttpCode(200)
  @SkipThrottle()
  @ApiOperation({ summary: 'Webhook de la pasarela (firma verificada con checksum)' })
  async events(@Body() payload: unknown) {
    const transaction = await unwrapOrThrow(this.handlePaymentEvent.execute(payload));
    return { received: true, status: transaction.status };
  }
}

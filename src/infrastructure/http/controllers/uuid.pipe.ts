import { BadRequestException, ParseUUIDPipe } from '@nestjs/common';

export const uuidPipe = new ParseUUIDPipe({
  exceptionFactory: () =>
    new BadRequestException('El identificador debe ser un UUID válido'),
});

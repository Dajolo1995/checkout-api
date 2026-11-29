import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ResultAsync } from 'neverthrow';
import { DomainError, DomainErrorCode } from '../../domain/errors';

const HTTP_STATUS: Record<DomainErrorCode, HttpStatus> = {
  NOT_FOUND: HttpStatus.NOT_FOUND,
  VALIDATION: HttpStatus.BAD_REQUEST,
  OUT_OF_STOCK: HttpStatus.CONFLICT,
  PAYMENT_GATEWAY: HttpStatus.BAD_GATEWAY,
  PERSISTENCE: HttpStatus.INTERNAL_SERVER_ERROR,
  INVALID_SIGNATURE: HttpStatus.UNAUTHORIZED,
};

const logger = new Logger('HttpResult');

/** End of the railway: success becomes the body, failure an HTTP error. */
export const unwrapOrThrow = async <T>(
  result: ResultAsync<T, DomainError>,
): Promise<T> => {
  const outcome = await result;
  if (outcome.isOk()) return outcome.value;

  const { code, message, cause } = outcome.error;
  const status = HTTP_STATUS[code];
  if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
    logger.error(`${code}: ${message}`, cause instanceof Error ? cause.stack : cause);
  }
  throw new HttpException({ statusCode: status, error: code, message }, status);
};

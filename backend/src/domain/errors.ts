export type DomainErrorCode =
  | 'NOT_FOUND'
  | 'VALIDATION'
  | 'OUT_OF_STOCK'
  | 'PAYMENT_GATEWAY'
  | 'PERSISTENCE'
  | 'INVALID_SIGNATURE';

/**
 * Error travelling through the failure track of every use case.
 * Messages are user-facing, so they are written in Spanish.
 */
export class DomainError {
  constructor(
    public readonly code: DomainErrorCode,
    public readonly message: string,
    public readonly cause?: unknown,
  ) {}
}

export const notFound = (entity: string) =>
  new DomainError('NOT_FOUND', `${entity} no encontrado`);

export const validationError = (message: string) =>
  new DomainError('VALIDATION', message);

export const outOfStock = () =>
  new DomainError('OUT_OF_STOCK', 'No hay unidades suficientes en stock');

export const gatewayError = (message: string, cause?: unknown) =>
  new DomainError('PAYMENT_GATEWAY', message, cause);

export const persistenceError = (cause?: unknown) =>
  new DomainError('PERSISTENCE', 'Error de base de datos', cause);

export const invalidSignature = () =>
  new DomainError('INVALID_SIGNATURE', 'Firma del evento inválida');

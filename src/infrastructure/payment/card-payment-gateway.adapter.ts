import { Inject, Injectable, Logger } from '@nestjs/common';
import { errAsync, okAsync, ResultAsync } from 'neverthrow';
import {
  DomainError,
  gatewayError,
  invalidSignature,
  validationError,
} from '../../domain/errors';
import { TransactionStatus } from '../../domain/models/transaction';
import { APP_CONFIG, AppConfig } from '../../domain/ports/app-config';
import {
  AcceptanceTokens,
  CardChargeRequest,
  GatewayTransaction,
  PaymentEvent,
  PaymentGateway,
} from '../../domain/ports/payment-gateway';
import {
  eventChecksum,
  integritySignature,
  readPath,
  safeEqualHex,
} from './signatures';

const REQUEST_TIMEOUT_MS = 10000;
const KNOWN_STATUSES: TransactionStatus[] = [
  'PENDING',
  'APPROVED',
  'DECLINED',
  'VOIDED',
  'ERROR',
];

interface GatewayTransactionData {
  id: string;
  status: string;
  status_message?: string | null;
  payment_method?: { extra?: { brand?: string; last_four?: string } };
}

interface GatewayErrorBody {
  error?: { type?: string; reason?: string; messages?: Record<string, string[]> };
}

export const normalizeStatus = (status: string): TransactionStatus =>
  KNOWN_STATUSES.includes(status as TransactionStatus)
    ? (status as TransactionStatus)
    : 'PENDING';

export const extractGatewayMessage = (body: unknown): string => {
  const error = (body as GatewayErrorBody | null)?.error;
  if (error?.messages) {
    const details = Object.entries(error.messages)
      .map(([field, messages]) => `${field}: ${messages.join(', ')}`)
      .join('; ');
    return `La pasarela rechazó la solicitud (${details})`;
  }
  if (error?.reason) return `La pasarela rechazó la solicitud (${error.reason})`;
  return 'La pasarela de pagos respondió con un error';
};

const toGatewayTransaction = (
  data: GatewayTransactionData,
): GatewayTransaction => ({
  gatewayTransactionId: data.id,
  status: normalizeStatus(data.status),
  statusMessage: data.status_message ?? null,
  cardBrand: data.payment_method?.extra?.brand ?? null,
  cardLastFour: data.payment_method?.extra?.last_four ?? null,
});

/** Adapter for the card payment provider REST API (sandbox in this project). */
@Injectable()
export class CardPaymentGatewayAdapter implements PaymentGateway {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  getAcceptanceTokens(): ResultAsync<AcceptanceTokens, DomainError> {
    return this.request<{
      data: {
        presigned_acceptance: { acceptance_token: string; permalink: string };
        presigned_personal_data_auth?: {
          acceptance_token: string;
          permalink: string;
        };
      };
    }>(`/merchants/${this.config.payment.publicKey}`).map(({ data }) => ({
      acceptanceToken: data.presigned_acceptance.acceptance_token,
      acceptancePermalink: data.presigned_acceptance.permalink,
      personalDataAuthToken:
        data.presigned_personal_data_auth?.acceptance_token ?? null,
      personalDataAuthPermalink:
        data.presigned_personal_data_auth?.permalink ?? null,
    }));
  }

  chargeCard(
    request: CardChargeRequest,
  ): ResultAsync<GatewayTransaction, DomainError> {
    const body = {
      acceptance_token: request.acceptanceToken,
      ...(request.acceptPersonalAuth
        ? { accept_personal_auth: request.acceptPersonalAuth }
        : {}),
      amount_in_cents: request.amountInCents,
      currency: request.currency,
      signature: integritySignature(
        request.reference,
        request.amountInCents,
        request.currency,
        this.config.payment.integritySecret,
      ),
      customer_email: request.customerEmail,
      reference: request.reference,
      payment_method: {
        type: 'CARD',
        token: request.cardToken,
        installments: request.installments,
      },
      customer_data: {
        full_name: request.customerFullName,
        phone_number: `57${request.customerPhone}`,
      },
    };

    return this.request<{ data: GatewayTransactionData }>('/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.config.payment.privateKey}` },
      body: JSON.stringify(body),
    }).map(({ data }) => toGatewayTransaction(data));
  }

  getTransaction(
    gatewayTransactionId: string,
  ): ResultAsync<GatewayTransaction, DomainError> {
    return this.request<{ data: GatewayTransactionData }>(
      `/transactions/${encodeURIComponent(gatewayTransactionId)}`,
      { headers: { Authorization: `Bearer ${this.config.payment.publicKey}` } },
    ).map(({ data }) => toGatewayTransaction(data));
  }

  parseEvent(payload: unknown): ResultAsync<PaymentEvent, DomainError> {
    const properties = readPath(payload, 'signature.properties');
    const checksum = readPath(payload, 'signature.checksum');
    const timestamp = readPath(payload, 'timestamp');
    const data = readPath(payload, 'data');
    const transaction = readPath(data, 'transaction') as
      | { id?: string; status?: string; reference?: string; status_message?: string }
      | undefined;

    if (
      !Array.isArray(properties) ||
      typeof checksum !== 'string' ||
      (typeof timestamp !== 'number' && typeof timestamp !== 'string') ||
      !transaction?.id ||
      !transaction.status ||
      !transaction.reference
    ) {
      return errAsync(validationError('Evento con formato inválido'));
    }

    const expected = eventChecksum(
      data,
      properties as string[],
      timestamp,
      this.config.payment.eventsSecret,
    );
    if (!safeEqualHex(expected, checksum)) return errAsync(invalidSignature());

    return okAsync({
      reference: transaction.reference,
      gatewayTransactionId: transaction.id,
      status: transaction.status,
      statusMessage: transaction.status_message ?? null,
    });
  }

  private request<T>(
    path: string,
    init: RequestInit = {},
  ): ResultAsync<T, DomainError> {
    return ResultAsync.fromPromise(
      fetch(`${this.config.payment.apiUrl}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...init.headers },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }),
      (error) =>
        gatewayError('No fue posible conectar con la pasarela de pagos', error),
    ).andThen((response) =>
      ResultAsync.fromPromise(response.json() as Promise<unknown>, (error) =>
        gatewayError('Respuesta inválida de la pasarela de pagos', error),
      ).andThen((body) =>
        response.ok
          ? okAsync(body as T)
          : errAsync(gatewayError(extractGatewayMessage(body), body)),
      ),
    );
  }
}

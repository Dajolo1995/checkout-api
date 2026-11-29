import { ResultAsync } from 'neverthrow';
import { DomainError } from '../errors';
import { GatewayUpdate } from '../models/transaction';

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface AcceptanceTokens {
  acceptanceToken: string;
  acceptancePermalink: string;
  personalDataAuthToken: string | null;
  personalDataAuthPermalink: string | null;
}

export interface CardChargeRequest {
  reference: string;
  amountInCents: number;
  currency: string;
  customerEmail: string;
  customerFullName: string;
  customerPhone: string;
  cardToken: string;
  installments: number;
  acceptanceToken: string;
  acceptPersonalAuth?: string;
}

export interface GatewayTransaction extends GatewayUpdate {
  gatewayTransactionId: string;
}

export interface PaymentEvent {
  reference: string;
  gatewayTransactionId: string;
  status: string;
  statusMessage: string | null;
}

export interface PaymentGateway {
  getAcceptanceTokens(): ResultAsync<AcceptanceTokens, DomainError>;
  chargeCard(request: CardChargeRequest): ResultAsync<GatewayTransaction, DomainError>;
  getTransaction(
    gatewayTransactionId: string,
  ): ResultAsync<GatewayTransaction, DomainError>;
  /** Verifies the event checksum and extracts the transaction data. */
  parseEvent(payload: unknown): ResultAsync<PaymentEvent, DomainError>;
}

export type TransactionStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'DECLINED'
  | 'VOIDED'
  | 'ERROR';

export const FINAL_STATUSES: readonly TransactionStatus[] = [
  'APPROVED',
  'DECLINED',
  'VOIDED',
  'ERROR',
];

export const isFinalStatus = (status: string): status is TransactionStatus =>
  (FINAL_STATUSES as readonly string[]).includes(status);

export interface Transaction {
  id: string;
  reference: string;
  status: TransactionStatus;
  quantity: number;
  productAmountInCents: number;
  baseFeeInCents: number;
  deliveryFeeInCents: number;
  totalAmountInCents: number;
  currency: string;
  gatewayTransactionId: string | null;
  statusMessage: string | null;
  cardBrand: string | null;
  cardLastFour: string | null;
  productId: string;
  customerId: string;
  createdAt: Date;
  updatedAt: Date;
}

export type NewTransaction = Pick<
  Transaction,
  | 'reference'
  | 'quantity'
  | 'productAmountInCents'
  | 'baseFeeInCents'
  | 'deliveryFeeInCents'
  | 'totalAmountInCents'
  | 'currency'
  | 'productId'
  | 'customerId'
>;

export interface GatewayUpdate {
  status: TransactionStatus;
  gatewayTransactionId?: string | null;
  statusMessage?: string | null;
  cardBrand?: string | null;
  cardLastFour?: string | null;
}

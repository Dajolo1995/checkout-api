export type DeliveryStatus = 'PENDING' | 'ASSIGNED' | 'CANCELLED';

export interface Delivery {
  id: string;
  status: DeliveryStatus;
  addressLine: string;
  city: string;
  region: string;
  postalCode: string | null;
  phone: string;
  transactionId: string;
  customerId: string;
  productId: string;
  createdAt: Date;
}

export type NewDelivery = Omit<Delivery, 'id' | 'status' | 'createdAt'>;

export interface Customer {
  id: string;
  fullName: string;
  email: string;
  phone: string;
}

export type NewCustomer = Omit<Customer, 'id'>;

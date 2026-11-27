export const APP_CONFIG = Symbol('APP_CONFIG');

export interface AppConfig {
  port: number;
  corsOrigins: string[];
  databaseUrl: string;
  databaseSsl: boolean;
  baseFeeInCents: number;
  deliveryFeeInCents: number;
  currency: string;
  payment: {
    apiUrl: string;
    publicKey: string;
    privateKey: string;
    integritySecret: string;
    eventsSecret: string;
  };
}

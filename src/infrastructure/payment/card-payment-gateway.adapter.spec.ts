import { config } from '../../test-utils/fixtures';
import {
  CardPaymentGatewayAdapter,
  extractGatewayMessage,
  normalizeStatus,
} from './card-payment-gateway.adapter';
import { eventChecksum, integritySignature, readPath, safeEqualHex, sha256 } from './signatures';

const response = (body: unknown, ok = true) =>
  ({ ok, json: jest.fn().mockResolvedValue(body) }) as unknown as Response;

const chargeRequest = {
  reference: 'TX-1',
  amountInCents: 11300000,
  currency: 'COP',
  customerEmail: 'daniel@test.com',
  customerFullName: 'Daniel Lobo',
  customerPhone: '3001234567',
  cardToken: 'tok_test_1',
  installments: 2,
  acceptanceToken: 'acc',
};

describe('signatures', () => {
  it('builds the integrity signature from reference, amount, currency and secret', () => {
    expect(integritySignature('TX-1', 100, 'COP', 'secret')).toBe(sha256('TX-1100COPsecret'));
  });

  it('reads nested paths safely', () => {
    expect(readPath({ a: { b: 1 } }, 'a.b')).toBe(1);
    expect(readPath({ a: null }, 'a.b')).toBeUndefined();
  });

  it('computes the event checksum and compares hex case-insensitively', () => {
    const data = { transaction: { id: 'gw-1', status: 'APPROVED' } };
    const checksum = eventChecksum(data, ['transaction.id', 'transaction.status'], 123, 's');
    expect(checksum).toBe(sha256('gw-1APPROVED123s'));
    expect(safeEqualHex(checksum.toUpperCase(), checksum)).toBe(true);
    expect(safeEqualHex('abc', checksum)).toBe(false);
  });
});

describe('gateway helpers', () => {
  it('normalizes unknown statuses to PENDING', () => {
    expect(normalizeStatus('APPROVED')).toBe('APPROVED');
    expect(normalizeStatus('WEIRD')).toBe('PENDING');
  });

  it('extracts readable gateway messages', () => {
    expect(extractGatewayMessage({ error: { messages: { token: ['inválido'] } } })).toContain(
      'token: inválido',
    );
    expect(extractGatewayMessage({ error: { reason: 'Llave inválida' } })).toContain('Llave inválida');
    expect(extractGatewayMessage(null)).toBe('La pasarela de pagos respondió con un error');
  });
});

describe('CardPaymentGatewayAdapter', () => {
  const adapter = new CardPaymentGatewayAdapter(config);
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => fetchMock.mockRestore());

  it('gets the acceptance tokens of the merchant', async () => {
    fetchMock.mockResolvedValue(
      response({
        data: {
          presigned_acceptance: { acceptance_token: 'acc', permalink: 'https://t' },
          presigned_personal_data_auth: { acceptance_token: 'pda', permalink: 'https://p' },
        },
      }),
    );
    const result = await adapter.getAcceptanceTokens();
    expect(fetchMock.mock.calls[0][0]).toBe('https://gateway.test/v1/merchants/pub_test');
    expect(result._unsafeUnwrap()).toEqual({
      acceptanceToken: 'acc',
      acceptancePermalink: 'https://t',
      personalDataAuthToken: 'pda',
      personalDataAuthPermalink: 'https://p',
    });
  });

  it('handles merchants without personal data authorization', async () => {
    fetchMock.mockResolvedValue(
      response({ data: { presigned_acceptance: { acceptance_token: 'acc', permalink: 'https://t' } } }),
    );
    const tokens = (await adapter.getAcceptanceTokens())._unsafeUnwrap();
    expect(tokens.personalDataAuthToken).toBeNull();
    expect(tokens.personalDataAuthPermalink).toBeNull();
  });

  it('charges the card with the private key and the integrity signature', async () => {
    fetchMock.mockResolvedValue(
      response({
        data: {
          id: 'gw-1',
          status: 'PENDING',
          payment_method: { extra: { brand: 'VISA', last_four: '4242' } },
        },
      }),
    );

    const result = await adapter.chargeCard({ ...chargeRequest, acceptPersonalAuth: 'pda' });

    const [url, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(init.body);
    expect(url).toBe('https://gateway.test/v1/transactions');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer prv_test');
    expect(body.signature).toBe(integritySignature('TX-1', 11300000, 'COP', 'integrity_test'));
    expect(body.payment_method).toEqual({ type: 'CARD', token: 'tok_test_1', installments: 2 });
    expect(body.accept_personal_auth).toBe('pda');
    expect(body.customer_data.phone_number).toBe('573001234567');
    expect(result._unsafeUnwrap()).toEqual({
      gatewayTransactionId: 'gw-1',
      status: 'PENDING',
      statusMessage: null,
      cardBrand: 'VISA',
      cardLastFour: '4242',
    });
  });

  it('omits the personal data authorization when not provided', async () => {
    fetchMock.mockResolvedValue(response({ data: { id: 'gw-1', status: 'DECLINED', status_message: 'Fondos' } }));
    const result = await adapter.chargeCard(chargeRequest);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty('accept_personal_auth');
    expect(result._unsafeUnwrap()).toMatchObject({ status: 'DECLINED', statusMessage: 'Fondos', cardBrand: null });
  });

  it('maps gateway rejections to PAYMENT_GATEWAY errors', async () => {
    fetchMock.mockResolvedValue(response({ error: { reason: 'Token vencido' } }, false));
    const error = (await adapter.chargeCard(chargeRequest))._unsafeUnwrapErr();
    expect(error.code).toBe('PAYMENT_GATEWAY');
    expect(error.message).toContain('Token vencido');
  });

  it('maps network failures and invalid JSON to PAYMENT_GATEWAY errors', async () => {
    fetchMock.mockRejectedValueOnce(new Error('ECONNRESET'));
    expect((await adapter.getTransaction('gw-1'))._unsafeUnwrapErr().message).toContain('conectar');

    fetchMock.mockResolvedValueOnce({ ok: true, json: jest.fn().mockRejectedValue(new Error('bad')) });
    expect((await adapter.getTransaction('gw-1'))._unsafeUnwrapErr().message).toContain('inválida');
  });

  it('queries a transaction by gateway id', async () => {
    fetchMock.mockResolvedValue(response({ data: { id: 'gw-1', status: 'APPROVED' } }));
    const result = await adapter.getTransaction('gw-1');
    expect(fetchMock.mock.calls[0][0]).toBe('https://gateway.test/v1/transactions/gw-1');
    expect(result._unsafeUnwrap().status).toBe('APPROVED');
  });

  describe('parseEvent', () => {
    const buildEvent = (secret = 'events_test') => {
      const data = { transaction: { id: 'gw-1', status: 'APPROVED', reference: 'TX-1', amount_in_cents: 100 } };
      const properties = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];
      return {
        event: 'transaction.updated',
        data,
        timestamp: 1700000000,
        signature: { properties, checksum: eventChecksum(data, properties, 1700000000, secret) },
      };
    };

    it('accepts events with a valid checksum', async () => {
      expect((await adapter.parseEvent(buildEvent()))._unsafeUnwrap()).toEqual({
        reference: 'TX-1',
        gatewayTransactionId: 'gw-1',
        status: 'APPROVED',
        statusMessage: null,
      });
    });

    it('rejects tampered events', async () => {
      expect((await adapter.parseEvent(buildEvent('other')))._unsafeUnwrapErr().code).toBe(
        'INVALID_SIGNATURE',
      );
    });

    it.each([null, {}, { signature: { properties: [], checksum: 'x' }, timestamp: 1, data: {} }])(
      'rejects malformed payload %#',
      async (payload) => {
        expect((await adapter.parseEvent(payload))._unsafeUnwrapErr().code).toBe('VALIDATION');
      },
    );
  });
});

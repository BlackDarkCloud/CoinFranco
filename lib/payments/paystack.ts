import 'server-only';
import crypto from 'node:crypto';
import type { InitializeInput, PaymentProvider, VerifiedPayment } from './provider';

const BASE = 'https://api.paystack.co';

function secret() {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error('PAYSTACK_SECRET_KEY is not set');
  return key;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${secret()}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {})
    },
    cache: 'no-store'
  });
  const body = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: T };
  if (!res.ok || !body.status) {
    throw new Error(`Paystack ${path} failed: ${res.status} ${body.message ?? ''}`.trim());
  }
  return body.data as T;
}

export const paystack: PaymentProvider = {
  name: 'paystack',

  async initialize(input: InitializeInput) {
    const data = await call<{ authorization_url: string }>('/transaction/initialize', {
      method: 'POST',
      body: JSON.stringify({
        email: input.email,
        amount: input.amountPesewas, // GHS subunit = pesewas
        currency: 'GHS',
        reference: input.reference,
        callback_url: input.callbackUrl,
        metadata: input.metadata,
        ...(input.subaccount ? { subaccount: input.subaccount } : {})
      })
    });
    return { authorizationUrl: data.authorization_url };
  },

  async verify(reference: string): Promise<VerifiedPayment> {
    const d = await call<{
      id: number;
      status: string;
      reference: string;
      amount: number;
      currency: string;
      channel: string | null;
      paid_at: string | null;
    }>(`/transaction/verify/${encodeURIComponent(reference)}`);
    const status =
      d.status === 'success' ? 'success' : d.status === 'abandoned' ? 'abandoned' : d.status === 'failed' ? 'failed' : 'pending';
    return {
      reference: d.reference,
      status,
      amountPesewas: d.amount,
      currency: d.currency,
      providerTransactionId: String(d.id),
      channel: d.channel,
      paidAt: d.paid_at,
      raw: d
    };
  },

  verifyWebhookSignature(rawBody: string, signature: string | null) {
    if (!signature) return false;
    const expected = crypto.createHmac('sha512', secret()).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
};

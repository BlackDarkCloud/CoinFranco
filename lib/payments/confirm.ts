import 'server-only';
import { createServiceClient } from '@/lib/supabase/server';
import { paystack } from './paystack';

/**
 * Verifies a payment with the provider (never trusts the redirect or the
 * client) and records the result. Idempotent: the redirect page and the
 * webhook can both call it for the same reference.
 */
export async function verifyAndRecordPayment(reference: string) {
  const verified = await paystack.verify(reference);
  const db = createServiceClient();

  if (verified.status === 'success') {
    const { data, error } = await db.rpc('confirm_payment', {
      _reference: verified.reference,
      _amount: verified.amountPesewas,
      _currency: verified.currency,
      _provider_tx: verified.providerTransactionId,
      _channel: verified.channel,
      _paid_at: verified.paidAt,
      _raw: verified.raw as object
    });
    if (error) throw error;
    return data as string;
  }

  if (verified.status === 'failed' || verified.status === 'abandoned') {
    await db.rpc('mark_payment_failed', {
      _reference: verified.reference,
      _status: verified.status,
      _raw: verified.raw as object
    });
  }
  return verified.status;
}

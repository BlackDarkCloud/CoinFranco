import { NextResponse, type NextRequest } from 'next/server';
import { paystack } from '@/lib/payments/paystack';
import { verifyAndRecordPayment } from '@/lib/payments/confirm';
import { createServiceClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Paystack webhook. Set the URL in Paystack Dashboard > Settings > API Keys & Webhooks:
 *   https://YOUR_DOMAIN/api/webhooks/paystack
 * 1. Verify the HMAC-SHA512 signature on the raw body.
 * 2. Store the event once (unique provider + event id) — replays are ignored.
 * 3. Re-verify the transaction with the Paystack API before touching any order.
 */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (!paystack.verifyWebhookSignature(raw, request.headers.get('x-paystack-signature'))) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 });
  }

  let event: { event?: string; data?: { id?: number | string; reference?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  const type = event.event ?? 'unknown';
  const eventId = `${type}:${event.data?.id ?? event.data?.reference ?? 'none'}`;

  const db = createServiceClient();
  const { error: insertErr } = await db
    .from('webhook_events')
    .insert({ provider: 'paystack', event_id: eventId, event_type: type, payload: event });
  if (insertErr?.code === '23505') return NextResponse.json({ ok: true, duplicate: true });
  if (insertErr) {
    console.error('[lcfg] webhook store failed', insertErr);
    return NextResponse.json({ error: 'store failed' }, { status: 500 }); // Paystack retries
  }

  let result = 'ignored';
  try {
    if (type === 'charge.success' && event.data?.reference) {
      result = await verifyAndRecordPayment(event.data.reference);
    }
    // transfer.success / transfer.failed / refund.processed are handled in the payout phase.
  } catch (e) {
    console.error('[lcfg] webhook processing failed', e);
    // Allow a provider retry to reprocess this event.
    await db.from('webhook_events').delete().eq('provider', 'paystack').eq('event_id', eventId);
    return NextResponse.json({ error: 'processing failed' }, { status: 500 });
  }

  await db
    .from('webhook_events')
    .update({ processed_at: new Date().toISOString(), result })
    .eq('provider', 'paystack')
    .eq('event_id', eventId);
  return NextResponse.json({ ok: true, result });
}

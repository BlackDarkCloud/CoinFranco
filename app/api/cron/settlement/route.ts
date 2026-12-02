import { NextResponse, type NextRequest } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Hourly job (see vercel.json):
 *  - auto-confirms delivered orders whose confirmation period has expired;
 *  - moves seller proceeds from "pending" to "eligible" once the dispute hold ends.
 * Both database functions are idempotent and safe to re-run.
 * Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const db = createServiceClient();
  const confirmed = await db.rpc('auto_confirm_due_orders');
  const released = await db.rpc('release_eligible_proceeds');
  if (confirmed.error || released.error) {
    console.error('[lcfg] settlement cron failed', confirmed.error ?? released.error);
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
  return NextResponse.json({ autoConfirmed: confirmed.data, released: released.data });
}

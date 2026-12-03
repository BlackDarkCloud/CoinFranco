/** Error codes raised by DB functions / auth that have a translation in messages/*.json "errors". */
const KNOWN = new Set([
  'invalid_form', 'not_authenticated', 'not_allowed', 'invalid_credentials', 'email_not_confirmed',
  'user_already_exists', 'weak_password', 'invalid_quantity', 'invalid_fulfilment', 'product_unavailable',
  'cannot_buy_own_product', 'insufficient_stock', 'city_not_available', 'delivery_not_available',
  'pickup_not_available', 'delivery_address_required', 'invalid_transition', 'invalid_otp',
  'dispute_window_closed', 'seller_not_approved', 'product_locked', 'category_domain_mismatch', 'application_incomplete',
  'application_locked', 'email_not_verified', 'phone_not_verified', 'payout_missing', 'note_required', 'cannot_review_own',
  'application_not_pending', 'invalid_state', 'sms_unavailable', 'invalid_phone', 'invalid_code', 'not_a_seller', 'cannot_backdate_rules', 'payment_init_failed', 'slug_taken', 'upload_failed'
]);

export type ActionState = { error?: string; ok?: string } | undefined;

/** Turns a Supabase/Postgres/auth error into a translation key under "errors". */
export function toErrorCode(err: unknown): string {
  const e = err as { message?: string; code?: string } | null;
  const msg = (e?.message ?? '').trim();
  if (KNOWN.has(msg)) return msg;
  if (e?.code && KNOWN.has(e.code)) return e.code;
  if (e?.code === '23505') return 'slug_taken';
  if (/invalid login credentials/i.test(msg)) return 'invalid_credentials';
  if (/email not confirmed/i.test(msg)) return 'email_not_confirmed';
  if (/already registered/i.test(msg)) return 'user_already_exists';
  if (/password/i.test(msg) && /weak|short|least/i.test(msg)) return 'weak_password';
  console.error('[lcfg] unmapped error', err);
  return 'generic';
}

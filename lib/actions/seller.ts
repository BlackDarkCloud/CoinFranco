'use server';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { toErrorCode, type ActionState } from '@/lib/errors';
import { notifyAdmins } from '@/lib/notify';

/** "024 123 4567" or "+233241234567" -> "+233241234567" (Ghana default). */
function toE164(raw: string): string | null {
  const d = raw.replace(/[\s\-()]/g, '');
  if (/^\+[1-9][0-9]{8,14}$/.test(d)) return d;
  if (/^0[0-9]{9}$/.test(d)) return `+233${d.slice(1)}`;
  if (/^233[0-9]{9}$/.test(d)) return `+${d}`;
  return null;
}

// ---- Phone verification (Supabase Auth phone OTP; needs an SMS provider in Supabase) ----
export async function sendPhoneCode(_: ActionState, fd: FormData): Promise<ActionState> {
  const phone = toE164(String(fd.get('phone') ?? ''));
  if (!phone) return { error: 'invalid_phone' };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ phone });
  if (error) {
    console.error('[lcfg] phone otp', error.message);
    return { error: /provider|sms|twilio/i.test(error.message) ? 'sms_unavailable' : 'generic' };
  }
  return { ok: 'seller.codeSent' };
}

export async function verifyPhoneCode(_: ActionState, fd: FormData): Promise<ActionState> {
  const phone = toE164(String(fd.get('phone') ?? ''));
  const token = String(fd.get('token') ?? '').trim();
  if (!phone || !/^[0-9]{4,8}$/.test(token)) return { error: 'invalid_code' };
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ phone, token, type: 'phone_change' });
  if (error) return { error: 'invalid_code' };
  revalidatePath('/[locale]/vendeur/candidature', 'page');
  return { ok: 'seller.phoneVerified' };
}

// ---- Application ----
const path = (uid: string) =>
  z.string().max(300).refine((p) => p.startsWith(`${uid}/`) && !p.includes('..'));

const appSchema = (uid: string) =>
  z.object({
    seller_kind: z.enum(['products', 'services', 'both']).optional(),
    full_legal_name: z.string().trim().max(120).optional(),
    profession: z.string().trim().max(120).optional(),
    business_name: z.string().trim().max(120).optional(),
    phone: z.string().trim().optional(),
    whatsapp: z.string().trim().optional(),
    country_of_origin: z.string().trim().max(60).optional(),
    region_of_origin: z.string().trim().max(80).optional(),
    city_id: z.coerce.number().int().positive().optional(),
    address: z.string().trim().max(300).optional(),
    id_type: z.enum(['ghana_card', 'passport', 'voters_id', 'drivers_license', 'residence_permit']).optional(),
    id_number: z.string().trim().max(40).optional(),
    id_front_path: path(uid).optional(),
    id_back_path: path(uid).optional(),
    selfie_path: path(uid).optional(),
    about: z.string().trim().max(1500).optional()
  });

const blankToUndefined = (v: FormDataEntryValue | null) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s === '' ? undefined : s;
};

export async function saveApplication(_: ActionState, fd: FormData): Promise<ActionState> {
  const locale = await getLocale();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'not_authenticated' };

  const keys = ['seller_kind', 'full_legal_name', 'profession', 'business_name', 'phone', 'whatsapp', 'country_of_origin',
    'region_of_origin', 'city_id', 'address', 'id_type', 'id_number', 'id_front_path', 'id_back_path', 'selfie_path', 'about'] as const;
  const raw: Record<string, string | undefined> = {};
  for (const k of keys) raw[k] = blankToUndefined(fd.get(k));
  const parsed = appSchema(user.id).safeParse(raw);
  if (!parsed.success) return { error: 'invalid_form' };
  const d = parsed.data;

  const phone = d.phone ? toE164(d.phone) : undefined;
  if (d.phone && !phone) return { error: 'invalid_phone' };
  const whatsapp = d.whatsapp ? toE164(d.whatsapp) : undefined;
  if (d.whatsapp && !whatsapp) return { error: 'invalid_phone' };

  const values = { ...d, phone: phone ?? null, whatsapp: whatsapp ?? null };
  const { data: existing } = await supabase.from('seller_applications').select('id, status').eq('user_id', user.id).maybeSingle();
  if (existing) {
    const { error } = await supabase.from('seller_applications').update(values).eq('id', existing.id);
    if (error) return { error: toErrorCode(error) };
  } else {
    const { error } = await supabase.from('seller_applications').insert({ user_id: user.id, ...values });
    if (error) return { error: toErrorCode(error) };
  }

  if (fd.get('intent') === 'submit') {
    const { error } = await supabase.rpc('submit_seller_application');
    if (error) return { error: toErrorCode(error) };
    await notifyAdmins(
      'LCFG — nouvelle candidature vendeur',
      `${d.full_legal_name ?? user.email} a soumis une candidature vendeur. Examinez-la : ${process.env.NEXT_PUBLIC_SITE_URL ?? ''}/${locale}/admin/candidatures`
    );
    revalidatePath('/[locale]/vendeur', 'layout');
    redirect(`/${locale}/vendeur/candidature`);
  }
  revalidatePath('/[locale]/vendeur/candidature', 'page');
  return { ok: 'seller.draftSaved' };
}

// ---- Account set-up after approval: payout details ----
const payoutSchema = z.object({
  display_name: z.string().trim().min(2).max(80),
  method: z.enum(['momo', 'bank']),
  provider: z.string().trim().min(2).max(60),
  account_name: z.string().trim().min(2).max(120),
  account_number: z.string().trim().regex(/^[0-9 ]{8,24}$/)
});

export async function saveSellerSetup(_: ActionState, fd: FormData): Promise<ActionState> {
  const locale = await getLocale();
  const parsed = payoutSchema.safeParse({
    display_name: fd.get('display_name'),
    method: fd.get('method'),
    provider: fd.get('provider'),
    account_name: fd.get('account_name'),
    account_number: fd.get('account_number')
  });
  if (!parsed.success) return { error: 'invalid_form' };
  const { display_name, ...payout } = parsed.data;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'not_authenticated' };

  const { data: existing } = await supabase.from('seller_payout_accounts').select('user_id').eq('user_id', user.id).maybeSingle();
  const { error } = existing
    ? await supabase.from('seller_payout_accounts').update(payout).eq('user_id', user.id)
    : await supabase.from('seller_payout_accounts').insert({ user_id: user.id, ...payout });
  if (error) return { error: toErrorCode(error) };

  const { error: rpcErr } = await supabase.rpc('complete_seller_setup', { _display_name: display_name });
  if (rpcErr) return { error: toErrorCode(rpcErr) };
  revalidatePath('/[locale]/vendeur', 'layout');
  redirect(`/${locale}/vendeur`);
}

export async function markNotificationsRead() {
  const supabase = await createClient();
  await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
  revalidatePath('/[locale]', 'layout');
}

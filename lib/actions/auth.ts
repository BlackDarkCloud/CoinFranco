'use server';
import { z } from 'zod';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { toErrorCode, type ActionState } from '@/lib/errors';

const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

/** Only allow same-site relative redirects. */
function safeNext(next: FormDataEntryValue | null, fallback: string) {
  const v = typeof next === 'string' ? next : '';
  return v.startsWith('/') && !v.startsWith('//') ? v : fallback;
}

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(72)
});

export async function signIn(_: ActionState, fd: FormData): Promise<ActionState> {
  const locale = await getLocale();
  const parsed = credentials.safeParse({ email: fd.get('email'), password: fd.get('password') });
  if (!parsed.success) return { error: 'invalid_credentials' };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: toErrorCode(error) };
  redirect(safeNext(fd.get('next'), `/${locale}/compte`));
}

export async function signUp(_: ActionState, fd: FormData): Promise<ActionState> {
  const locale = await getLocale();
  const parsed = credentials
    .extend({ fullName: z.string().trim().min(2).max(120) })
    .safeParse({ email: fd.get('email'), password: fd.get('password'), fullName: fd.get('fullName') });
  if (!parsed.success) return { error: 'invalid_form' };

  const role = fd.get('role') === 'seller' ? 'seller' : 'buyer';
  // Sellers continue with their application after confirming their e-mail; buyers go shopping.
  const dest = role === 'seller' ? `/${locale}/vendeur/candidature` : `/${locale}/marche`;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName, locale, intent: role },
      emailRedirectTo: `${site()}/auth/callback?next=${encodeURIComponent(dest)}`
    }
  });
  if (error) return { error: toErrorCode(error) };
  if (!data.session) return { ok: role === 'seller' ? 'auth.checkEmailSeller' : 'auth.checkEmail' };
  redirect(dest);
}

export async function requestPasswordReset(_: ActionState, fd: FormData): Promise<ActionState> {
  const locale = await getLocale();
  const email = z.string().trim().toLowerCase().email().safeParse(fd.get('email'));
  if (!email.success) return { error: 'invalid_form' };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${site()}/auth/callback?next=/${locale}/nouveau-mot-de-passe`
  });
  // Same answer whether or not the account exists (no account enumeration).
  return { ok: 'auth.linkSent' };
}

export async function updatePassword(_: ActionState, fd: FormData): Promise<ActionState> {
  const password = z.string().min(8).max(72).safeParse(fd.get('password'));
  if (!password.success) return { error: 'weak_password' };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error) return { error: toErrorCode(error) };
  return { ok: 'auth.passwordUpdated' };
}

export async function signOut() {
  const locale = await getLocale();
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(`/${locale}`);
}

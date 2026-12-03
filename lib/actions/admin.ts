'use server';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { parseGHSToPesewas } from '@/lib/money';
import { toErrorCode, type ActionState } from '@/lib/errors';

const optionalMoney = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === '') return null;
    const p = parseGHSToPesewas(v);
    if (p === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom });
      return z.NEVER;
    }
    return p;
  });

const schema = z.object({
  category_id: z.string().uuid(),
  rate: z
    .string()
    .trim()
    .transform((v) => Number(v.replace(',', '.')))
    .refine((n) => Number.isFinite(n) && n >= 0 && n <= 100),
  min: optionalMoney,
  max: optionalMoney,
  from: z.string().trim()
});

/** The finance_admin role check also happens inside admin_set_commission_rule (database). */
export async function setCommissionRule(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = schema.safeParse({
    category_id: fd.get('category_id'),
    rate: String(fd.get('rate') ?? ''),
    min: String(fd.get('min') ?? ''),
    max: String(fd.get('max') ?? ''),
    from: String(fd.get('from') ?? '')
  });
  if (!parsed.success) return { error: 'invalid_form' };
  const d = parsed.data;
  const from = d.from ? new Date(`${d.from}T00:00:00Z`) : new Date();
  const effective = from.getTime() < Date.now() ? new Date() : from;

  const supabase = await createClient();
  const { error } = await supabase.rpc('admin_set_commission_rule', {
    _category: d.category_id,
    _rate_bps: Math.round(d.rate * 100),
    _min: d.min,
    _max: d.max,
    _from: effective.toISOString()
  });
  if (error) return { error: toErrorCode(error) };
  revalidatePath('/[locale]/admin/commissions', 'page');
  return { ok: 'admin.rateSaved' };
}

// ---------------------------------------------------------------------
// Seller applications and product moderation. Role checks live in the database functions.
// ---------------------------------------------------------------------
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { createServiceClient } from '@/lib/supabase/server';
import { sendEmail } from '@/lib/notify';

const reviewSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(['approve', 'reject', 'changes']),
  note: z.string().trim().max(1000)
});

export async function reviewApplication(fd: FormData) {
  const locale = await getLocale();
  const parsed = reviewSchema.safeParse({ id: fd.get('id'), decision: fd.get('decision'), note: String(fd.get('note') ?? '') });
  if (!parsed.success) redirect(`/${locale}/admin/candidatures?e=invalid_form`);
  const { id, decision, note } = parsed.data;
  const supabase = await createClient();
  const { data: app } = await supabase.from('seller_applications').select('user_id').eq('id', id).maybeSingle();
  const { error } = await supabase.rpc('review_seller_application', { _id: id, _decision: decision, _note: note || null });
  if (error) redirect(`/${locale}/admin/candidatures/${id}?e=${toErrorCode(error)}`);

  // Tell the seller by e-mail too (in-app notification was created by the database function).
  try {
    if (app?.user_id) {
      const { data } = await createServiceClient().auth.admin.getUserById(app.user_id);
      const site = process.env.NEXT_PUBLIC_SITE_URL ?? '';
      const messages = {
        approve: ['LCFG — votre compte vendeur est approuvé', `Bonne nouvelle ! Votre candidature est approuvée. Configurez votre compte et vos paiements : ${site}/fr/vendeur/configuration\n\nGood news! Your seller application is approved. Set up your account and payments: ${site}/en/vendeur/configuration`],
        reject: ['LCFG — candidature vendeur refusée', `Votre candidature n'a pas été retenue.\nMotif : ${note}\n\nYour seller application was not approved.\nReason: ${note}`],
        changes: ['LCFG — informations complémentaires requises', `Merci de compléter votre candidature : ${note}\n${site}/fr/vendeur/candidature\n\nPlease update your application: ${note}\n${site}/en/vendeur/candidature`]
      }[decision];
      await sendEmail(data.user?.email, messages[0], messages[1]);
    }
  } catch (e) {
    console.error('[lcfg] review email failed', e);
  }
  revalidatePath('/[locale]/admin', 'layout');
  redirect(`/${locale}/admin/candidatures`);
}

const moderateSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(['approve', 'reject', 'revoke', 'delete']),
  note: z.string().trim().max(500)
});

export async function moderateProductAction(fd: FormData) {
  const locale = await getLocale();
  const parsed = moderateSchema.safeParse({ id: fd.get('id'), decision: fd.get('decision'), note: String(fd.get('note') ?? '') });
  if (!parsed.success) redirect(`/${locale}/admin/produits?e=invalid_form`);
  const { id, decision, note } = parsed.data;
  const supabase = await createClient();

  if (decision === 'delete') {
    const { data: images } = await supabase.from('product_images').select('path').eq('product_id', id);
    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) {
      // Listings with order history cannot be erased: revoke instead so it disappears from the site.
      const { error: e2 } = await supabase.rpc('moderate_product', { _id: id, _decision: 'revoke', _note: note || 'Removed by admin' });
      if (e2) redirect(`/${locale}/admin/produits?e=${toErrorCode(e2)}`);
    } else if (images?.length) {
      await supabase.storage.from('product-images').remove(images.map((i) => i.path));
    }
  } else {
    const { error } = await supabase.rpc('moderate_product', { _id: id, _decision: decision, _note: note || null });
    if (error) redirect(`/${locale}/admin/produits?e=${toErrorCode(error)}`);
  }
  revalidatePath('/[locale]', 'layout');
  redirect(`/${locale}/admin/produits`);
}

export async function setSellerStatus(fd: FormData) {
  const locale = await getLocale();
  const parsed = z.object({ user_id: z.string().uuid(), status: z.enum(['active', 'suspended']) })
    .safeParse({ user_id: fd.get('user_id'), status: fd.get('status') });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.rpc('admin_set_seller_status', { _user: parsed.data.user_id, _status: parsed.data.status });
  revalidatePath('/[locale]/admin', 'layout');
  redirect(`/${locale}/admin/vendeurs`);
}

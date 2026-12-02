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

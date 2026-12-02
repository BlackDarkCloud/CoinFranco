'use server';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { toErrorCode, type ActionState } from '@/lib/errors';

const optionalText = (max: number) =>
  z.string().trim().max(max).transform((v) => (v === '' ? null : v)).nullable();

const profileSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  bio: optionalText(1000),
  profession: optionalText(120),
  country_of_origin: optionalText(60),
  city_id: z.coerce.number().int().positive().nullable().catch(null),
  languages: z
    .string()
    .max(200)
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10)),
  phone: z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .refine((v) => v === null || /^\+?[0-9 ]{9,16}$/.test(v))
});

export async function updateProfile(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'not_authenticated' };

  const parsed = profileSchema.safeParse({
    full_name: fd.get('full_name'),
    bio: fd.get('bio') ?? '',
    profession: fd.get('profession') ?? '',
    country_of_origin: fd.get('country_of_origin') ?? '',
    city_id: fd.get('city_id') || null,
    languages: fd.get('languages') ?? '',
    phone: fd.get('phone') ?? ''
  });
  if (!parsed.success) return { error: 'invalid_form' };
  const { phone, ...profile } = parsed.data;

  const { error } = await supabase.from('profiles').update(profile).eq('id', user.id);
  if (error) return { error: toErrorCode(error) };
  const { error: e2 } = await supabase.from('profile_contacts').update({ phone }).eq('user_id', user.id);
  if (e2) return { error: toErrorCode(e2) };

  revalidatePath('/[locale]/compte', 'page');
  return { ok: 'common.saved' };
}

function slugify(name: string) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

const businessSchema = z.object({
  name: z.string().trim().min(2).max(120),
  kind: z.enum(['business', 'food_vendor', 'organization']),
  description: optionalText(4000),
  city_id: z.coerce.number().int().positive().nullable().catch(null),
  phone: optionalText(20),
  whatsapp: optionalText(20)
});

export async function createBusiness(_: ActionState, fd: FormData): Promise<ActionState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'not_authenticated' };

  const parsed = businessSchema.safeParse({
    name: fd.get('name'),
    kind: fd.get('kind'),
    description: fd.get('description') ?? '',
    city_id: fd.get('city_id') || null,
    phone: fd.get('phone') ?? '',
    whatsapp: fd.get('whatsapp') ?? ''
  });
  if (!parsed.success) return { error: 'invalid_form' };

  let slug = slugify(parsed.data.name);
  if (slug.length < 3) slug = `${slug}-lcfg`;
  const { error } = await supabase.from('businesses').insert({ ...parsed.data, slug, owner_id: user.id });
  if (error?.code === '23505') {
    const retry = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    const { error: e2 } = await supabase.from('businesses').insert({ ...parsed.data, slug: retry, owner_id: user.id });
    if (e2) return { error: toErrorCode(e2) };
  } else if (error) {
    return { error: toErrorCode(error) };
  }

  revalidatePath('/[locale]/compte', 'page');
  return { ok: 'account.businessCreated' };
}

'use server';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { parseGHSToPesewas } from '@/lib/money';
import { toErrorCode } from '@/lib/errors';

export type SaveProductResult = { error?: string; ok?: string; id?: string };

const MAX_IMAGES = 8;

const schema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(5000),
  category_id: z.string().uuid(),
  business_id: z.string().uuid().nullable(),
  kind: z.enum(['product', 'service']),
  price_type: z.enum(['fixed', 'from', 'quote']),
  price: z.string().transform((v, ctx) => {
    if (v.trim() === '') return null;
    const p = parseGHSToPesewas(v);
    if (p === null || p < 100) {
      ctx.addIssue({ code: z.ZodIssueCode.custom });
      return z.NEVER;
    }
    return p;
  }),
  condition: z.enum(['new', 'used']),
  quantity: z.coerce.number().int().min(0).max(100000),
  specs: z.string().max(3000),
  delivery_available: z.boolean(),
  pickup_available: z.boolean(),
  city_ids: z.array(z.coerce.number().int().positive()).min(1).max(30),
  new_images: z.array(z.string().max(300)).max(MAX_IMAGES),
  remove_images: z.array(z.string().uuid()).max(MAX_IMAGES)
});

function parseSpecs(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const k = line.slice(0, i).trim().slice(0, 60);
    const v = line.slice(i + 1).trim().slice(0, 200);
    if (k && v && Object.keys(out).length < 30) out[k] = v;
  }
  return out;
}

const json = (v: FormDataEntryValue | null) => {
  try {
    return JSON.parse(String(v ?? '[]'));
  } catch {
    return [];
  }
};

export async function saveProduct(fd: FormData): Promise<SaveProductResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'not_authenticated' };

  const parsed = schema.safeParse({
    id: fd.get('id') || undefined,
    title: fd.get('title'),
    description: fd.get('description') ?? '',
    category_id: fd.get('category_id'),
    business_id: fd.get('business_id') || null,
    kind: fd.get('kind') ?? 'product',
    price_type: fd.get('price_type') ?? 'fixed',
    price: String(fd.get('price') ?? ''),
    condition: fd.get('condition') ?? 'new',
    quantity: fd.get('quantity') ?? 1,
    specs: fd.get('specs') ?? '',
    delivery_available: fd.get('delivery_available') === 'on',
    pickup_available: fd.get('pickup_available') === 'on',
    city_ids: fd.getAll('city_ids'),
    new_images: json(fd.get('new_images')),
    remove_images: json(fd.get('remove_images'))
  });
  if (!parsed.success) return { error: 'invalid_form' };
  const d = parsed.data;
  const isService = d.kind === 'service';
  if (!isService && !d.delivery_available && !d.pickup_available) return { error: 'invalid_form' };
  if (!isService && d.price === null) return { error: 'invalid_form' };
  if (d.price_type !== 'quote' && d.price === null) return { error: 'invalid_form' };
  // Uploaded files must sit in the user's own storage folder.
  if (d.new_images.some((p) => !p.startsWith(`${user.id}/`) || p.includes('..'))) return { error: 'not_allowed' };

  const fields = {
    title: d.title,
    description: d.description,
    category_id: d.category_id,
    kind: d.kind,
    price_type: isService ? d.price_type : 'fixed',
    price_pesewas: d.price_type === 'quote' && isService ? null : d.price,
    condition: d.condition,
    quantity: d.quantity,
    specs: parseSpecs(d.specs),
    delivery_available: d.delivery_available,
    pickup_available: d.pickup_available
  };

  let productId = d.id;
  if (productId) {
    const { error } = await supabase.from('products').update(fields).eq('id', productId).eq('seller_id', user.id);
    if (error) return { error: toErrorCode(error) };
  } else {
    const { data, error } = await supabase
      .from('products')
      .insert({ ...fields, seller_id: user.id, business_id: d.business_id, status: 'active' })
      .select('id')
      .single();
    if (error) return { error: toErrorCode(error) };
    productId = data.id as string;
  }

  // Cities: replace the set (RLS ensures the product is ours).
  await supabase.from('product_cities').delete().eq('product_id', productId);
  const { error: cityErr } = await supabase
    .from('product_cities')
    .insert([...new Set(d.city_ids)].map((city_id) => ({ product_id: productId, city_id })));
  if (cityErr) return { error: toErrorCode(cityErr) };

  // Images
  if (d.remove_images.length) {
    const { data: removed } = await supabase
      .from('product_images')
      .delete()
      .in('id', d.remove_images)
      .eq('product_id', productId)
      .select('path');
    if (removed?.length) await supabase.storage.from('product-images').remove(removed.map((r) => r.path));
  }
  if (d.new_images.length) {
    const { count } = await supabase
      .from('product_images')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', productId);
    const start = count ?? 0;
    const allowed = d.new_images.slice(0, Math.max(0, MAX_IMAGES - start));
    if (allowed.length) {
      const { error: imgErr } = await supabase
        .from('product_images')
        .insert(allowed.map((path, i) => ({ product_id: productId, path, sort_order: start + i })));
      if (imgErr) return { error: toErrorCode(imgErr) };
    }
  }

  const { data: saved } = await supabase.from('products').select('status').eq('id', productId).maybeSingle();
  revalidatePath('/[locale]/marche', 'layout');
  revalidatePath('/[locale]/vendeur', 'page');
  revalidatePath('/[locale]/admin', 'layout');
  return { ok: saved?.status === 'pending_review' ? 'publish.submittedForReview' : 'publish.published', id: productId };
}

const statusSchema = z.object({ id: z.string().uuid(), status: z.enum(['active', 'paused', 'sold']) });

export async function setProductStatus(fd: FormData) {
  const parsed = statusSchema.safeParse({ id: fd.get('id'), status: fd.get('status') });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.from('products').update({ status: parsed.data.status }).eq('id', parsed.data.id);
  revalidatePath('/[locale]/vendeur', 'page');
  revalidatePath('/[locale]/marche', 'layout');
}

export async function deleteProduct(fd: FormData) {
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return;
  const supabase = await createClient();
  const { data: images } = await supabase.from('product_images').select('path').eq('product_id', id.data);
  const { error } = await supabase.from('products').delete().eq('id', id.data);
  if (error) {
    // Products with orders can't be deleted (order history must stay): pause instead.
    await supabase.from('products').update({ status: 'paused' }).eq('id', id.data);
  } else if (images?.length) {
    await supabase.storage.from('product-images').remove(images.map((i) => i.path));
  }
  revalidatePath('/[locale]/vendeur', 'page');
  revalidatePath('/[locale]/marche', 'layout');
}

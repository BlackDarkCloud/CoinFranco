'use server';
import { z } from 'zod';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { paystack } from '@/lib/payments/paystack';
import { toErrorCode, type ActionState } from '@/lib/errors';

const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

const checkoutSchema = z.object({
  product_id: z.string().uuid(),
  quantity: z.coerce.number().int().min(1).max(100),
  city_id: z.coerce.number().int().positive(),
  fulfilment: z.enum(['delivery', 'pickup']),
  delivery_address: z.string().trim().max(500).optional(),
  phone: z.string().trim().max(20).optional(),
  notes: z.string().trim().max(500).optional()
});

/** Creates the order server-side (DB prices only) and sends the buyer to the provider's checkout. */
export async function startCheckout(_: ActionState, fd: FormData): Promise<ActionState> {
  const locale = await getLocale();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return { error: 'not_authenticated' };

  const parsed = checkoutSchema.safeParse({
    product_id: fd.get('product_id'),
    quantity: fd.get('quantity'),
    city_id: fd.get('city_id'),
    fulfilment: fd.get('fulfilment'),
    delivery_address: fd.get('delivery_address') ?? undefined,
    phone: fd.get('phone') ?? undefined,
    notes: fd.get('notes') ?? undefined
  });
  if (!parsed.success) return { error: 'invalid_form' };
  const d = parsed.data;

  const { data, error } = await supabase
    .rpc('create_product_order', {
      _product: d.product_id,
      _quantity: d.quantity,
      _city: d.city_id,
      _fulfilment: d.fulfilment,
      _delivery_address: d.delivery_address || null,
      _phone: d.phone || null,
      _notes: d.notes || null
    })
    .single<{ order_id: string; order_number: string; reference: string; amount_pesewas: number }>();
  if (error || !data) return { error: toErrorCode(error) };

  let url: string;
  try {
    const init = await paystack.initialize({
      email: user.email,
      amountPesewas: Number(data.amount_pesewas),
      reference: data.reference,
      callbackUrl: `${site()}/${locale}/commandes/${data.order_id}`,
      metadata: { order_id: data.order_id, order_number: data.order_number }
    });
    url = init.authorizationUrl;
  } catch (e) {
    console.error('[lcfg] paystack initialize failed', e);
    redirect(`/${locale}/commandes/${data.order_id}?payment=init_failed`);
  }
  redirect(url);
}

export async function retryPayment(fd: FormData) {
  const locale = await getLocale();
  const orderId = z.string().uuid().parse(fd.get('order_id'));
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) redirect(`/${locale}/connexion`);

  const { data, error } = await supabase
    .rpc('new_payment_attempt', { _order: orderId })
    .single<{ reference: string; amount_pesewas: number }>();
  if (error || !data) redirect(`/${locale}/commandes/${orderId}`);

  let url: string;
  try {
    const init = await paystack.initialize({
      email: user.email,
      amountPesewas: Number(data.amount_pesewas),
      reference: data.reference,
      callbackUrl: `${site()}/${locale}/commandes/${orderId}`,
      metadata: { order_id: orderId }
    });
    url = init.authorizationUrl;
  } catch {
    redirect(`/${locale}/commandes/${orderId}?payment=init_failed`);
  }
  redirect(url);
}

const SELLER_TARGETS = ['ACCEPTED', 'REJECTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;

export async function sellerUpdateOrder(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = z
    .object({
      order_id: z.string().uuid(),
      to: z.enum(SELLER_TARGETS),
      otp: z.string().trim().regex(/^\d{6}$/).optional().or(z.literal('')).transform((v) => v || null)
    })
    .safeParse({ order_id: fd.get('order_id'), to: fd.get('to'), otp: fd.get('otp') ?? '' });
  if (!parsed.success) return { error: 'invalid_form' };

  const supabase = await createClient();
  const { error } = await supabase.rpc('seller_update_order', {
    _order: parsed.data.order_id,
    _to: parsed.data.to,
    _note: null,
    _otp: parsed.data.otp
  });
  if (error) return { error: toErrorCode(error) };
  revalidatePath('/[locale]/vendeur/commandes', 'page');
  return { ok: 'common.saved' };
}

export async function buyerConfirmReceipt(_: ActionState, fd: FormData): Promise<ActionState> {
  const orderId = z.string().uuid().safeParse(fd.get('order_id'));
  if (!orderId.success) return { error: 'invalid_form' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('buyer_confirm_receipt', { _order: orderId.data });
  if (error) return { error: toErrorCode(error) };
  revalidatePath('/[locale]/commandes/[id]', 'page');
  return { ok: 'common.saved' };
}

export async function openDispute(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = z
    .object({
      order_id: z.string().uuid(),
      reason: z.enum(['not_received', 'wrong_item', 'damaged', 'missing_items', 'food_problem', 'other']),
      description: z.string().trim().min(10).max(2000)
    })
    .safeParse({ order_id: fd.get('order_id'), reason: fd.get('reason'), description: fd.get('description') });
  if (!parsed.success) return { error: 'invalid_form' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('open_dispute', {
    _order: parsed.data.order_id,
    _reason: parsed.data.reason,
    _description: parsed.data.description
  });
  if (error) return { error: toErrorCode(error) };
  revalidatePath('/[locale]/commandes/[id]', 'page');
  return { ok: 'orders.disputeOpened' };
}

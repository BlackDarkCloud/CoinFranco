'use server';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { toErrorCode, type ActionState } from '@/lib/errors';

const schema = z.object({
  service_id: z.string().uuid(),
  message: z.string().trim().min(5).max(1500),
  phone: z.string().trim().regex(/^\+?[0-9 ]{9,16}$/)
});

export async function requestService(_: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = schema.safeParse({ service_id: fd.get('service_id'), message: fd.get('message'), phone: fd.get('phone') });
  if (!parsed.success) return { error: 'invalid_form' };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'not_authenticated' };
  const { error } = await supabase.from('service_requests').insert({ ...parsed.data, buyer_id: user.id });
  if (error) return { error: toErrorCode(error) };
  return { ok: 'services.requestSent' };
}

export async function setRequestStatus(fd: FormData) {
  const parsed = z.object({ id: z.string().uuid(), status: z.enum(['seen', 'closed']) }).safeParse({ id: fd.get('id'), status: fd.get('status') });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.from('service_requests').update({ status: parsed.data.status }).eq('id', parsed.data.id);
  revalidatePath('/[locale]/vendeur/demandes', 'page');
}

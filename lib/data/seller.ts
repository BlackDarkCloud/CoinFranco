import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { createClient, getUser } from '@/lib/supabase/server';

export type Application = {
  id: string;
  status: 'draft' | 'submitted' | 'changes_requested' | 'approved' | 'rejected';
  seller_kind: 'products' | 'services' | 'both' | null;
  full_legal_name: string | null;
  profession: string | null;
  business_name: string | null;
  phone: string | null;
  whatsapp: string | null;
  country_of_origin: string | null;
  region_of_origin: string | null;
  city_id: number | null;
  address: string | null;
  id_type: string | null;
  id_number: string | null;
  id_front_path: string | null;
  id_back_path: string | null;
  selfie_path: string | null;
  about: string | null;
  review_note: string | null;
};

export type SellerSnapshot = {
  /** none = never applied; draft/submitted/changes/rejected = application stage;
   *  setup = approved, still has to configure payments; active = can post; suspended = blocked */
  stage: 'none' | 'draft' | 'submitted' | 'changes_requested' | 'rejected' | 'setup' | 'active' | 'suspended';
  application: Application | null;
  displayName: string | null;
  payoutStatus: 'unverified' | 'verified' | 'rejected' | null;
  sales: number;
};

const APP_COLS =
  'id, status, seller_kind, full_legal_name, profession, business_name, phone, whatsapp, country_of_origin, region_of_origin, city_id, address, id_type, id_number, id_front_path, id_back_path, selfie_path, about, review_note';

export const getSellerSnapshot = cache(async (): Promise<SellerSnapshot | null> => {
  const user = await getUser();
  if (!user) return null;
  const supabase = await createClient();
  const [{ data: app }, { data: acc }, { data: payout }, { data: sales }] = await Promise.all([
    supabase.from('seller_applications').select(APP_COLS).eq('user_id', user.id).maybeSingle(),
    supabase.from('seller_accounts').select('status, display_name, setup_completed_at').eq('user_id', user.id).maybeSingle(),
    supabase.from('seller_payout_accounts').select('status').eq('user_id', user.id).maybeSingle(),
    supabase.rpc('seller_successful_sales', { _user: user.id })
  ]);
  const application = (app as Application | null) ?? null;
  let stage: SellerSnapshot['stage'] = 'none';
  if (acc) stage = acc.status === 'suspended' ? 'suspended' : acc.setup_completed_at ? 'active' : 'setup';
  else if (application) stage = application.status === 'approved' ? 'setup' : (application.status as SellerSnapshot['stage']);
  return {
    stage,
    application,
    displayName: acc?.display_name ?? null,
    payoutStatus: (payout?.status as SellerSnapshot['payoutStatus']) ?? null,
    sales: Number(sales ?? 0)
  };
});

/** Page guard: only fully set-up sellers pass; everyone else is sent to the right step. */
export async function requireActiveSeller() {
  const snap = await getSellerSnapshot();
  const locale = await getLocale();
  if (!snap) redirect(`/${locale}/connexion`);
  if (snap.stage === 'active') return snap;
  if (snap.stage === 'setup') redirect(`/${locale}/vendeur/configuration`);
  if (snap.stage === 'suspended') redirect(`/${locale}/vendeur/candidature`);
  redirect(snap.stage === 'none' ? `/${locale}/vendre` : `/${locale}/vendeur/candidature`);
}

/** Counts shown to admins in the header and overview. RLS decides what each role can count. */
export const getAdminCounts = cache(async () => {
  const supabase = await createClient();
  const [{ count: applications }, { count: products }] = await Promise.all([
    supabase.from('seller_applications').select('id', { count: 'exact', head: true }).eq('status', 'submitted'),
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('status', 'pending_review')
  ]);
  return { applications: applications ?? 0, products: products ?? 0 };
});

export const getUnreadNotifications = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase
    .from('notifications')
    .select('id, kind, data, created_at')
    .is('read_at', null)
    .order('created_at', { ascending: false })
    .limit(10);
  return (data ?? []) as { id: string; kind: string; data: Record<string, string>; created_at: string }[];
});

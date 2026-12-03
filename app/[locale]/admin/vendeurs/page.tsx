import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { getMyRoles, hasRole } from '@/lib/data/catalog';
import { Alert, EmptyState } from '@/components/ui';
import { SubmitButton } from '@/components/submit-button';
import { setSellerStatus } from '@/lib/actions/admin';

export default async function SellersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('admin');
  const format = await getFormatter();
  const roles = await getMyRoles();
  if (!hasRole(roles, 'business_verifier')) return <Alert>{t('forbidden')}</Alert>;
  const supabase = await createClient();
  const { data } = await supabase
    .from('seller_accounts')
    .select('user_id, status, display_name, approved_at, profiles(full_name)')
    .order('approved_at', { ascending: false })
    .limit(200);
  type Row = { user_id: string; status: string; display_name: string | null; approved_at: string; profiles: { full_name: string } | null };
  const rows = (data ?? []) as unknown as Row[];
  return rows.length === 0 ? <EmptyState title={t('noSellers')} /> : (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.user_id} className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <p className="font-semibold">{r.display_name ?? r.profiles?.full_name}</p>
            <p className="text-xs text-ink-400">{format.dateTime(new Date(r.approved_at), { dateStyle: 'medium' })}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className={`badge ${r.status === 'active' ? 'bg-leaf-50 text-leaf-700' : 'bg-ruby-50 text-ruby-700'}`}>{t(`sellerStatus.${r.status as 'active'}`)}</span>
            <form action={setSellerStatus}>
              <input type="hidden" name="user_id" value={r.user_id} />
              {r.status === 'active'
                ? <SubmitButton className="btn-danger btn-sm" name="status" value="suspended" confirmText={t('confirmSuspend')}>{t('suspend')}</SubmitButton>
                : <SubmitButton className="btn-secondary btn-sm" name="status" value="active">{t('reinstate')}</SubmitButton>}
            </form>
          </div>
        </li>
      ))}
    </ul>
  );
}

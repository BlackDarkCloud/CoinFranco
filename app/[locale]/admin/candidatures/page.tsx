import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import { getMyRoles, hasRole } from '@/lib/data/catalog';
import { Alert, EmptyState } from '@/components/ui';

export default async function ApplicationsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ s?: string; e?: string }> }) {
  const { locale } = await params;
  const { s, e } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations('admin');
  const ts = await getTranslations('seller');
  const format = await getFormatter();
  const roles = await getMyRoles();
  if (!hasRole(roles, 'business_verifier')) return <Alert>{t('forbidden')}</Alert>;
  const status = ['submitted', 'approved', 'rejected', 'changes_requested'].includes(s ?? '') ? (s as string) : 'submitted';

  const supabase = await createClient();
  const { data } = await supabase
    .from('seller_applications')
    .select('id, status, seller_kind, full_legal_name, profession, country_of_origin, submitted_at, reviewed_at, cities(name)')
    .eq('status', status)
    .order('submitted_at', { ascending: true })
    .limit(100);
  type Row = { id: string; status: string; seller_kind: string; full_legal_name: string; profession: string; country_of_origin: string; submitted_at: string; cities: { name: string } | null };
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div>
      {e ? <div className="mb-4"><Alert>{e}</Alert></div> : null}
      <div className="mb-5 flex flex-wrap gap-2">
        {(['submitted', 'changes_requested', 'approved', 'rejected'] as const).map((k) => (
          <Link key={k} href={{ pathname: '/admin/candidatures', query: { s: k } }}
            className={`btn-sm btn ${status === k ? 'bg-ink-950 text-white' : 'bg-white text-ink-600 ring-1 ring-ink-200'}`}>{t(`appStatus.${k}`)}</Link>
        ))}
      </div>
      {rows.length === 0 ? <EmptyState title={t('noApplications')} /> : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/candidatures/${r.id}`} className="card flex flex-wrap items-center justify-between gap-3 p-5 transition hover:shadow-lg">
                <div>
                  <p className="font-semibold">{r.full_legal_name}</p>
                  <p className="text-sm text-ink-500">{r.profession} · {r.cities?.name} · {r.country_of_origin} · {ts(`kind.${r.seller_kind as 'both'}`)}</p>
                </div>
                <span className="text-xs text-ink-400">{r.submitted_at ? format.dateTime(new Date(r.submitted_at), { dateStyle: 'medium', timeStyle: 'short' }) : ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

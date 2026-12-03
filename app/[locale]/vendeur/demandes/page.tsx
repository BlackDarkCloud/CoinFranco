import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireActiveSeller } from '@/lib/data/seller';
import { SubmitButton } from '@/components/submit-button';
import { EmptyState, PageHeader } from '@/components/ui';
import { setRequestStatus } from '@/lib/actions/services';

export default async function RequestsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireActiveSeller();
  const t = await getTranslations('seller');
  const format = await getFormatter();
  const supabase = await createClient();
  const { data } = await supabase
    .from('service_requests')
    .select('id, message, phone, status, created_at, products(id, title), profiles!service_requests_buyer_id_fkey(full_name)')
    .order('created_at', { ascending: false })
    .limit(100);
  type Row = { id: string; message: string; phone: string; status: string; created_at: string; products: { id: string; title: string } | null; profiles: { full_name: string } | null };
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="container max-w-3xl py-10">
      <PageHeader title={t('requestsTitle')} subtitle={t('requestsSubtitle')} />
      {rows.length === 0 ? <EmptyState title={t('noRequests')} /> : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{r.profiles?.full_name || '—'}</p>
                <span className={`badge ${r.status === 'new' ? 'bg-gold-100 text-gold-800' : 'bg-ink-50 text-ink-500'}`}>{t(`requestStatus.${r.status as 'new'}`)}</span>
              </div>
              <p className="mt-1 text-xs text-ink-400">
                {r.products ? <Link href={`/marche/${r.products.id}`} className="hover:underline">{r.products.title}</Link> : null} · {format.dateTime(new Date(r.created_at), { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
              <p className="mt-3 whitespace-pre-line text-ink-700">{r.message}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <a href={`tel:${r.phone.replace(/\s/g, '')}`} className="btn-primary btn-sm">{t('call')} {r.phone}</a>
                <a href={`https://wa.me/${r.phone.replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" className="btn-leaf btn-sm">WhatsApp</a>
                {r.status === 'new' ? (
                  <form action={setRequestStatus}><input type="hidden" name="id" value={r.id} /><SubmitButton className="btn-secondary btn-sm" name="status" value="seen">{t('markSeen')}</SubmitButton></form>
                ) : null}
                {r.status !== 'closed' ? (
                  <form action={setRequestStatus}><input type="hidden" name="id" value={r.id} /><SubmitButton className="btn-ghost btn-sm" name="status" value="closed">{t('closeRequest')}</SubmitButton></form>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

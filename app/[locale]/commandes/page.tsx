import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import { ORDER_COLS, type OrderRow } from '@/lib/data/orders';
import { formatGHS } from '@/lib/money';
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui';

export default async function MyOrdersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('orders');
  const tn = await getTranslations('nav');
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data } = await supabase
    .from('orders')
    .select(`${ORDER_COLS}, order_items(title_snapshot, quantity, unit_price_pesewas, product_id)`)
    .eq('buyer_id', user!.id)
    .order('created_at', { ascending: false })
    .limit(100);
  const orders = (data ?? []) as unknown as OrderRow[];

  return (
    <div className="container max-w-4xl py-10">
      <PageHeader title={t('title')} />
      {orders.length === 0 ? (
        <EmptyState title={t('empty')} action={<Link href="/marche" className="btn-primary">{tn('market')}</Link>} />
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/commandes/${o.id}`} className="card flex flex-col gap-3 p-5 transition hover:shadow-lg sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{o.order_items?.[0]?.title_snapshot ?? o.order_number}</p>
                  <p className="text-xs text-ink-400">
                    {o.order_number} · {t('placedOn', { date: format.dateTime(new Date(o.created_at), { dateStyle: 'medium' }) })}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <StatusBadge status={o.status} label={t(`statuses.${o.status as 'COMPLETED'}`)} />
                  <span className="font-display text-lg font-semibold">{formatGHS(o.total_pesewas, locale)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

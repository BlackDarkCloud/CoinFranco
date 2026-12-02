import Image from 'next/image';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import { publicImageUrl } from '@/lib/data/catalog';
import { nextMonday } from '@/lib/data/orders';
import { formatGHS } from '@/lib/money';
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { SubmitButton } from '@/components/submit-button';
import { deleteProduct, setProductStatus } from '@/lib/actions/products';

type Row = {
  id: string;
  title: string;
  price_pesewas: number;
  quantity: number;
  status: string;
  view_count: number;
  product_images: { path: string; sort_order: number }[];
};

export default async function SellerPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('seller');
  const tc = await getTranslations('common');
  const tm = await getTranslations('market');
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: balance }, { data: products }, { count: openOrders }] = await Promise.all([
    supabase.from('seller_balances').select('pending_pesewas, eligible_pesewas').eq('seller_id', user!.id).maybeSingle(),
    supabase
      .from('products')
      .select('id, title, price_pesewas, quantity, status, view_count, product_images(path, sort_order)')
      .eq('seller_id', user!.id)
      .neq('status', 'removed')
      .order('created_at', { ascending: false }),
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('seller_id', user!.id)
      .in('status', ['PAYMENT_CONFIRMED', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'])
  ]);
  const rows = (products ?? []) as Row[];

  return (
    <div className="container py-10">
      <PageHeader title={t('title')} action={<Link href="/marche/publier" className="btn-gold">{(await getTranslations('publish'))('title')}</Link>} />

      <div className="mb-10 grid gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <p className="text-sm text-ink-500">{t('pending')}</p>
          <p className="mt-2 font-display text-2xl font-semibold">{formatGHS(balance?.pending_pesewas ?? 0, locale)}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-ink-500">{t('eligible')}</p>
          <p className="mt-2 font-display text-2xl font-semibold text-leaf-700">{formatGHS(balance?.eligible_pesewas ?? 0, locale)}</p>
        </div>
        <div className="card bg-ink-900 p-5 text-white">
          <p className="text-sm text-ink-200">{t('nextPayout')}</p>
          <p className="mt-2 font-display text-2xl font-semibold capitalize">
            {format.dateTime(nextMonday(), { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <p className="mt-2 text-xs text-ink-300">{t('payoutNote')}</p>
        </div>
      </div>

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t('myProducts')}</h2>
        <Link href="/vendeur/commandes" className="btn-secondary btn-sm">
          {t('orders')}
          {openOrders ? <span className="badge bg-gold-400 text-ink-950">{openOrders}</span> : null}
        </Link>
      </div>

      {rows.length === 0 ? (
        <EmptyState title={t('noProducts')} action={<Link href="/marche/publier" className="btn-primary">{t('publishFirst')}</Link>} />
      ) : (
        <ul className="space-y-3">
          {rows.map((p) => {
            const img = [...p.product_images].sort((a, b) => a.sort_order - b.sort_order)[0];
            return (
              <li key={p.id} className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-ink-50">
                  {img ? <Image src={publicImageUrl(img.path)} alt="" fill sizes="80px" className="object-cover" /> : null}
                </div>
                <div className="min-w-0 flex-1">
                  <Link href={`/marche/${p.id}`} className="font-medium hover:underline">{p.title}</Link>
                  <p className="text-sm text-ink-500">
                    {formatGHS(p.price_pesewas, locale)} · {tm('inStock', { count: p.quantity })} · {tm('views', { count: p.view_count })}
                  </p>
                </div>
                <StatusBadge status={p.status} label={t(`productStatus.${p.status as 'active'}`)} />
                <div className="flex flex-wrap gap-2">
                  <Link href={`/vendeur/produits/${p.id}`} className="btn-secondary btn-sm">{tc('edit')}</Link>
                  <form action={setProductStatus} className="contents">
                    <input type="hidden" name="id" value={p.id} />
                    {p.status === 'active' ? (
                      <>
                        <SubmitButton className="btn-secondary btn-sm" name="status" value="paused">{t('pause')}</SubmitButton>
                        <SubmitButton className="btn-secondary btn-sm" name="status" value="sold">{t('markSold')}</SubmitButton>
                      </>
                    ) : (
                      <SubmitButton className="btn-secondary btn-sm" name="status" value="active">{t('activate')}</SubmitButton>
                    )}
                  </form>
                  <form action={deleteProduct}>
                    <input type="hidden" name="id" value={p.id} />
                    <SubmitButton className="btn-danger btn-sm" confirmText={t('confirmDelete')}>{tc('delete')}</SubmitButton>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

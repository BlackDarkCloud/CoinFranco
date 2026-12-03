import { getTranslations, setRequestLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { categoryName, flattenTree, getCategories, getCities } from '@/lib/data/catalog';
import { requireActiveSeller } from '@/lib/data/seller';
import { ProductForm } from '@/components/product-form';
import { PageHeader } from '@/components/ui';

export default async function PublishPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ type?: string }>;
}) {
  const { locale } = await params;
  const { type } = await searchParams;
  setRequestLocale(locale);
  const snap = await requireActiveSeller();
  const t = await getTranslations('publish');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [categories, serviceCategories, cities, { data: members }] = await Promise.all([
    getCategories('product'),
    getCategories('service'),
    getCities(),
    supabase.from('business_members').select('businesses(id, name)').eq('user_id', user!.id).in('role', ['owner', 'manager'])
  ]);

  const kindPref = snap.application?.seller_kind ?? 'both';
  const allowedKinds: ('product' | 'service')[] = kindPref === 'products' ? ['product'] : kindPref === 'services' ? ['service'] : ['product', 'service'];
  const startKind = type === 'service' && allowedKinds.includes('service') ? 'service' : allowedKinds[0];
  const opts = (list: typeof categories) => flattenTree(list).map((c) => ({ id: c.id, name: categoryName(c, locale), depth: c.depth }));
  const needsReview = snap.sales < 100;

  return (
    <div className="container max-w-3xl py-10">
      <PageHeader title={t('title')} subtitle={needsReview ? t('reviewNotice', { count: 100 - snap.sales }) : t('free')} />
      <ProductForm
        userId={user!.id}
        categories={opts(categories)}
        serviceCategories={opts(serviceCategories)}
        allowedKinds={allowedKinds}
        startKind={startKind}
        cities={cities}
        businesses={(members ?? []).map((m) => m.businesses as unknown as { id: string; name: string })}
      />
    </div>
  );
}

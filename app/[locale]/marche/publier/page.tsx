import { getTranslations, setRequestLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { categoryName, flattenTree, getCategories, getCities } from '@/lib/data/catalog';
import { ProductForm } from '@/components/product-form';
import { PageHeader } from '@/components/ui';

export default async function PublishPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('publish');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [categories, cities, { data: members }] = await Promise.all([
    getCategories('product'),
    getCities(),
    supabase.from('business_members').select('businesses(id, name)').eq('user_id', user!.id).in('role', ['owner', 'manager'])
  ]);

  return (
    <div className="container max-w-3xl py-10">
      <PageHeader title={t('title')} subtitle={t('free')} />
      <ProductForm
        userId={user!.id}
        categories={flattenTree(categories).map((c) => ({ id: c.id, name: categoryName(c, locale), depth: c.depth }))}
        cities={cities}
        businesses={(members ?? []).map((m) => m.businesses as unknown as { id: string; name: string })}
      />
    </div>
  );
}

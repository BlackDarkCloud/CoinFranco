import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { categoryName, flattenTree, getCategories, getCities, publicImageUrl } from '@/lib/data/catalog';
import { requireActiveSeller } from '@/lib/data/seller';
import { ProductForm } from '@/components/product-form';
import { PageHeader } from '@/components/ui';

export default async function EditProductPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requireActiveSeller();
  const t = await getTranslations('publish');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: p }, categories, serviceCategories, cities] = await Promise.all([
    supabase
      .from('products')
      .select('id, seller_id, kind, price_type, moderation_note, status, title, description, category_id, price_pesewas, condition, quantity, specs, delivery_available, pickup_available, product_cities(city_id), product_images(id, path, sort_order)')
      .eq('id', id)
      .maybeSingle(),
    getCategories('product'),
    getCategories('service'),
    getCities()
  ]);
  if (!p || p.seller_id !== user!.id) notFound();

  const specs = Object.entries((p.specs ?? {}) as Record<string, string>).map(([k, v]) => `${k}: ${v}`).join('\n');
  const images = [...(p.product_images as { id: string; path: string; sort_order: number }[])].sort((a, b) => a.sort_order - b.sort_order);

  return (
    <div className="container max-w-3xl py-10">
      <PageHeader title={t('editTitle')} />
      {p.status === 'rejected' && p.moderation_note ? (
        <div className="mb-6 rounded-xl border border-ruby-100 bg-ruby-50 px-4 py-3 text-sm text-ruby-800">
          <strong>{t('rejectedReason')}</strong> {p.moderation_note}
        </div>
      ) : null}
      <ProductForm
        userId={user!.id}
        categories={flattenTree(categories).map((c) => ({ id: c.id, name: categoryName(c, locale), depth: c.depth }))}
        serviceCategories={flattenTree(serviceCategories).map((c) => ({ id: c.id, name: categoryName(c, locale), depth: c.depth }))}
        allowedKinds={[p.kind as 'product' | 'service']}
        startKind={p.kind as 'product' | 'service'}
        cities={cities}
        businesses={[]}
        initial={{
          id: p.id,
          title: p.title,
          description: p.description,
          category_id: p.category_id,
          kind: p.kind as 'product' | 'service',
          price_type: p.price_type as 'fixed' | 'from' | 'quote',
          price: p.price_pesewas === null ? '' : (Number(p.price_pesewas) / 100).toFixed(2),
          condition: p.condition as 'new' | 'used',
          quantity: p.quantity,
          specs,
          delivery_available: p.delivery_available,
          pickup_available: p.pickup_available,
          city_ids: (p.product_cities as { city_id: number }[]).map((c) => c.city_id),
          images: images.map((i) => ({ id: i.id, url: publicImageUrl(i.path) }))
        }}
      />
    </div>
  );
}

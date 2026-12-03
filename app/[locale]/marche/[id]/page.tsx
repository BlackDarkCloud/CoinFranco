import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import { categoryName, publicImageUrl } from '@/lib/data/catalog';
import { formatGHS } from '@/lib/money';
import { ActionForm } from '@/components/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Field } from '@/components/ui';
import { startCheckout } from '@/lib/actions/orders';
import { requestService } from '@/lib/actions/services';

type Product = {
  id: string;
  seller_id: string;
  title: string;
  description: string;
  kind: string;
  price_type: string;
  price_pesewas: number | null;
  condition: string;
  quantity: number;
  specs: Record<string, string>;
  delivery_available: boolean;
  pickup_available: boolean;
  status: string;
  view_count: number;
  categories: { name_fr: string; name_en: string; slug: string } | null;
  product_images: { path: string; sort_order: number }[];
  product_cities: { city_id: number; cities: { name: string } | null }[];
  profiles: { full_name: string } | null;
  businesses: { name: string; verification_status: string } | null;
};

async function load(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from('products')
    .select(
      'id, seller_id, kind, price_type, title, description, price_pesewas, condition, quantity, specs, delivery_available, pickup_available, status, view_count, categories(name_fr, name_en, slug), product_images(path, sort_order), product_cities(city_id, cities(name)), profiles!products_seller_id_fkey(full_name), businesses(name, verification_status)'
    )
    .eq('id', id)
    .maybeSingle();
  return data as unknown as Product | null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await load(id);
  return p ? { title: p.title, description: p.description.slice(0, 160) } : {};
}

export default async function ProductPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const p = await load(id);
  if (!p) notFound();

  const t = await getTranslations('market');
  const tc = await getTranslations('common');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (p.status === 'active') await supabase.rpc('increment_product_view', { _product: p.id });

  const images = [...p.product_images].sort((a, b) => a.sort_order - b.sort_order);
  const cities = p.product_cities.map((c) => ({ id: c.city_id, name: c.cities?.name ?? '' }));
  const specs = Object.entries(p.specs ?? {});
  const isService = p.kind === 'service';
  const canBuy = !isService && p.status === 'active' && p.quantity > 0;
  const canRequest = isService && p.status === 'active';
  const isOwner = user?.id === p.seller_id;

  return (
    <div className="container py-8">
      <nav className="mb-6 text-sm text-ink-400">
        <Link href="/marche" className="hover:text-ink-700">{t('title')}</Link>
        {p.categories ? (
          <>
            {' / '}
            <Link href={{ pathname: '/marche', query: { cat: p.categories.slug } }} className="hover:text-ink-700">
              {categoryName(p.categories, locale)}
            </Link>
          </>
        ) : null}
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <div className="card overflow-hidden">
            <div className="relative aspect-[4/3] bg-ink-50">
              {images[0] ? (
                <Image src={publicImageUrl(images[0].path)} alt={p.title} fill priority sizes="(max-width: 1024px) 100vw, 60vw" className="object-cover" />
              ) : null}
            </div>
            {images.length > 1 ? (
              <div className="grid grid-cols-5 gap-2 p-2">
                {images.slice(1).map((img) => (
                  <div key={img.path} className="relative aspect-square overflow-hidden rounded-lg bg-ink-50">
                    <Image src={publicImageUrl(img.path)} alt="" fill sizes="20vw" className="object-cover" />
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <section className="card p-6">
            <h2 className="mb-3 font-semibold">{t('description')}</h2>
            <p className="whitespace-pre-line text-ink-700">{p.description || '—'}</p>
            {specs.length ? (
              <>
                <h2 className="mb-3 mt-6 font-semibold">{t('specs')}</h2>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  {specs.map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 border-b border-ink-50 py-1.5">
                      <dt className="text-ink-500">{k}</dt>
                      <dd className="text-right font-medium">{v}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : null}
          </section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-28 lg:self-start">
          <div className="card p-6">
            <span className={`badge ${isService ? 'bg-leaf-700 text-white' : 'bg-ink-100 text-ink-600'}`}>{isService ? t('serviceBadge') : p.condition === 'used' ? tc('used') : tc('new')}</span>
            {p.status !== 'active' ? <span className="badge ml-2 bg-gold-100 text-gold-800">{p.status === 'pending_review' ? t('underReview') : p.status}</span> : null}
            <h1 className="mt-3 font-display text-2xl font-semibold leading-tight sm:text-3xl">{p.title}</h1>
            <p className="mt-3 font-display text-3xl font-semibold text-ink-950">
              {p.price_pesewas === null ? t('priceQuote') : `${p.price_type === 'from' ? t('priceFromPrefix') + ' ' : ''}${formatGHS(p.price_pesewas, locale)}`}
            </p>
            {!isService ? (
              <p className={`mt-1 text-sm ${canBuy ? 'text-leaf-600' : 'text-red-600'}`}>
                {canBuy ? t('inStock', { count: p.quantity }) : t('outOfStock')}
              </p>
            ) : null}
            <dl className="mt-5 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-ink-500">{t('soldBy')}</dt>
                <dd className="text-right font-medium">
                  {p.businesses?.name ?? p.profiles?.full_name ?? '—'}
                  {p.businesses?.verification_status === 'verified' ? <span className="ml-1 text-leaf-600" title="Vérifié">✓</span> : null}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-ink-500">{t('availableIn')}</dt>
                <dd className="text-right">{cities.map((c) => c.name).join(', ')}</dd>
              </div>
              {!isService ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-500">{t('fulfilment')}</dt>
                  <dd className="text-right">
                    {[p.pickup_available && tc('pickup'), p.delivery_available && tc('delivery')].filter(Boolean).join(' · ')}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          {canRequest ? (
            <div className="card overflow-hidden">
              <div className="kente h-1" aria-hidden />
              <div className="p-6">
                <h2 className="font-semibold">{t('requestTitle')}</h2>
                {isOwner ? (
                  <p className="mt-3 text-sm text-ink-500">{t('ownProduct')}</p>
                ) : !user ? (
                  <Link href={`/connexion?next=/${locale}/marche/${p.id}`} className="btn-primary mt-4 w-full">{t('buyLogin')}</Link>
                ) : (
                  <ActionForm action={requestService} className="mt-4 space-y-4">
                    <input type="hidden" name="service_id" value={p.id} />
                    <Field label={t('requestMessage')} htmlFor="message">
                      <textarea id="message" name="message" rows={4} required minLength={5} maxLength={1500} className="input" placeholder={t('requestPlaceholder')} />
                    </Field>
                    <Field label={t('phoneForOrder')} htmlFor="phone" hint={t('requestPhoneHint')}>
                      <input id="phone" name="phone" type="tel" required className="input" placeholder="+233…" />
                    </Field>
                    <SubmitButton className="btn-gold w-full">{t('sendRequest')}</SubmitButton>
                  </ActionForm>
                )}
              </div>
            </div>
          ) : null}

          {canBuy ? (
            <div className="card overflow-hidden">
              <div className="kente h-1" aria-hidden />
              <div className="p-6">
                <h2 className="font-semibold">{t('buyTitle')}</h2>
                {isOwner ? (
                  <p className="mt-3 text-sm text-ink-500">{t('ownProduct')}</p>
                ) : !user ? (
                  <Link href={`/connexion?next=/${locale}/marche/${p.id}`} className="btn-primary mt-4 w-full">{t('buyLogin')}</Link>
                ) : (
                  <ActionForm action={startCheckout} className="mt-4 space-y-4">
                    <input type="hidden" name="product_id" value={p.id} />
                    <div className="grid grid-cols-2 gap-3">
                      <Field label={t('buyCity')} htmlFor="city_id">
                        <select id="city_id" name="city_id" className="input" defaultValue={cities[0]?.id}>
                          {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </Field>
                      <Field label={tc('quantity')} htmlFor="quantity">
                        <input id="quantity" name="quantity" type="number" min={1} max={Math.min(p.quantity, 100)} defaultValue={1} className="input" />
                      </Field>
                    </div>
                    <fieldset>
                      <legend className="label">{t('fulfilment')}</legend>
                      <div className="flex gap-2">
                        {p.pickup_available ? (
                          <label className="flex-1 cursor-pointer">
                            <input type="radio" name="fulfilment" value="pickup" defaultChecked className="peer sr-only" />
                            <span className="btn-secondary w-full peer-checked:border-ink-950 peer-checked:bg-ink-950 peer-checked:text-white">{tc('pickup')}</span>
                          </label>
                        ) : null}
                        {p.delivery_available ? (
                          <label className="flex-1 cursor-pointer">
                            <input type="radio" name="fulfilment" value="delivery" defaultChecked={!p.pickup_available} className="peer sr-only" />
                            <span className="btn-secondary w-full peer-checked:border-ink-950 peer-checked:bg-ink-950 peer-checked:text-white">{tc('delivery')}</span>
                          </label>
                        ) : null}
                      </div>
                    </fieldset>
                    {p.delivery_available ? (
                      <Field label={t('deliveryAddress')} htmlFor="delivery_address" optional={p.pickup_available ? tc('optional') : undefined}>
                        <textarea id="delivery_address" name="delivery_address" rows={2} maxLength={500} className="input" />
                      </Field>
                    ) : null}
                    <Field label={t('phoneForOrder')} htmlFor="phone">
                      <input id="phone" name="phone" type="tel" required className="input" placeholder="+233…" />
                    </Field>
                    <Field label={t('notes')} htmlFor="notes" optional={tc('optional')}>
                      <input id="notes" name="notes" maxLength={500} className="input" />
                    </Field>
                    <SubmitButton className="btn-gold w-full">{t('buyNow')}</SubmitButton>
                    <p className="text-xs leading-relaxed text-ink-400">{t('protection')}</p>
                  </ActionForm>
                )}
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

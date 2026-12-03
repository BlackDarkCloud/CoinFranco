import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import { categoryName, flattenTree, getCategories, getCities, withDescendants } from '@/lib/data/catalog';
import { parseGHSToPesewas } from '@/lib/money';
import { PRODUCT_CARD_SELECT, ProductCard, type ProductCardData } from '@/components/product-card';
import { EmptyState, PageHeader } from '@/components/ui';

const PAGE_SIZE = 24;

type Search = { type?: string; q?: string; cat?: string; city?: string; cond?: string; min?: string; max?: string; sort?: string; page?: string };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'market' });
  return { title: t('title'), description: t('subtitle') };
}

export default async function MarketPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Search> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations('market');
  const tc = await getTranslations('common');
  const tn = await getTranslations('nav');

  const kind = sp.type === 'service' ? 'service' : sp.type === 'product' ? 'product' : null;
  const [productCats, serviceCats, cities] = await Promise.all([getCategories('product'), getCategories('service'), getCities()]);
  const categories = kind === 'service' ? serviceCats : kind === 'product' ? productCats : [...productCats, ...serviceCats];
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const city = cities.find((c) => c.slug === sp.city);
  const cat = categories.find((c) => c.slug === sp.cat);

  const supabase = await createClient();
  let query = supabase
    .from('products')
    .select(city ? PRODUCT_CARD_SELECT.replace('product_cities(', 'product_cities!inner(city_id, ') : PRODUCT_CARD_SELECT, { count: 'exact' })
    .eq('status', 'active')
    .gt('quantity', 0);
  if (kind) query = query.eq('kind', kind);

  if (sp.q?.trim()) query = query.textSearch('search', sp.q.trim().slice(0, 100), { type: 'websearch', config: 'simple' });
  if (cat) query = query.in('category_id', withDescendants(categories, cat.id));
  if (city) query = query.eq('product_cities.city_id', city.id);
  if (sp.cond === 'new' || sp.cond === 'used') query = query.eq('condition', sp.cond);
  const min = sp.min ? parseGHSToPesewas(sp.min) : null;
  const max = sp.max ? parseGHSToPesewas(sp.max) : null;
  if (min !== null) query = query.gte('price_pesewas', min);
  if (max !== null) query = query.lte('price_pesewas', max);

  switch (sp.sort) {
    case 'price_asc': query = query.order('price_pesewas', { ascending: true }); break;
    case 'price_desc': query = query.order('price_pesewas', { ascending: false }); break;
    case 'popular': query = query.order('view_count', { ascending: false }); break;
    default: query = query.order('created_at', { ascending: false });
  }

  const from = (page - 1) * PAGE_SIZE;
  const { data, count } = await query.range(from, from + PAGE_SIZE - 1);
  const products = (data ?? []) as unknown as ProductCardData[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageHref = (p: number) => ({ pathname: '/marche', query: { ...sp, page: String(p) } });

  return (
    <div className="container py-10">
      <PageHeader title={t('title')} subtitle={t('subtitle')} action={<Link href="/vendre" className="btn-gold">{tn('sell')}</Link>} />

      <div role="tablist" className="mb-6 inline-flex rounded-2xl bg-ink-100 p-1.5 text-sm font-semibold">
        {([['', t('tabAll')], ['product', t('tabProducts')], ['service', t('tabServices')]] as const).map(([k, label]) => (
          <Link key={k} role="tab" aria-selected={(kind ?? '') === k} href={{ pathname: '/marche', query: { ...sp, type: k || undefined, cat: undefined, page: undefined } }}
            className={`rounded-xl px-4 py-2 transition ${(kind ?? '') === k ? 'bg-ink-950 text-white shadow-sm' : 'text-ink-500 hover:text-ink-900'}`}>{label}</Link>
        ))}
      </div>

      <form className="card mb-8 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1.2fr_1fr_1fr_0.8fr_0.8fr_1fr_auto]" role="search">
        {kind ? <input type="hidden" name="type" value={kind} /> : null}
        <input name="q" defaultValue={sp.q} placeholder={t('searchPlaceholder')} aria-label={tc('search')} className="input" />
        <select name="cat" defaultValue={sp.cat ?? ''} aria-label={tc('category')} className="input">
          <option value="">{t('allCategories')}</option>
          {flattenTree(categories).map((c) => (
            <option key={c.id} value={c.slug}>{`${'  '.repeat(c.depth * 2)}${categoryName(c, locale)}`}</option>
          ))}
        </select>
        <select name="city" defaultValue={sp.city ?? ''} aria-label={tc('city')} className="input">
          <option value="">{t('allCities')}</option>
          {cities.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
        </select>
        <select name="cond" defaultValue={sp.cond ?? ''} aria-label={t('condition')} className="input">
          <option value="">{t('anyCondition')}</option>
          <option value="new">{tc('new')}</option>
          <option value="used">{tc('used')}</option>
        </select>
        <input name="min" defaultValue={sp.min} inputMode="decimal" placeholder={t('minPrice')} aria-label={t('minPrice')} className="input" />
        <input name="max" defaultValue={sp.max} inputMode="decimal" placeholder={t('maxPrice')} aria-label={t('maxPrice')} className="input" />
        <select name="sort" defaultValue={sp.sort ?? 'newest'} aria-label={t('sort')} className="input">
          <option value="newest">{t('sortNewest')}</option>
          <option value="price_asc">{t('sortPriceAsc')}</option>
          <option value="price_desc">{t('sortPriceDesc')}</option>
          <option value="popular">{t('sortPopular')}</option>
        </select>
        <button className="btn-primary">{t('apply')}</button>
      </form>

      <div className="mb-4 flex items-center justify-between text-sm text-ink-500">
        <span>{t('results', { count: total })}</span>
        {Object.keys(sp).length ? <Link href="/marche" className="hover:text-ink-800">{t('reset')}</Link> : null}
      </div>

      {products.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
          {products.map((p) => <ProductCard key={p.id} p={p} locale={locale} newLabel={tc('new')} usedLabel={tc('used')} serviceLabel={t('serviceBadge')} quoteLabel={t('priceQuote')} fromLabel={t('priceFromPrefix')} />)}
        </div>
      ) : (
        <EmptyState title={t('empty')} />
      )}

      {pages > 1 ? (
        <nav className="mt-10 flex items-center justify-center gap-3" aria-label="Pagination">
          {page > 1 ? <Link href={pageHref(page - 1)} className="btn-secondary btn-sm">{tc('previous')}</Link> : null}
          <span className="text-sm text-ink-500">{tc('page', { page })} / {pages}</span>
          {page < pages ? <Link href={pageHref(page + 1)} className="btn-secondary btn-sm">{tc('next')}</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}

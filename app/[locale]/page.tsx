import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import { categoryName, getCategories } from '@/lib/data/catalog';
import { PRODUCT_CARD_SELECT, ProductCard, type ProductCardData } from '@/components/product-card';


export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');
  const tn = await getTranslations('nav');
  const tc = await getTranslations('common');

  const supabase = await createClient();
  const [categories, { data }] = await Promise.all([
    getCategories('product'),
    supabase.from('products').select(PRODUCT_CARD_SELECT).eq('status', 'active').gt('quantity', 0).order('created_at', { ascending: false }).limit(8)
  ]);
  const latest = (data ?? []) as unknown as ProductCardData[];
  const top = categories.filter((c) => !c.parent_id);

  const pillars = [
    { title: tn('market'), text: t('pillarMarket'), live: true, href: '/marche' },
    { title: tn('food'), text: t('pillarFood'), live: false },
    { title: tn('directory'), text: t('pillarDirectory'), live: false },
    { title: tn('community'), text: t('pillarCommunity'), live: false }
  ];

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-ink-900 text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-gold-400/20 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 left-10 h-80 w-80 rounded-full bg-leaf-500/20 blur-3xl" aria-hidden />
        <div className="container relative py-16 sm:py-24">
          <p className="badge bg-white/10 text-gold-300 ring-1 ring-white/15">{t('heroKicker')}</p>
          <h1 className="mt-5 max-w-3xl font-display text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-6xl">
            {t('heroTitle')}
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-ink-200">{t('heroText')}</p>
          <form action={`/${locale}/marche`} className="mt-8 flex max-w-2xl flex-col gap-2 rounded-2xl bg-white p-2 shadow-2xl sm:flex-row" role="search">
            <input name="q" placeholder={t('searchPlaceholder')} aria-label={tc('search')} className="input border-0 focus:ring-0" />
            <button className="btn-gold shrink-0">{tc('search')}</button>
          </form>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/marche" className="btn border border-white/20 text-white hover:bg-white/10">{t('heroCta')}</Link>
            <Link href="/marche/publier" className="btn text-gold-300 hover:text-gold-200">{t('heroCtaSecondary')} →</Link>
          </div>
        </div>
        <div className="kente h-1.5" aria-hidden />
      </section>

      {/* Categories */}
      <section className="container py-14">
        <h2 className="section-title">{t('categoriesTitle')}</h2>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {top.map((c) => (
            <Link key={c.id} href={{ pathname: '/marche', query: { cat: c.slug } }}
              className="card group flex min-h-24 items-end p-4 text-sm font-semibold text-ink-800 transition hover:-translate-y-0.5 hover:border-gold-300">
              <span className="border-b-2 border-transparent group-hover:border-gold-400">{categoryName(c, locale)}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Latest */}
      <section className="container pb-14">
        <div className="flex items-end justify-between gap-4">
          <h2 className="section-title">{t('latestTitle')}</h2>
          <Link href="/marche" className="shrink-0 text-sm font-semibold text-ink-600 hover:text-ink-900">{tc('seeAll')} →</Link>
        </div>
        {latest.length ? (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {latest.map((p) => <ProductCard key={p.id} p={p} locale={locale} newLabel={tc('new')} usedLabel={tc('used')} />)}
          </div>
        ) : (
          <p className="mt-6 text-ink-500">{t('latestEmpty')}</p>
        )}
      </section>

      {/* Pillars */}
      <section className="container pb-14">
        <h2 className="section-title">{t('pillarsTitle')}</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map((p) => {
            const inner = (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xl font-semibold">{p.title}</h3>
                  {!p.live ? <span className="badge bg-gold-50 text-gold-700">{tn('soon')}</span> : null}
                </div>
                <p className="mt-2 text-sm text-ink-500">{p.text}</p>
              </>
            );
            return p.live && p.href ? (
              <Link key={p.title} href={p.href} className="card p-6 transition hover:shadow-lg">{inner}</Link>
            ) : (
              <div key={p.title} className="card p-6 opacity-80">{inner}</div>
            );
          })}
        </div>
      </section>

      {/* Trust */}
      <section className="container">
        <div className="card grid gap-6 p-8 sm:grid-cols-[1fr_2fr]">
          <h2 className="section-title">{t('trustTitle')}</h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {[t('trustPay'), t('trustHold'), t('trustDispute')].map((x) => (
              <li key={x} className="flex gap-3 text-sm text-ink-700">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-leaf-50 text-leaf-600">✓</span>
                {x}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

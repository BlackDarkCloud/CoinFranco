import Image from 'next/image';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import { categoryName, getCategories } from '@/lib/data/catalog';
import { PRODUCT_CARD_SELECT, ProductCard, type ProductCardData } from '@/components/product-card';
import { Globe } from '@/components/globe';
import { IntentGate } from '@/components/intent-gate';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');
  const tn = await getTranslations('nav');
  const tc = await getTranslations('common');
  const tm = await getTranslations('market');

  const supabase = await createClient();
  const [categories, serviceCategories, { data: prods }, { data: servs }] = await Promise.all([
    getCategories('product'),
    getCategories('service'),
    supabase.from('products').select(PRODUCT_CARD_SELECT).eq('status', 'active').eq('kind', 'product').gt('quantity', 0).order('created_at', { ascending: false }).limit(8),
    supabase.from('products').select(PRODUCT_CARD_SELECT).eq('status', 'active').eq('kind', 'service').order('created_at', { ascending: false }).limit(4)
  ]);
  const latest = (prods ?? []) as unknown as ProductCardData[];
  const services = (servs ?? []) as unknown as ProductCardData[];
  const top = categories.filter((c) => !c.parent_id).slice(0, 12);
  const cardProps = { locale, newLabel: tc('new'), usedLabel: tc('used'), serviceLabel: tm('serviceBadge'), quoteLabel: tm('priceQuote'), fromLabel: tm('priceFromPrefix') };

  return (
    <>
      <IntentGate />

      {/* Hero */}
      <section className="relative overflow-hidden bg-ink-950 text-white">
        <div className="grain absolute inset-0" aria-hidden />
        <div className="pointer-events-none absolute -left-32 top-10 h-96 w-96 rounded-full bg-ruby-600/25 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-40 left-1/3 h-96 w-96 rounded-full bg-leaf-700/30 blur-3xl" aria-hidden />
        <div className="container relative grid items-center gap-8 py-14 lg:grid-cols-[1.05fr_0.95fr] lg:py-20">
          <div>
            <p className="badge bg-white/10 text-gold-300 ring-1 ring-white/15">🇬🇭 {t('heroKicker')}</p>
            <h1 className="mt-5 font-display text-[2.6rem] font-semibold leading-[1.04] tracking-tight text-white sm:text-6xl">
              {t('heroTitle1')} <span className="text-gold-400">{t('heroTitle2')}</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-200">{t('heroText')}</p>

            <form action={`/${locale}/marche`} className="mt-8 flex max-w-xl flex-col gap-2 rounded-2xl bg-white p-2 shadow-glow sm:flex-row" role="search">
              <input name="q" placeholder={t('searchPlaceholder')} aria-label={tc('search')} className="input border-0 focus:ring-0" />
              <button className="btn-primary shrink-0">{tc('search')}</button>
            </form>

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-300">
              <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-gold-400" /> {t('legendGhana')}</span>
              <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-leaf-400" /> {t('legendFrancophone')}</span>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[520px] animate-floaty">
            <Globe className="h-auto w-full" />
          </div>
        </div>
        <div className="kente h-1.5" aria-hidden />
      </section>

      {/* Buy / Sell */}
      <section className="container -mt-8 relative z-10">
        <div className="grid gap-4 md:grid-cols-2">
          <Link href="/marche" className="group card flex items-center gap-5 border-l-4 border-l-leaf-700 p-6 transition hover:-translate-y-0.5 hover:shadow-xl">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-leaf-700 text-2xl text-white" aria-hidden>🛍</span>
            <span>
              <span className="block font-display text-2xl font-semibold">{t('buyTitle')}</span>
              <span className="mt-0.5 block text-sm text-ink-500">{t('buyText')}</span>
            </span>
            <span className="ml-auto text-2xl text-ink-300 transition group-hover:translate-x-1 group-hover:text-leaf-700" aria-hidden>→</span>
          </Link>
          <Link href="/vendre" className="group card flex items-center gap-5 border-l-4 border-l-gold-400 p-6 transition hover:-translate-y-0.5 hover:shadow-xl">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gold-400 text-2xl" aria-hidden>🏷</span>
            <span>
              <span className="block font-display text-2xl font-semibold">{t('sellTitle')}</span>
              <span className="mt-0.5 block text-sm text-ink-500">{t('sellText')}</span>
            </span>
            <span className="ml-auto text-2xl text-ink-300 transition group-hover:translate-x-1 group-hover:text-gold-600" aria-hidden>→</span>
          </Link>
        </div>
      </section>

      {/* Trust */}
      <section className="container pt-12">
        <ul className="grid gap-4 sm:grid-cols-3">
          {([['trustVerified', 'bg-ruby-600'], ['trustPay', 'bg-gold-400'], ['trustHold', 'bg-leaf-700']] as const).map(([k, c]) => (
            <li key={k} className="flex gap-4 rounded-2xl bg-white p-5 ring-1 ring-ink-100">
              <span className={`mt-1 h-10 w-1.5 shrink-0 rounded-full ${c}`} aria-hidden />
              <span>
                <span className="block font-semibold">{t(`${k}Title`)}</span>
                <span className="mt-0.5 block text-sm text-ink-500">{t(`${k}Text`)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Categories */}
      <section className="container py-14">
        <h2 className="section-title">{t('categoriesTitle')}</h2>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {top.map((c, i) => (
            <Link key={c.id} href={{ pathname: '/marche', query: { type: 'product', cat: c.slug } }}
              className="card group relative flex min-h-24 items-end overflow-hidden p-4 text-sm font-semibold text-ink-800 transition hover:-translate-y-0.5 hover:shadow-lg">
              <span className={`absolute left-0 top-0 h-1 w-full ${['bg-ruby-600', 'bg-gold-400', 'bg-leaf-700'][i % 3]}`} aria-hidden />
              {categoryName(c, locale)}
            </Link>
          ))}
        </div>
      </section>

      {/* Latest products */}
      <section className="container pb-14">
        <div className="flex items-end justify-between gap-4">
          <h2 className="section-title">{t('latestTitle')}</h2>
          <Link href={{ pathname: '/marche', query: { type: 'product' } }} className="shrink-0 text-sm font-semibold text-ink-600 hover:text-ink-950">{tc('seeAll')} →</Link>
        </div>
        {latest.length ? (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {latest.map((p) => <ProductCard key={p.id} p={p} {...cardProps} />)}
          </div>
        ) : (
          <p className="mt-6 rounded-2xl bg-white p-6 text-ink-500 ring-1 ring-ink-100">{t('latestEmpty')}</p>
        )}
      </section>

      {/* Services */}
      <section className="bg-ink-950 py-14 text-white">
        <div className="container">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="section-title !text-white">{t('servicesTitle')}</h2>
              <p className="mt-2 max-w-xl text-ink-300">{t('servicesText')}</p>
            </div>
            <Link href={{ pathname: '/marche', query: { type: 'service' } }} className="shrink-0 text-sm font-semibold text-gold-300 hover:text-gold-200">{tc('seeAll')} →</Link>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {serviceCategories.filter((c) => !c.parent_id).slice(0, 8).map((c) => (
              <Link key={c.id} href={{ pathname: '/marche', query: { type: 'service', cat: c.slug } }} className="badge bg-white/10 px-3.5 py-2 text-sm text-white ring-1 ring-white/15 hover:bg-white/20">{categoryName(c, locale)}</Link>
            ))}
          </div>
          {services.length ? (
            <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
              {services.map((p) => <ProductCard key={p.id} p={p} {...cardProps} />)}
            </div>
          ) : null}
        </div>
      </section>

      {/* How it works */}
      <section className="container py-14">
        <h2 className="section-title">{t('howTitle')}</h2>
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {(['buyers', 'sellers'] as const).map((who, wi) => (
            <div key={who} className="card p-7">
              <h3 className={`inline-block rounded-full px-3 py-1 text-sm font-bold ${wi === 0 ? 'bg-leaf-700 text-white' : 'bg-gold-400 text-ink-950'}`}>{t(`how.${who}`)}</h3>
              <ol className="mt-5 space-y-4">
                {([1, 2, 3] as const).map((n) => (
                  <li key={n} className="flex gap-4">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink-950 font-display text-sm font-semibold text-white">{n}</span>
                    <span className="pt-1 text-ink-700">{t(`how.${who}${n}`)}</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>

      {/* Coming soon */}
      <section className="container pb-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(['food', 'directory', 'community', 'jobs'] as const).map((k) => (
            <div key={k} className="rounded-2xl border border-dashed border-ink-200 p-5">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-ink-700">{tn(k)}</h3>
                <span className="badge bg-gold-100 text-gold-800">{tn('soon')}</span>
              </div>
              <p className="mt-1.5 text-sm text-ink-500">{t(`soon.${k}`)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA band */}
      <section className="container pt-10">
        <div className="relative overflow-hidden rounded-3xl bg-gold-400 p-8 sm:flex sm:items-center sm:justify-between sm:p-12">
          <Image src="/emblem.png" alt="" width={260} height={260} className="pointer-events-none absolute -right-10 -top-10 hidden w-64 opacity-20 sm:block" />
          <div className="relative">
            <h2 className="font-display text-3xl font-semibold text-ink-950 sm:text-4xl">{t('ctaTitle')}</h2>
            <p className="mt-2 max-w-xl text-ink-800">{t('ctaText')}</p>
          </div>
          <Link href="/vendre" className="btn-primary btn-lg relative mt-6 shrink-0 sm:mt-0">{t('ctaButton')}</Link>
        </div>
      </section>
    </>
  );
}

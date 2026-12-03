import { getTranslations, setRequestLocale } from 'next-intl/server';
import Image from 'next/image';
import { Link } from '@/i18n/navigation';
import { getUser } from '@/lib/supabase/server';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'sell' });
  return { title: t('title') };
}

export default async function SellLandingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('sell');
  const user = await getUser();
  const cta = user ? '/vendeur/candidature' : '/inscription?role=seller';

  const steps = ['s1', 's2', 's3', 's4', 's5'] as const;
  return (
    <>
      <section className="relative overflow-hidden bg-ink-950 text-white">
        <div className="grain absolute inset-0" aria-hidden />
        <Image src="/emblem.png" alt="" width={420} height={420} className="pointer-events-none absolute -right-16 top-1/2 hidden -translate-y-1/2 opacity-90 lg:block lg:w-[380px] xl:right-24" />
        <div className="container relative py-16 sm:py-20">
          <p className="badge bg-gold-400 text-ink-950">{t('kicker')}</p>
          <h1 className="mt-5 max-w-3xl font-display text-4xl font-semibold leading-[1.06] tracking-tight text-white sm:text-6xl">{t('title')}</h1>
          <p className="mt-5 max-w-2xl text-lg text-ink-200">{t('lead')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={cta} className="btn-gold btn-lg">{t('cta')}</Link>
            <Link href="/marche" className="btn btn-lg border border-white/25 text-white hover:bg-white/10">{t('seeMarket')}</Link>
          </div>
        </div>
        <div className="kente h-1.5" aria-hidden />
      </section>

      <section className="container py-14">
        <h2 className="section-title">{t('howTitle')}</h2>
        <ol className="mt-8 grid gap-4 md:grid-cols-5">
          {steps.map((s, i) => (
            <li key={s} className="card relative p-5">
              <span className={`grid h-9 w-9 place-items-center rounded-full font-display text-lg font-semibold text-white ${['bg-ruby-600', 'bg-gold-500', 'bg-leaf-700', 'bg-ink-950', 'bg-ruby-600'][i]}`}>{i + 1}</span>
              <h3 className="mt-4 font-semibold">{t(`${s}Title`)}</h3>
              <p className="mt-1.5 text-sm text-ink-500">{t(`${s}Text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="container pb-16">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="card p-7">
            <h2 className="font-display text-2xl font-semibold">{t('allowedTitle')}</h2>
            <ul className="mt-4 space-y-2.5 text-ink-700">
              {(['a1', 'a2', 'a3'] as const).map((k) => <li key={k} className="flex gap-3"><span className="text-leaf-600">✓</span>{t(k)}</li>)}
            </ul>
          </div>
          <div className="card p-7">
            <h2 className="font-display text-2xl font-semibold">{t('notAllowedTitle')}</h2>
            <ul className="mt-4 space-y-2.5 text-ink-700">
              {(['n1', 'n2', 'n3'] as const).map((k) => <li key={k} className="flex gap-3"><span className="text-ruby-600">✕</span>{t(k)}</li>)}
            </ul>
          </div>
        </div>
        <div className="mt-8 rounded-2xl bg-gold-400 p-7 text-ink-950 sm:flex sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold">{t('trustTitle')}</h2>
            <p className="mt-1 max-w-xl text-ink-800">{t('trustText')}</p>
          </div>
          <Link href={cta} className="btn-primary mt-5 shrink-0 sm:mt-0">{t('cta')}</Link>
        </div>
      </section>
    </>
  );
}

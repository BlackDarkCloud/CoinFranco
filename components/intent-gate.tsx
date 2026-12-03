'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Logo } from './logo';

const COOKIE = 'lcfg_intent';

/** First-visit question: buy or sell? Asked once, remembered for 6 months. */
export function IntentGate() {
  const t = useTranslations('gate');
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!document.cookie.split('; ').some((c) => c.startsWith(`${COOKIE}=`))) setOpen(true);
  }, []);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && choose('browse', null);
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function choose(value: 'buy' | 'sell' | 'browse', href: '/marche' | '/vendre' | null) {
    document.cookie = `${COOKIE}=${value}; path=/; max-age=${60 * 60 * 24 * 180}; samesite=lax`;
    setOpen(false);
    if (href) router.push(href);
  }
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-ink-950/80 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="gate-title">
      <div className="relative w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="kente h-2" aria-hidden />
        <div className="p-6 text-center sm:p-10">
          <Logo className="mx-auto h-12" />
          <h2 id="gate-title" className="mt-6 font-display text-3xl font-semibold tracking-tight sm:text-4xl">{t('title')}</h2>
          <p className="mx-auto mt-2 max-w-md text-ink-500">{t('subtitle')}</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <button type="button" onClick={() => choose('buy', '/marche')}
              className="group rounded-2xl border-2 border-ink-100 bg-white p-6 text-left transition hover:-translate-y-0.5 hover:border-leaf-700 hover:shadow-xl focus-visible:border-leaf-700">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-leaf-700 text-2xl text-white" aria-hidden>🛍</span>
              <span className="mt-4 block font-display text-2xl font-semibold">{t('buy')}</span>
              <span className="mt-1 block text-sm text-ink-500">{t('buyText')}</span>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-leaf-700">{t('buyCta')} →</span>
            </button>
            <button type="button" onClick={() => choose('sell', '/vendre')}
              className="group rounded-2xl border-2 border-ink-100 bg-white p-6 text-left transition hover:-translate-y-0.5 hover:border-gold-500 hover:shadow-xl focus-visible:border-gold-500">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-gold-400 text-2xl" aria-hidden>🏷</span>
              <span className="mt-4 block font-display text-2xl font-semibold">{t('sell')}</span>
              <span className="mt-1 block text-sm text-ink-500">{t('sellText')}</span>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-gold-700">{t('sellCta')} →</span>
            </button>
          </div>
          <button type="button" onClick={() => choose('browse', null)} className="mt-6 text-sm font-medium text-ink-400 underline-offset-4 hover:text-ink-700 hover:underline">{t('browse')}</button>
        </div>
      </div>
    </div>
  );
}

import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { Logo } from './logo';

export async function SiteFooter() {
  const t = await getTranslations();
  return (
    <footer className="mt-24 bg-ink-950 text-ink-300">
      <div className="kente h-1.5" aria-hidden />
      <div className="container grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="space-y-4">
          <div className="inline-block rounded-2xl bg-white px-4 py-3"><Logo className="h-9" /></div>
          <p className="max-w-sm text-sm leading-relaxed">{t('footer.about')}</p>
          <p className="font-display text-base italic text-gold-300">{t('meta.tagline')}</p>
        </div>
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white">{t('footer.explore')}</h3>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link href={{ pathname: '/marche', query: { type: 'product' } }} className="hover:text-white">{t('nav.products')}</Link></li>
            <li><Link href={{ pathname: '/marche', query: { type: 'service' } }} className="hover:text-white">{t('nav.services')}</Link></li>
            <li><Link href="/vendre" className="hover:text-white">{t('nav.becomeSeller')}</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white">{t('footer.trust')}</h3>
          <ul className="mt-4 space-y-2 text-sm">
            <li>✓ {t('footer.verified')}</li>
            <li>✓ {t('footer.payments')}</li>
            <li>✓ {t('footer.noFood')}</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container flex flex-col gap-2 py-5 text-xs text-ink-400 sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} Le Coin Francophone Ghana. {t('footer.rights')}</p>
          <p>🇬🇭 Accra · Kumasi · Takoradi</p>
        </div>
      </div>
    </footer>
  );
}

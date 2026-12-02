import { getTranslations } from 'next-intl/server';
import { Logo } from './logo';

export async function SiteFooter() {
  const t = await getTranslations();
  return (
    <footer className="mt-24 border-t border-ink-100 bg-white">
      <div className="container grid gap-8 py-12 sm:grid-cols-2">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-sm text-sm text-ink-500">{t('footer.about')}</p>
          <p className="font-display text-sm italic text-ink-700">{t('meta.tagline')}</p>
        </div>
        <div className="text-sm text-ink-500 sm:text-right">
          <p>{t('footer.payments')}</p>
          <p className="mt-2">© {new Date().getFullYear()} Le Coin Francophone Ghana. {t('footer.rights')}</p>
        </div>
      </div>
      <div className="kente h-1.5" aria-hidden />
    </footer>
  );
}

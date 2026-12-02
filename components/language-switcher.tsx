'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { usePathname, useRouter } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';

/** Switches language while keeping the current page, its params and its query string. */
export function LanguageSwitcher() {
  const locale = useLocale();
  const t = useTranslations('nav');
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();

  return (
    <div role="group" aria-label={t('language')} className="flex rounded-lg border border-ink-100 bg-white p-0.5 text-xs font-semibold">
      {routing.locales.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={l === locale}
          onClick={() => {
            const query = Object.fromEntries(search.entries());
            router.replace({ pathname, query }, { locale: l, scroll: false });
          }}
          className={`rounded-md px-2.5 py-1.5 uppercase transition ${
            l === locale ? 'bg-ink-800 text-white' : 'text-ink-500 hover:text-ink-800'
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

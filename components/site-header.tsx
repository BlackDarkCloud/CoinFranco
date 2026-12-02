import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getUser } from '@/lib/supabase/server';
import { getMyRoles } from '@/lib/data/catalog';
import { signOut } from '@/lib/actions/auth';
import { Logo } from './logo';
import { LanguageSwitcher } from './language-switcher';

const SOON = ['food', 'directory', 'community', 'jobs', 'events', 'housing'] as const;

export async function SiteHeader() {
  const t = await getTranslations('nav');
  const user = await getUser();
  const roles = user ? await getMyRoles() : [];

  return (
    <header className="sticky top-0 z-40 border-b border-ink-100/80 bg-sand/90 backdrop-blur">
      <div className="kente h-1" aria-hidden />
      <div className="container flex h-16 items-center gap-4">
        <Link href="/" aria-label="LCFG" className="shrink-0">
          <Logo />
        </Link>

        <nav className="ml-4 hidden items-center gap-1 lg:flex" aria-label="Principal">
          <Link href="/marche" className="btn-ghost text-sm">
            {t('market')}
          </Link>
          {SOON.map((k) => (
            <span key={k} className="hidden items-center gap-1.5 whitespace-nowrap px-2.5 text-sm text-ink-400 2xl:flex" aria-disabled>
              {t(k)}
              <span className="badge bg-gold-50 px-1.5 text-[10px] text-gold-700">{t('soon')}</span>
            </span>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <Suspense>
            <LanguageSwitcher />
          </Suspense>
          {user ? (
            <details className="relative">
              <summary className="btn-secondary btn-sm cursor-pointer list-none" aria-label={t('menu')}>
                <span className="grid h-6 w-6 place-items-center rounded-full bg-ink-800 text-[11px] font-bold uppercase text-white">
                  {(user.user_metadata?.full_name as string | undefined)?.[0] ?? user.email?.[0] ?? '?'}
                </span>
                <span className="hidden sm:inline">{t('account')}</span>
              </summary>
              <div className="card absolute right-0 mt-2 w-56 overflow-hidden p-1.5 text-sm">
                <Link href="/compte" className="block rounded-lg px-3 py-2 hover:bg-ink-50">{t('account')}</Link>
                <Link href="/commandes" className="block rounded-lg px-3 py-2 hover:bg-ink-50">{t('myOrders')}</Link>
                <Link href="/vendeur" className="block rounded-lg px-3 py-2 hover:bg-ink-50">{t('sellerSpace')}</Link>
                {roles.length > 0 ? (
                  <Link href="/admin" className="block rounded-lg px-3 py-2 hover:bg-ink-50">{t('admin')}</Link>
                ) : null}
                <form action={signOut}>
                  <button className="block w-full rounded-lg px-3 py-2 text-left text-red-700 hover:bg-red-50">{t('logout')}</button>
                </form>
              </div>
            </details>
          ) : (
            <Link href="/connexion" className="btn-ghost btn-sm hidden whitespace-nowrap sm:inline-flex">
              {t('login')}
            </Link>
          )}
          {user ? (
            <Link href="/marche/publier" className="btn-gold btn-sm whitespace-nowrap">{t('sell')}</Link>
          ) : (
            <>
              <Link href="/connexion" className="btn-gold btn-sm whitespace-nowrap sm:hidden">{t('login')}</Link>
              <Link href="/inscription" className="btn-gold btn-sm hidden whitespace-nowrap sm:inline-flex">{t('signup')}</Link>
            </>
          )}
        </div>
      </div>
      {/* Mobile module bar */}
      <nav className="container flex gap-2 overflow-x-auto pb-3 2xl:hidden" aria-label="Modules">
        <Link href="/marche" className="badge shrink-0 bg-ink-800 px-3 py-1.5 text-white">{t('market')}</Link>
        {SOON.map((k) => (
          <span key={k} className="badge shrink-0 bg-white px-3 py-1.5 text-ink-400 ring-1 ring-ink-100">
            {t(k)} · {t('soon')}
          </span>
        ))}
      </nav>
    </header>
  );
}

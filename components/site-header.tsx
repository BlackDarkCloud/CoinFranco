import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getUser } from '@/lib/supabase/server';
import { getMyRoles } from '@/lib/data/catalog';
import { getAdminCounts, getSellerSnapshot } from '@/lib/data/seller';
import { signOut } from '@/lib/actions/auth';
import { Logo } from './logo';
import { LanguageSwitcher } from './language-switcher';

const SOON = ['food', 'directory', 'community', 'jobs', 'events', 'housing'] as const;

export async function SiteHeader() {
  const t = await getTranslations('nav');
  const user = await getUser();
  const [roles, snap] = user ? await Promise.all([getMyRoles(), getSellerSnapshot()]) : [[], null];
  const counts = roles.length ? await getAdminCounts() : { applications: 0, products: 0 };
  const adminBadge = counts.applications + counts.products;

  const sellerLink: [string, string] =
    snap?.stage === 'active' ? ['/vendeur', t('sellerSpace')]
    : snap?.stage === 'setup' ? ['/vendeur/configuration', t('finishSetup')]
    : snap && ['draft', 'submitted', 'changes_requested', 'rejected', 'suspended'].includes(snap.stage) ? ['/vendeur/candidature', t('myApplication')]
    : ['/vendre', t('becomeSeller')];

  return (
    <header className="sticky top-0 z-40 border-b border-ink-100 bg-white/95 backdrop-blur">
      <div className="kente h-1" aria-hidden />
      <div className="container flex h-16 items-center gap-4">
        <Link href="/" aria-label="LCFG" className="shrink-0">
          <Logo className="h-9 sm:h-10" />
        </Link>

        <nav className="ml-6 hidden items-center gap-1 lg:flex" aria-label="Principal">
          <Link href={{ pathname: '/marche', query: { type: 'product' } }} className="btn-ghost text-sm">{t('products')}</Link>
          <Link href={{ pathname: '/marche', query: { type: 'service' } }} className="btn-ghost text-sm">{t('services')}</Link>
          <Link href="/vendre" className="btn-ghost text-sm">{t('sell')}</Link>
          <span className="mx-2 h-5 w-px bg-ink-100" aria-hidden />
          <span className="hidden items-center gap-1.5 whitespace-nowrap px-2 text-sm text-ink-400 xl:flex" aria-disabled>
            {t('food')}, {t('directory')}, {t('jobs')}…
            <span className="badge bg-gold-100 px-1.5 text-[10px] text-gold-800">{t('soon')}</span>
          </span>
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <Suspense>
            <LanguageSwitcher />
          </Suspense>
          {user ? (
            <details className="relative">
              <summary className="btn-secondary btn-sm cursor-pointer list-none" aria-label={t('menu')}>
                <span className="grid h-6 w-6 place-items-center rounded-full bg-ink-950 text-[11px] font-bold uppercase text-gold-400">
                  {(user.user_metadata?.full_name as string | undefined)?.[0] ?? user.email?.[0] ?? '?'}
                </span>
                <span className="hidden sm:inline">{t('account')}</span>
                {adminBadge > 0 ? <span className="badge bg-ruby-600 px-1.5 py-0 text-[11px] text-white">{adminBadge}</span> : null}
              </summary>
              <div className="card absolute right-0 mt-2 w-60 overflow-hidden p-1.5 text-sm">
                <Link href="/compte" className="block rounded-lg px-3 py-2 hover:bg-ink-50">{t('account')}</Link>
                <Link href="/commandes" className="block rounded-lg px-3 py-2 hover:bg-ink-50">{t('myOrders')}</Link>
                <Link href={sellerLink[0]} className="block rounded-lg px-3 py-2 font-semibold hover:bg-gold-50">{sellerLink[1]}</Link>
                {roles.length > 0 ? (
                  <Link href="/admin" className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-ink-50">
                    {t('admin')}
                    {adminBadge > 0 ? <span className="badge bg-ruby-600 px-1.5 py-0 text-[11px] text-white">{adminBadge}</span> : null}
                  </Link>
                ) : null}
                <form action={signOut}>
                  <button className="block w-full rounded-lg px-3 py-2 text-left text-ruby-700 hover:bg-ruby-50">{t('logout')}</button>
                </form>
              </div>
            </details>
          ) : (
            <>
              <Link href="/connexion" className="btn-ghost btn-sm whitespace-nowrap">{t('login')}</Link>
              <Link href="/inscription" className="btn-primary btn-sm hidden whitespace-nowrap sm:inline-flex">{t('signup')}</Link>
            </>
          )}
          {snap?.stage !== 'active' ? (
            <Link href={user ? sellerLink[0] : '/vendre'} className="btn-gold btn-sm whitespace-nowrap">{t('sell')}</Link>
          ) : (
            <Link href="/marche/publier" className="btn-gold btn-sm whitespace-nowrap">{t('publish')}</Link>
          )}
        </div>
      </div>
      {/* Mobile module bar */}
      <nav className="container flex gap-2 overflow-x-auto pb-3 lg:hidden" aria-label="Modules">
        <Link href={{ pathname: '/marche', query: { type: 'product' } }} className="badge shrink-0 bg-ink-950 px-3 py-1.5 text-white">{t('products')}</Link>
        <Link href={{ pathname: '/marche', query: { type: 'service' } }} className="badge shrink-0 bg-leaf-700 px-3 py-1.5 text-white">{t('services')}</Link>
        {SOON.slice(0, 4).map((k) => (
          <span key={k} className="badge shrink-0 bg-white px-3 py-1.5 text-ink-400 ring-1 ring-ink-100">{t(k)} · {t('soon')}</span>
        ))}
      </nav>
    </header>
  );
}

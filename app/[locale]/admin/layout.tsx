import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getMyRoles } from '@/lib/data/catalog';
import { getAdminCounts } from '@/lib/data/seller';
import { Alert } from '@/components/ui';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const roles = await getMyRoles();
  const t = await getTranslations('admin');
  if (roles.length === 0) {
    return (
      <div className="container max-w-xl py-16">
        <Alert>{t('forbidden')}</Alert>
      </div>
    );
  }
  const counts = await getAdminCounts();
  const items: [string, string, number][] = [
    ['/admin', t('overview'), 0],
    ['/admin/candidatures', t('applications'), counts.applications],
    ['/admin/produits', t('listings'), counts.products],
    ['/admin/vendeurs', t('sellers'), 0],
    ['/admin/commissions', t('commissions'), 0]
  ];
  return (
    <div className="container py-10">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-semibold">{t('title')}</h1>
        <nav className="mt-4 flex flex-wrap gap-2" aria-label="Admin">
          {items.map(([href, label, n]) => (
            <Link key={href} href={href} className="btn-secondary btn-sm">
              {label}
              {n > 0 ? <span className="badge bg-ruby-600 px-1.5 py-0 text-[11px] text-white">{n}</span> : null}
            </Link>
          ))}
        </nav>
      </div>
      {children}
    </div>
  );
}

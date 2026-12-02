import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getMyRoles } from '@/lib/data/catalog';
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
  return (
    <div className="container py-10">
      <div className="mb-8 flex flex-wrap items-center gap-2">
        <h1 className="mr-4 font-display text-3xl font-semibold">{t('title')}</h1>
        <Link href="/admin" className="btn-secondary btn-sm">{t('overview')}</Link>
        <Link href="/admin/commissions" className="btn-secondary btn-sm">{t('commissions')}</Link>
      </div>
      {children}
    </div>
  );
}

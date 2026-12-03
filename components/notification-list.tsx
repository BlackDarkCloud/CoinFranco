import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { markNotificationsRead } from '@/lib/actions/seller';

type Item = { id: string; kind: string; data: Record<string, string> };

const HREF: Record<string, string> = {
  seller_approved: '/vendeur/configuration',
  seller_changes: '/vendeur/candidature',
  seller_rejected: '/vendeur/candidature',
  product_approved: '/vendeur',
  product_rejected: '/vendeur',
  product_removed: '/vendeur',
  service_request: '/vendeur/demandes'
};

export async function NotificationList({ items }: { items: Item[] }) {
  if (!items.length) return null;
  const t = await getTranslations('notifications');
  return (
    <div className="card mb-8 overflow-hidden">
      <div className="kente h-1" aria-hidden />
      <div className="flex items-center justify-between px-5 pt-4">
        <h2 className="font-semibold">{t('title')} <span className="badge ml-1 bg-ruby-600 text-white">{items.length}</span></h2>
        <form action={markNotificationsRead}>
          <button className="text-xs font-semibold text-ink-500 hover:text-ink-900">{t('markRead')}</button>
        </form>
      </div>
      <ul className="divide-y divide-ink-100 px-5 pb-2">
        {items.map((n) => (
          <li key={n.id} className="py-3 text-sm">
            <Link href={HREF[n.kind] ?? '/compte'} className="block hover:underline">
              {t(n.kind as 'seller_approved', { title: n.data.title ?? '', note: n.data.note ?? '' })}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

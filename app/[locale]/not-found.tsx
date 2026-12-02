import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

export default function NotFound() {
  const t = useTranslations('nav');
  return (
    <div className="container flex flex-col items-center gap-6 py-24 text-center">
      <div className="kente h-1.5 w-20 rounded-full" aria-hidden />
      <h1 className="font-display text-5xl font-semibold">404</h1>
      <Link href="/" className="btn-primary">{t('home')}</Link>
    </div>
  );
}

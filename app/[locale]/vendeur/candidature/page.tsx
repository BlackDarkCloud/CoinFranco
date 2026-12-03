import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { createClient, getUser } from '@/lib/supabase/server';
import { getCities } from '@/lib/data/catalog';
import { getSellerSnapshot } from '@/lib/data/seller';
import { ApplicationForm } from '@/components/application-form';
import { Alert, PageHeader } from '@/components/ui';

export default async function ApplicationPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getUser();
  if (!user) redirect(`/${locale}/connexion?next=/${locale}/vendeur/candidature`);
  const t = await getTranslations('seller');
  const snap = await getSellerSnapshot();
  if (snap?.stage === 'active') redirect(`/${locale}/vendeur`);
  if (snap?.stage === 'setup') redirect(`/${locale}/vendeur/configuration`);

  const supabase = await createClient();
  const { data: otp } = await supabase.from('platform_settings').select('value').eq('key', 'require_phone_otp').maybeSingle();
  const cities = await getCities();

  const status = snap?.stage;
  return (
    <div className="container max-w-3xl py-10">
      <PageHeader title={t('applyTitle')} subtitle={t('applySubtitle')} />
      {status === 'submitted' ? (
        <div className="card overflow-hidden">
          <div className="kente h-1.5" aria-hidden />
          <div className="space-y-3 p-8 text-center">
            <p className="font-display text-2xl font-semibold">{t('underReviewTitle')}</p>
            <p className="mx-auto max-w-md text-ink-600">{t('underReviewText')}</p>
            <Link href="/marche" className="btn-secondary mt-2">{t('browseMeanwhile')}</Link>
          </div>
        </div>
      ) : status === 'rejected' ? (
        <div className="space-y-4">
          <Alert>{t('rejectedText')}{snap?.application?.review_note ? <> <strong>{snap.application.review_note}</strong></> : null}</Alert>
        </div>
      ) : status === 'suspended' ? (
        <Alert>{t('suspendedText')}</Alert>
      ) : (
        <ApplicationForm
          userId={user.id}
          app={snap?.application ?? null}
          cities={cities}
          emailVerified={!!user.email_confirmed_at}
          phoneVerified={!!user.phone_confirmed_at}
          requirePhoneOtp={String(otp?.value) === '1'}
        />
      )}
    </div>
  );
}

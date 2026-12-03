import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { AuthShell } from '@/components/auth-shell';
import { ActionForm } from '@/components/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Field } from '@/components/ui';
import { signUp } from '@/lib/actions/auth';

export default async function SignupPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ role?: string }> }) {
  const { locale } = await params;
  const { role } = await searchParams;
  const seller = role === 'seller';
  setRequestLocale(locale);
  const t = await getTranslations('auth');

  return (
    <AuthShell
      title={seller ? t('signupSellerTitle') : t('signupTitle')}
      subtitle={seller ? t('signupSellerSubtitle') : t('signupSubtitle')}
      footer={
        <>
          {t('haveAccount')}{' '}
          <Link href={seller ? '/connexion?next=/vendeur/candidature' : '/connexion'} className="font-semibold text-ink-800 underline-offset-4 hover:underline">
            {t('loginButton')}
          </Link>
        </>
      }
    >
      <ActionForm action={signUp}>
        <input type="hidden" name="role" value={seller ? 'seller' : 'buyer'} />
        <Field label={t('fullName')} htmlFor="fullName">
          <input id="fullName" name="fullName" autoComplete="name" required minLength={2} maxLength={120} className="input" />
        </Field>
        <Field label={t('email')} htmlFor="email">
          <input id="email" name="email" type="email" autoComplete="email" required className="input" />
        </Field>
        <Field label={t('password')} htmlFor="password" hint={t('passwordHint')}>
          <input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} className="input" />
        </Field>
        <SubmitButton>{t('signupButton')}</SubmitButton>
        <p className="text-center text-xs text-ink-400">{t('terms')}</p>
      </ActionForm>
    </AuthShell>
  );
}

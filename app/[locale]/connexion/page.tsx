import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { AuthShell } from '@/components/auth-shell';
import { ActionForm } from '@/components/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Field } from '@/components/ui';
import { signIn } from '@/lib/actions/auth';

export default async function LoginPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next } = await searchParams;
  const t = await getTranslations('auth');

  return (
    <AuthShell
      title={t('loginTitle')}
      subtitle={t('loginSubtitle')}
      footer={
        <>
          {t('noAccount')}{' '}
          <Link href="/inscription" className="font-semibold text-ink-800 underline-offset-4 hover:underline">
            {t('signupButton')}
          </Link>
        </>
      }
    >
      <ActionForm action={signIn}>
        <input type="hidden" name="next" value={next ?? ''} />
        <Field label={t('email')} htmlFor="email">
          <input id="email" name="email" type="email" autoComplete="email" required className="input" />
        </Field>
        <Field label={t('password')} htmlFor="password">
          <input id="password" name="password" type="password" autoComplete="current-password" required minLength={8} className="input" />
        </Field>
        <div className="text-right text-sm">
          <Link href="/mot-de-passe-oublie" className="text-ink-500 hover:text-ink-800">{t('forgot')}</Link>
        </div>
        <SubmitButton>{t('loginButton')}</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}

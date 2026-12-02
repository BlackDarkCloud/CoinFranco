import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthShell } from '@/components/auth-shell';
import { ActionForm } from '@/components/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Field } from '@/components/ui';
import { requestPasswordReset } from '@/lib/actions/auth';

export default async function ForgotPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');
  return (
    <AuthShell title={t('forgotTitle')} subtitle={t('forgotText')}>
      <ActionForm action={requestPasswordReset}>
        <Field label={t('email')} htmlFor="email">
          <input id="email" name="email" type="email" autoComplete="email" required className="input" />
        </Field>
        <SubmitButton>{t('sendLink')}</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}

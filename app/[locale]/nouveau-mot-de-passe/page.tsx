import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthShell } from '@/components/auth-shell';
import { ActionForm } from '@/components/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Field } from '@/components/ui';
import { updatePassword } from '@/lib/actions/auth';

export default async function NewPasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');
  return (
    <AuthShell title={t('newPasswordTitle')}>
      <ActionForm action={updatePassword}>
        <Field label={t('password')} htmlFor="password" hint={t('passwordHint')}>
          <input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} className="input" />
        </Field>
        <SubmitButton>{t('updatePassword')}</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}

import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { createClient, getUser } from '@/lib/supabase/server';
import { getSellerSnapshot } from '@/lib/data/seller';
import { ActionForm } from '@/components/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Field, PageHeader, Alert } from '@/components/ui';
import { saveSellerSetup } from '@/lib/actions/seller';

export default async function SetupPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await getUser();
  if (!user) redirect(`/${locale}/connexion`);
  const snap = await getSellerSnapshot();
  if (!snap || !['setup', 'active'].includes(snap.stage)) redirect(`/${locale}/vendeur/candidature`);
  const t = await getTranslations('seller');
  const supabase = await createClient();
  const { data: payout } = await supabase.from('seller_payout_accounts').select('method, provider, account_name, account_number, status').eq('user_id', user.id).maybeSingle();
  const defaultName = snap.displayName ?? snap.application?.business_name ?? snap.application?.full_legal_name ?? '';

  return (
    <div className="container max-w-2xl py-10">
      <PageHeader title={t('setupTitle')} subtitle={t('setupSubtitle')} />
      {snap.stage === 'setup' ? <div className="mb-6"><Alert kind="success">{t('approvedBanner')}</Alert></div> : null}
      <ActionForm action={saveSellerSetup} className="card space-y-5 p-6 sm:p-8">
        <Field label={t('displayName')} htmlFor="display_name" hint={t('displayNameHint')}>
          <input id="display_name" name="display_name" required minLength={2} maxLength={80} defaultValue={defaultName} className="input" />
        </Field>
        <fieldset>
          <legend className="label">{t('payoutMethod')}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['momo', 'bank'] as const).map((m) => (
              <label key={m} className="cursor-pointer">
                <input type="radio" name="method" value={m} defaultChecked={(payout?.method ?? 'momo') === m} className="peer sr-only" />
                <span className="flex min-h-12 items-center justify-center rounded-xl border border-ink-200 bg-white text-sm font-semibold text-ink-600 peer-checked:border-ink-950 peer-checked:bg-ink-950 peer-checked:text-white">
                  {t(`method.${m}`)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field label={t('provider')} htmlFor="provider" hint={t('providerHint')}>
          <input id="provider" name="provider" required maxLength={60} defaultValue={payout?.provider ?? ''} placeholder="MTN MoMo / Telecel Cash / GCB Bank…" className="input" />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('accountName')} htmlFor="account_name" hint={t('accountNameHint')}>
            <input id="account_name" name="account_name" required maxLength={120} defaultValue={payout?.account_name ?? ''} className="input" />
          </Field>
          <Field label={t('accountNumber')} htmlFor="account_number">
            <input id="account_number" name="account_number" required inputMode="numeric" pattern="[0-9 ]{8,24}" defaultValue={payout?.account_number ?? ''} className="input" />
          </Field>
        </div>
        <div className="rounded-xl bg-ink-50 p-4 text-sm text-ink-600">
          <p>{t('payoutExplain')}</p>
          {payout ? <p className="mt-2 font-semibold">{t('payoutStatus')}: {t(`payoutStatuses.${payout.status as 'unverified'}`)}</p> : null}
        </div>
        <SubmitButton className="btn-gold btn-lg">{t('finishSetup')}</SubmitButton>
      </ActionForm>
    </div>
  );
}

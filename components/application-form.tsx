'use client';
import { useActionState, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import { saveApplication, sendPhoneCode, verifyPhoneCode } from '@/lib/actions/seller';
import type { Application } from '@/lib/data/seller';
import { Alert, Field } from './ui';
import { SubmitButton } from './submit-button';

type City = { id: number; name: string };

const MAX_BYTES = 6 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

/** One document upload: goes straight to the private "kyc-documents" bucket, then its path is saved with the form. */
function DocUpload({ userId, name, label, hint, initial, required }: {
  userId: string; name: string; label: string; hint?: string; initial: string | null; required?: boolean;
}) {
  const t = useTranslations('seller');
  const [path, setPath] = useState(initial ?? '');
  const [state, setState] = useState<'idle' | 'uploading' | 'error'>('idle');
  const [msg, setMsg] = useState('');

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!TYPES.includes(file.type)) { setState('error'); setMsg(t('docType')); return; }
    if (file.size > MAX_BYTES) { setState('error'); setMsg(t('docSize')); return; }
    setState('uploading'); setMsg('');
    const ext = file.type === 'application/pdf' ? 'pdf' : file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const newPath = `${userId}/${name}-${crypto.randomUUID()}.${ext}`;
    const { error } = await createClient().storage.from('kyc-documents').upload(newPath, file, { contentType: file.type });
    if (error) { setState('error'); setMsg(t('docFailed')); return; }
    setPath(newPath); setState('idle');
  }

  return (
    <div>
      <span className="label">{label}{required ? <span className="text-ruby-600"> *</span> : null}</span>
      <input type="hidden" name={name} value={path} />
      <label className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-4 text-center text-sm transition
        ${path ? 'border-leaf-500 bg-leaf-50 text-leaf-700' : 'border-ink-200 bg-white text-ink-500 hover:border-ink-400'}`}>
        {state === 'uploading' ? <span>{t('uploading')}</span> : path ? <span className="font-semibold">✓ {t('uploaded')} — {t('replace')}</span> : <span className="font-semibold">{t('chooseFile')}</span>}
        <span className="text-xs text-ink-400">{hint ?? t('docHint')}</span>
        <input type="file" accept={TYPES.join(',')} className="sr-only" onChange={onChange} />
      </label>
      {state === 'error' ? <p className="mt-1 text-xs text-ruby-600">{msg}</p> : null}
    </div>
  );
}

function PhoneVerify({ initialPhone, verified, requireOtp }: { initialPhone: string; verified: boolean; requireOtp: boolean }) {
  const t = useTranslations('seller');
  const tc = useTranslations('common');
  const tErr = useTranslations('errors');
  const [phone, setPhone] = useState(initialPhone);
  const [sendState, sendAction] = useActionState(sendPhoneCode, undefined);
  const [verifyState, verifyAction] = useActionState(verifyPhoneCode, undefined);
  const isVerified = verified || verifyState?.ok === 'seller.phoneVerified';
  return (
    <div className="space-y-3">
      <Field label={t('phone')} htmlFor="phone" hint={requireOtp ? t('phoneRequiredHint') : t('phoneOptionalHint')}>
        <div className="flex gap-2">
          <input id="phone" name="phone" type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+233 24 000 0000" className="input" autoComplete="tel" />
          {isVerified ? (
            <span className="badge shrink-0 self-center bg-leaf-50 text-leaf-700">✓ {t('verified')}</span>
          ) : null}
        </div>
      </Field>
      {!isVerified ? (
        <div className="rounded-xl bg-ink-50 p-4">
          <form action={sendAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="phone" value={phone} />
            <SubmitButton className="btn-secondary btn-sm">{t('sendCode')}</SubmitButton>
            {sendState?.ok ? <span className="text-xs text-leaf-700">{t('codeSent')}</span> : null}
            {sendState?.error ? <span className="text-xs text-ruby-600">{tErr(sendState.error as 'generic')}</span> : null}
          </form>
          <form action={verifyAction} className="mt-3 flex flex-wrap items-end gap-2">
            <input type="hidden" name="phone" value={phone} />
            <input name="token" inputMode="numeric" pattern="[0-9]*" maxLength={8} placeholder={t('codePlaceholder')} aria-label={t('codePlaceholder')} className="input max-w-40" />
            <SubmitButton className="btn-primary btn-sm">{tc('confirm')}</SubmitButton>
            {verifyState?.error ? <span className="text-xs text-ruby-600">{tErr(verifyState.error as 'generic')}</span> : null}
          </form>
        </div>
      ) : null}
    </div>
  );
}

export function ApplicationForm({
  userId, app, cities, emailVerified, phoneVerified, requirePhoneOtp
}: {
  userId: string; app: Application | null; cities: City[]; emailVerified: boolean; phoneVerified: boolean; requirePhoneOtp: boolean;
}) {
  const t = useTranslations('seller');
  const tc = useTranslations('common');
  const tErr = useTranslations('errors');
  const [state, action] = useActionState(saveApplication, undefined);
  const [idType, setIdType] = useState(app?.id_type ?? 'ghana_card');
  const needsBack = idType !== 'passport' && idType !== 'residence_permit';

  return (
    <div className="space-y-6">
      {app?.status === 'changes_requested' && app.review_note ? (
        <Alert kind="info"><strong>{t('changesRequested')}</strong> {app.review_note}</Alert>
      ) : null}

      <section className="card space-y-4 p-6">
        <h2 className="font-display text-xl font-semibold">1 · {t('stepVerify')}</h2>
        <div className="flex items-center justify-between rounded-xl bg-ink-50 px-4 py-3 text-sm">
          <span>{t('email')}</span>
          {emailVerified ? <span className="badge bg-leaf-50 text-leaf-700">✓ {t('verified')}</span> : <span className="badge bg-gold-100 text-gold-800">{t('notVerified')}</span>}
        </div>
        {!emailVerified ? <Alert kind="info">{t('emailPending')}</Alert> : null}
      </section>

      <form action={action} className="space-y-6">
        <section className="card space-y-5 p-6">
          <h2 className="font-display text-xl font-semibold">2 · {t('stepAbout')}</h2>
          <fieldset>
            <legend className="label">{t('sellerKind')}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {(['products', 'services', 'both'] as const).map((k) => (
                <label key={k} className="cursor-pointer">
                  <input type="radio" name="seller_kind" value={k} defaultChecked={(app?.seller_kind ?? 'products') === k} className="peer sr-only" />
                  <span className="flex min-h-12 items-center justify-center rounded-xl border border-ink-200 bg-white px-3 text-center text-sm font-semibold text-ink-600 transition peer-checked:border-ink-950 peer-checked:bg-ink-950 peer-checked:text-white">
                    {t(`kind.${k}`)}
                  </span>
                </label>
              ))}
            </div>
            <p className="hint">{t('noFoodNote')}</p>
          </fieldset>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('legalName')} htmlFor="full_legal_name" hint={t('legalNameHint')}>
              <input id="full_legal_name" name="full_legal_name" required maxLength={120} defaultValue={app?.full_legal_name ?? ''} className="input" autoComplete="name" />
            </Field>
            <Field label={t('profession')} htmlFor="profession">
              <input id="profession" name="profession" required maxLength={120} defaultValue={app?.profession ?? ''} className="input" />
            </Field>
            <Field label={t('businessName')} htmlFor="business_name" optional={tc('optional')}>
              <input id="business_name" name="business_name" maxLength={120} defaultValue={app?.business_name ?? ''} className="input" />
            </Field>
            <Field label={t('whatsapp')} htmlFor="whatsapp" optional={tc('optional')}>
              <input id="whatsapp" name="whatsapp" type="tel" defaultValue={app?.whatsapp ?? ''} placeholder="+233…" className="input" />
            </Field>
            <Field label={t('country')} htmlFor="country_of_origin" hint={t('countryHint')}>
              <input id="country_of_origin" name="country_of_origin" required maxLength={60} defaultValue={app?.country_of_origin ?? ''} className="input" />
            </Field>
            <Field label={t('region')} htmlFor="region_of_origin" optional={tc('optional')}>
              <input id="region_of_origin" name="region_of_origin" maxLength={80} defaultValue={app?.region_of_origin ?? ''} className="input" />
            </Field>
            <Field label={t('city')} htmlFor="city_id">
              <select id="city_id" name="city_id" required defaultValue={app?.city_id ?? ''} className="input">
                <option value="" disabled>—</option>
                {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label={t('address')} htmlFor="address" hint={t('addressHint')}>
              <input id="address" name="address" required maxLength={300} defaultValue={app?.address ?? ''} className="input" autoComplete="street-address" />
            </Field>
          </div>
          <Field label={t('about')} htmlFor="about" optional={tc('optional')}>
            <textarea id="about" name="about" rows={4} maxLength={1500} defaultValue={app?.about ?? ''} className="input" />
          </Field>
        </section>

        <section className="card space-y-5 p-6">
          <h2 className="font-display text-xl font-semibold">3 · {t('stepPhone')}</h2>
          <PhoneVerify initialPhone={app?.phone ?? ''} verified={phoneVerified} requireOtp={requirePhoneOtp} />
        </section>

        <section className="card space-y-5 p-6">
          <h2 className="font-display text-xl font-semibold">4 · {t('stepIdentity')}</h2>
          <p className="text-sm text-ink-500">{t('identityNote')}</p>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('idType')} htmlFor="id_type">
              <select id="id_type" name="id_type" value={idType} onChange={(e) => setIdType(e.target.value)} className="input">
                {(['ghana_card', 'passport', 'voters_id', 'drivers_license', 'residence_permit'] as const).map((k) => (
                  <option key={k} value={k}>{t(`idTypes.${k}`)}</option>
                ))}
              </select>
            </Field>
            <Field label={t('idNumber')} htmlFor="id_number">
              <input id="id_number" name="id_number" required maxLength={40} defaultValue={app?.id_number ?? ''} className="input" autoComplete="off" />
            </Field>
          </div>
          <div className="grid gap-5 sm:grid-cols-3">
            <DocUpload userId={userId} name="id_front_path" label={t('idFront')} initial={app?.id_front_path ?? null} required />
            {needsBack ? <DocUpload userId={userId} name="id_back_path" label={t('idBack')} initial={app?.id_back_path ?? null} required /> : <input type="hidden" name="id_back_path" value="" />}
            <DocUpload userId={userId} name="selfie_path" label={t('selfie')} hint={t('selfieHint')} initial={app?.selfie_path ?? null} required />
          </div>
        </section>

        <div className="flex flex-col gap-3 sm:flex-row">
          {state?.error ? <div className="sm:basis-full"><Alert>{tErr(state.error as 'generic')}</Alert></div> : null}
          {state?.ok ? <div className="sm:basis-full"><Alert kind="success">{t('draftSaved')}</Alert></div> : null}
          <SubmitButton className="btn-secondary" name="intent" value="save">{t('saveDraft')}</SubmitButton>
          <SubmitButton className="btn-gold btn-lg" name="intent" value="submit" pendingText={t('submitting')}>{t('submitApplication')}</SubmitButton>
        </div>
        <p className="text-xs text-ink-400">{t('privacyNote')}</p>
      </form>
    </div>
  );
}

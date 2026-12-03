import { notFound } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getMyRoles, hasRole } from '@/lib/data/catalog';
import { Alert } from '@/components/ui';
import { reviewApplication } from '@/lib/actions/admin';
import { SubmitButton } from '@/components/submit-button';

async function signed(path: string | null) {
  if (!path) return null;
  const { data } = await createServiceClient().storage.from('kyc-documents').createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}

export default async function ApplicationDetail({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ e?: string }> }) {
  const { locale, id } = await params;
  const { e } = await searchParams;
  setRequestLocale(locale);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const roles = await getMyRoles();
  const t = await getTranslations('admin');
  const ts = await getTranslations('seller');
  const tErr = await getTranslations('errors');
  const format = await getFormatter();
  if (!hasRole(roles, 'business_verifier')) return <Alert>{t('forbidden')}</Alert>;

  const supabase = await createClient();
  const { data: a } = await supabase.from('seller_applications').select('*, cities(name)').eq('id', id).maybeSingle();
  if (!a) notFound();

  const svc = createServiceClient();
  const [{ data: authUser }, front, back, selfie, { count: otherSales }] = await Promise.all([
    svc.auth.admin.getUserById(a.user_id),
    signed(a.id_front_path), signed(a.id_back_path), signed(a.selfie_path),
    supabase.from('orders').select('id', { count: 'exact', head: true }).eq('seller_id', a.user_id)
  ]);
  const u = authUser.user;
  const docs: [string, string | null, string | null][] = [[ts('idFront'), front, a.id_front_path], [ts('idBack'), back, a.id_back_path], [ts('selfie'), selfie, a.selfie_path]];
  const row = (k: string, v: React.ReactNode) => (
    <div className="flex justify-between gap-6 border-b border-ink-50 py-2 text-sm"><dt className="text-ink-500">{k}</dt><dd className="text-right font-medium">{v || '—'}</dd></div>
  );
  const pending = a.status === 'submitted';

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-6">
        {e ? <Alert>{tErr(e as 'generic')}</Alert> : null}
        <section className="card p-6">
          <h2 className="font-display text-2xl font-semibold">{a.full_legal_name}</h2>
          <dl className="mt-4">
            {row(ts('sellerKind'), ts(`kind.${a.seller_kind as 'both'}`))}
            {row(ts('profession'), a.profession)}
            {row(ts('businessName'), a.business_name)}
            {row(ts('country'), a.country_of_origin)}
            {row(ts('region'), a.region_of_origin)}
            {row(ts('city'), a.cities?.name)}
            {row(ts('address'), a.address)}
            {row(ts('about'), a.about)}
          </dl>
        </section>
        <section className="card p-6">
          <h3 className="font-semibold">{t('verification')}</h3>
          <dl className="mt-3">
            {row('E-mail', <>{u?.email} {u?.email_confirmed_at ? <span className="badge bg-leaf-50 text-leaf-700">✓ {ts('verified')}</span> : <span className="badge bg-ruby-50 text-ruby-700">{ts('notVerified')}</span>}</>)}
            {row(ts('phone'), <>{a.phone} {u?.phone_confirmed_at ? <span className="badge bg-leaf-50 text-leaf-700">✓ {ts('verified')}</span> : <span className="badge bg-gold-100 text-gold-800">{t('phoneNotOtp')}</span>}</>)}
            {row('WhatsApp', a.whatsapp)}
            {row(ts('idType'), ts(`idTypes.${a.id_type as 'ghana_card'}`))}
            {row(ts('idNumber'), a.id_number)}
            {row(t('submittedAt'), a.submitted_at ? format.dateTime(new Date(a.submitted_at), { dateStyle: 'medium', timeStyle: 'short' }) : '')}
          </dl>
          {(otherSales ?? 0) > 0 ? <p className="mt-3 text-xs text-ink-400">{t('hasOrders')}</p> : null}
        </section>
        <section className="card p-6">
          <h3 className="mb-4 font-semibold">{t('documents')}</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            {docs.map(([label, url, p]) => p ? (
              <div key={label}>
                <p className="mb-1.5 text-xs font-semibold text-ink-500">{label}</p>
                {url && !p.endsWith('.pdf') ? (
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={label} className="aspect-[4/3] w-full rounded-xl border border-ink-100 bg-ink-50 object-contain" />
                  </a>
                ) : url ? <a href={url} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">PDF</a> : <span className="text-xs text-ruby-600">—</span>}
              </div>
            ) : null)}
          </div>
          <p className="mt-3 text-xs text-ink-400">{t('docsExpire')}</p>
        </section>
      </div>

      <aside className="lg:sticky lg:top-28 lg:self-start">
        <form action={reviewApplication} className="card space-y-4 p-6">
          <h3 className="font-semibold">{t('decision')}</h3>
          <input type="hidden" name="id" value={a.id} />
          {pending ? (
            <>
              <div>
                <label htmlFor="note" className="label">{t('note')}</label>
                <textarea id="note" name="note" rows={4} maxLength={1000} className="input" placeholder={t('notePlaceholder')} />
                <p className="hint">{t('noteHint')}</p>
              </div>
              <SubmitButton className="btn-leaf w-full" name="decision" value="approve">{t('approve')}</SubmitButton>
              <SubmitButton className="btn-secondary w-full" name="decision" value="changes">{t('requestChanges')}</SubmitButton>
              <SubmitButton className="btn-danger w-full" name="decision" value="reject" confirmText={t('confirmReject')}>{t('reject')}</SubmitButton>
            </>
          ) : (
            <div className="text-sm text-ink-600">
              <p><span className="badge bg-ink-100 text-ink-700">{t(`appStatus.${a.status as 'approved'}`)}</span></p>
              {a.review_note ? <p className="mt-3">{a.review_note}</p> : null}
            </div>
          )}
        </form>
      </aside>
    </div>
  );
}

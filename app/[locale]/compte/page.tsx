import { getTranslations, setRequestLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { getCities } from '@/lib/data/catalog';
import { ActionForm } from '@/components/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Field, PageHeader } from '@/components/ui';
import { createBusiness, updateProfile } from '@/lib/actions/account';

export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('account');
  const tc = await getTranslations('common');
  const ta = await getTranslations('auth');

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const [{ data: profile }, { data: contact }, { data: businesses }, cities] = await Promise.all([
    supabase.from('profiles').select('full_name, bio, profession, country_of_origin, city_id, languages').eq('id', user!.id).single(),
    supabase.from('profile_contacts').select('phone').eq('user_id', user!.id).maybeSingle(),
    supabase.from('business_members').select('role, businesses(id, name, kind, verification_status, slug)').eq('user_id', user!.id),
    getCities()
  ]);

  return (
    <div className="container py-10">
      <PageHeader title={t('title')} subtitle={user!.email ?? undefined} />
      <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
        <section className="card p-6 sm:p-8">
          <h2 className="mb-6 text-lg font-semibold">{t('profile')}</h2>
          <ActionForm action={updateProfile}>
            <Field label={ta('fullName')} htmlFor="full_name">
              <input id="full_name" name="full_name" defaultValue={profile?.full_name ?? ''} required minLength={2} maxLength={120} className="input" />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={tc('city')} htmlFor="city_id">
                <select id="city_id" name="city_id" defaultValue={profile?.city_id ?? ''} className="input">
                  <option value="">—</option>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label={t('phone')} htmlFor="phone" hint={t('phoneHint')} optional={tc('optional')}>
                <input id="phone" name="phone" type="tel" defaultValue={contact?.phone ?? ''} placeholder="+233 24 000 0000" className="input" />
              </Field>
              <Field label={t('profession')} htmlFor="profession" optional={tc('optional')}>
                <input id="profession" name="profession" defaultValue={profile?.profession ?? ''} maxLength={120} className="input" />
              </Field>
              <Field label={t('countryOfOrigin')} htmlFor="country_of_origin" optional={tc('optional')}>
                <input id="country_of_origin" name="country_of_origin" defaultValue={profile?.country_of_origin ?? ''} maxLength={60} className="input" />
              </Field>
            </div>
            <Field label={t('languages')} htmlFor="languages" hint={t('languagesHint')}>
              <input id="languages" name="languages" defaultValue={(profile?.languages ?? []).join(', ')} className="input" />
            </Field>
            <Field label={t('bio')} htmlFor="bio" optional={tc('optional')}>
              <textarea id="bio" name="bio" rows={4} defaultValue={profile?.bio ?? ''} maxLength={1000} className="input" />
            </Field>
            <SubmitButton className="btn-primary" pendingText={tc('saving')}>{tc('save')}</SubmitButton>
          </ActionForm>
        </section>

        <section className="space-y-6">
          <div className="card p-6">
            <h2 className="mb-4 text-lg font-semibold">{t('businesses')}</h2>
            {businesses && businesses.length > 0 ? (
              <ul className="divide-y divide-ink-100">
                {businesses.map((m) => {
                  const b = m.businesses as unknown as { id: string; name: string; kind: string; verification_status: string };
                  return (
                    <li key={b.id} className="flex items-center justify-between py-3">
                      <div>
                        <p className="font-medium">{b.name}</p>
                        <p className="text-xs text-ink-400">{m.role}</p>
                      </div>
                      <span className={`badge ${b.verification_status === 'verified' ? 'bg-leaf-50 text-leaf-700' : 'bg-ink-50 text-ink-500'}`}>
                        {t(`verification.${b.verification_status as 'verified'}`)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-ink-500">{t('noBusinesses')}</p>
            )}
          </div>

          <div className="card p-6">
            <h2 className="mb-4 text-lg font-semibold">{t('createBusiness')}</h2>
            <ActionForm action={createBusiness} className="space-y-4">
              <Field label={t('businessName')} htmlFor="b_name">
                <input id="b_name" name="name" required minLength={2} maxLength={120} className="input" />
              </Field>
              <Field label={t('businessKind')} htmlFor="b_kind">
                <select id="b_kind" name="kind" className="input" defaultValue="business">
                  <option value="business">{t('kindBusiness')}</option>
                  <option value="food_vendor">{t('kindFood')}</option>
                  <option value="organization">{t('kindOrg')}</option>
                </select>
              </Field>
              <Field label={tc('city')} htmlFor="b_city">
                <select id="b_city" name="city_id" className="input" defaultValue="">
                  <option value="">—</option>
                  {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t('phone')} htmlFor="b_phone" optional={tc('optional')}>
                  <input id="b_phone" name="phone" type="tel" className="input" />
                </Field>
                <Field label={t('whatsapp')} htmlFor="b_wa" optional={tc('optional')}>
                  <input id="b_wa" name="whatsapp" type="tel" className="input" />
                </Field>
              </div>
              <Field label={t('businessDescription')} htmlFor="b_desc" optional={tc('optional')}>
                <textarea id="b_desc" name="description" rows={3} maxLength={4000} className="input" />
              </Field>
              <SubmitButton className="btn-secondary w-full">{t('createBusiness')}</SubmitButton>
            </ActionForm>
          </div>
        </section>
      </div>
    </div>
  );
}

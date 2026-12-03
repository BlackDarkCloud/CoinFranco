import Image from 'next/image';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import { getMyRoles, hasRole, publicImageUrl } from '@/lib/data/catalog';
import { formatGHS } from '@/lib/money';
import { Alert, EmptyState } from '@/components/ui';
import { SubmitButton } from '@/components/submit-button';
import { moderateProductAction } from '@/lib/actions/admin';

export default async function ModerationPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ s?: string; e?: string }> }) {
  const { locale } = await params;
  const { s, e } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations('admin');
  const tm = await getTranslations('market');
  const tErr = await getTranslations('errors');
  const roles = await getMyRoles();
  if (!hasRole(roles, 'marketplace_moderator')) return <Alert>{t('forbidden')}</Alert>;
  const status = ['pending_review', 'active', 'rejected', 'removed'].includes(s ?? '') ? (s as string) : 'pending_review';

  const supabase = await createClient();
  const { data } = await supabase
    .from('products')
    .select('id, title, description, kind, price_type, price_pesewas, status, created_at, product_images(path, sort_order), profiles!products_seller_id_fkey(full_name), categories(name_fr, name_en)')
    .eq('status', status)
    .order('created_at', { ascending: status === 'pending_review' })
    .limit(60);
  type Row = { id: string; title: string; description: string; kind: string; price_type: string; price_pesewas: number | null; status: string; product_images: { path: string; sort_order: number }[]; profiles: { full_name: string } | null; categories: { name_fr: string; name_en: string } | null };
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div>
      {e ? <div className="mb-4"><Alert>{tErr(e as 'generic')}</Alert></div> : null}
      <div className="mb-5 flex flex-wrap gap-2">
        {(['pending_review', 'active', 'rejected', 'removed'] as const).map((k) => (
          <Link key={k} href={{ pathname: '/admin/produits', query: { s: k } }}
            className={`btn-sm btn ${status === k ? 'bg-ink-950 text-white' : 'bg-white text-ink-600 ring-1 ring-ink-200'}`}>{t(`listingStatus.${k}`)}</Link>
        ))}
      </div>
      {rows.length === 0 ? <EmptyState title={t('noListings')} /> : (
        <ul className="space-y-4">
          {rows.map((p) => {
            const img = [...p.product_images].sort((a, b) => a.sort_order - b.sort_order)[0];
            return (
              <li key={p.id} className="card p-5">
                <div className="flex flex-col gap-4 sm:flex-row">
                  <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-ink-100">
                    {img ? <Image src={publicImageUrl(img.path)} alt="" fill sizes="112px" className="object-cover" /> : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/marche/${p.id}`} className="font-semibold hover:underline">{p.title}</Link>
                      <span className={`badge ${p.kind === 'service' ? 'bg-leaf-700 text-white' : 'bg-ink-100 text-ink-700'}`}>{p.kind === 'service' ? tm('serviceBadge') : tm('productBadge')}</span>
                    </div>
                    <p className="text-sm text-ink-500">
                      {p.price_pesewas === null ? tm('priceQuote') : formatGHS(p.price_pesewas, locale)} · {p.profiles?.full_name} · {p.categories ? (locale === 'en' ? p.categories.name_en : p.categories.name_fr) : ''}
                    </p>
                    <p className="mt-2 line-clamp-3 text-sm text-ink-700">{p.description}</p>
                  </div>
                </div>
                <form action={moderateProductAction} className="mt-4 flex flex-col gap-2 border-t border-ink-100 pt-4 sm:flex-row sm:items-center">
                  <input type="hidden" name="id" value={p.id} />
                  <input name="note" maxLength={500} placeholder={t('moderationNote')} aria-label={t('moderationNote')} className="input sm:flex-1" />
                  <div className="flex flex-wrap gap-2">
                    {p.status !== 'active' ? <SubmitButton className="btn-leaf btn-sm" name="decision" value="approve">{t('approve')}</SubmitButton> : null}
                    {p.status === 'pending_review' ? <SubmitButton className="btn-secondary btn-sm" name="decision" value="reject">{t('reject')}</SubmitButton> : null}
                    {p.status === 'active' ? <SubmitButton className="btn-secondary btn-sm" name="decision" value="revoke">{t('revoke')}</SubmitButton> : null}
                    <SubmitButton className="btn-danger btn-sm" name="decision" value="delete" confirmText={t('confirmDelete')}>{t('deleteListing')}</SubmitButton>
                  </div>
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { requireActiveSeller } from '@/lib/data/seller';
import { ORDER_COLS, type OrderRow } from '@/lib/data/orders';
import { formatGHS } from '@/lib/money';
import { ActionForm } from '@/components/action-form';
import { SubmitButton } from '@/components/submit-button';
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui';
import { sellerUpdateOrder } from '@/lib/actions/orders';

// Next steps a seller may take from each status (mirrors seller_update_order in SQL).
const NEXT: Record<string, string[]> = {
  PAYMENT_CONFIRMED: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: ['PREPARING', 'REJECTED'],
  PREPARING: ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'],
  READY_FOR_PICKUP: ['DELIVERED'],
  OUT_FOR_DELIVERY: ['DELIVERED']
};

export default async function SellerOrdersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireActiveSeller();
  const t = await getTranslations('seller');
  const to = await getTranslations('orders');
  const tc = await getTranslations('common');
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data } = await supabase
    .from('orders')
    .select(`${ORDER_COLS}, order_items(title_snapshot, quantity, unit_price_pesewas, product_id)`)
    .eq('seller_id', user!.id)
    .neq('status', 'AWAITING_PAYMENT')
    .order('created_at', { ascending: false })
    .limit(100);
  const orders = (data ?? []) as unknown as OrderRow[];

  return (
    <div className="container max-w-4xl py-10">
      <PageHeader title={t('orders')} subtitle={t('payoutNote')} />
      {orders.length === 0 ? (
        <EmptyState title={t('noOrders')} />
      ) : (
        <ul className="space-y-4">
          {orders.map((o) => {
            const next = NEXT[o.status] ?? [];
            return (
              <li key={o.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">
                      {o.order_items?.map((i) => `${i.title_snapshot} × ${i.quantity}`).join(', ')}
                    </p>
                    <p className="text-xs text-ink-400">
                      {o.order_number} · {format.dateTime(new Date(o.created_at), { dateStyle: 'medium', timeStyle: 'short' })}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={o.status} label={to(`statuses.${o.status as 'COMPLETED'}`)} />
                    <span className="font-display text-lg font-semibold">{formatGHS(o.total_pesewas, locale)}</span>
                  </div>
                </div>
                <dl className="mt-3 grid gap-1 text-sm text-ink-600 sm:grid-cols-2">
                  <div>{o.fulfilment === 'delivery' ? `${tc('delivery')} · ${o.delivery_address ?? ''}` : tc('pickup')}</div>
                  {o.buyer_phone ? <div>{t('buyer')} · <a href={`tel:${o.buyer_phone}`} className="underline">{o.buyer_phone}</a></div> : null}
                  {o.notes ? <div className="sm:col-span-2 italic">“{o.notes}”</div> : null}
                </dl>

                {next.length ? (
                  <div className="mt-4 border-t border-ink-50 pt-4">
                    {next.includes('DELIVERED') ? (
                      <ActionForm action={sellerUpdateOrder} className="space-y-3">
                        <input type="hidden" name="order_id" value={o.id} />
                        <input type="hidden" name="to" value="DELIVERED" />
                        <label htmlFor={`otp-${o.id}`} className="label">{t('otpLabel')}</label>
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <input id={`otp-${o.id}`} name="otp" inputMode="numeric" pattern="\d{6}" maxLength={6} placeholder="000000" className="input font-mono tracking-[0.3em] sm:max-w-40" />
                          <SubmitButton className="btn-primary">{t('deliverWithOtp')}</SubmitButton>
                        </div>
                        <p className="hint">{t('otpHint')}</p>
                      </ActionForm>
                    ) : null}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {next.filter((s) => s !== 'DELIVERED').map((s) => (
                        <ActionForm key={s} action={sellerUpdateOrder} className="contents">
                          <input type="hidden" name="order_id" value={o.id} />
                          <input type="hidden" name="to" value={s} />
                          <SubmitButton className={s === 'REJECTED' ? 'btn-danger btn-sm' : 'btn-secondary btn-sm'}>
                            {t(`actions.${s as 'ACCEPTED'}`)}
                          </SubmitButton>
                        </ActionForm>
                      ))}
                      {next.includes('DELIVERED') ? (
                        <ActionForm action={sellerUpdateOrder} className="contents">
                          <input type="hidden" name="order_id" value={o.id} />
                          <input type="hidden" name="to" value="DELIVERED" />
                          <SubmitButton className="btn-ghost btn-sm">{t('deliverWithoutOtp')}</SubmitButton>
                        </ActionForm>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

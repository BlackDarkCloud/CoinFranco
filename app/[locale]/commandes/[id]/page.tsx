import { notFound } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { ORDER_COLS, type OrderRow } from '@/lib/data/orders';
import { verifyAndRecordPayment } from '@/lib/payments/confirm';
import { formatGHS } from '@/lib/money';
import { ActionForm } from '@/components/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Alert, Field, StatusBadge } from '@/components/ui';
import { buyerConfirmReceipt, openDispute, retryPayment } from '@/lib/actions/orders';

const DISPUTABLE = ['PAYMENT_CONFIRMED', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const CONFIRMABLE = ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export default async function OrderPage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ reference?: string; trxref?: string; payment?: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const t = await getTranslations('orders');
  const tc = await getTranslations('common');
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Returning from the provider: verify server-side. The webhook does the same; both are idempotent.
  const reference = sp.reference ?? sp.trxref;
  let paymentNotice: 'confirmed' | 'failed' | 'pending' | null = null;
  if (reference) {
    const { data: own } = await supabase.from('payment_transactions').select('order_id').eq('reference', reference).maybeSingle();
    if (own?.order_id === id) {
      try {
        const r = await verifyAndRecordPayment(reference);
        paymentNotice = r === 'confirmed' || r === 'already_processed' ? 'confirmed' : r === 'failed' || r === 'abandoned' ? 'failed' : 'pending';
      } catch (e) {
        console.error('[lcfg] verify on return failed', e);
        paymentNotice = 'pending';
      }
    }
  }

  const { data } = await supabase
    .from('orders')
    .select(`${ORDER_COLS}, order_items(title_snapshot, quantity, unit_price_pesewas, product_id)`)
    .eq('id', id)
    .maybeSingle();
  const o = data as unknown as OrderRow | null;
  if (!o || o.buyer_id !== user!.id) notFound();

  const [{ data: history }, { data: otp }] = await Promise.all([
    supabase.from('order_status_history').select('to_status, created_at').eq('order_id', o.id).order('created_at'),
    supabase.rpc('my_delivery_otp', { _order: o.id })
  ]);
  const disputeOpen = DISPUTABLE.includes(o.status) || (o.status === 'COMPLETED' && !o.released_at && o.eligible_at && new Date(o.eligible_at) > new Date());
  const fmt = (d: string) => format.dateTime(new Date(d), { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div className="container max-w-3xl py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-ink-400">{t('order')} {o.order_number}</p>
          <h1 className="font-display text-2xl font-semibold">{o.order_items?.[0]?.title_snapshot}</h1>
        </div>
        <StatusBadge status={o.status} label={t(`statuses.${o.status as 'COMPLETED'}`)} />
      </div>

      <div className="space-y-5">
        {paymentNotice === 'confirmed' ? <Alert kind="success">{t('paymentConfirmed')}</Alert> : null}
        {paymentNotice === 'failed' ? <Alert>{t('paymentFailed')}</Alert> : null}
        {paymentNotice === 'pending' ? <Alert kind="info">{t('paymentPending')}</Alert> : null}
        {sp.payment === 'init_failed' ? <Alert>{(await getTranslations('errors'))('payment_init_failed')}</Alert> : null}

        <section className="card divide-y divide-ink-50">
          {o.order_items?.map((it, i) => (
            <div key={i} className="flex justify-between gap-4 p-5 text-sm">
              <span>{it.title_snapshot} × {it.quantity}</span>
              <span>{formatGHS(it.unit_price_pesewas * it.quantity, locale)}</span>
            </div>
          ))}
          <div className="flex justify-between p-5 font-semibold">
            <span>{tc('total')}</span>
            <span className="font-display text-lg">{formatGHS(o.total_pesewas, locale)}</span>
          </div>
          <div className="p-5 text-sm text-ink-500">
            {o.fulfilment === 'delivery' ? `${tc('delivery')} · ${o.delivery_address ?? ''}` : tc('pickup')}
          </div>
        </section>

        {o.status === 'AWAITING_PAYMENT' ? (
          <form action={retryPayment}>
            <input type="hidden" name="order_id" value={o.id} />
            <SubmitButton className="btn-gold w-full">{t('retryPayment')}</SubmitButton>
          </form>
        ) : null}

        {otp && CONFIRMABLE.concat(['PAYMENT_CONFIRMED', 'ACCEPTED', 'PREPARING']).includes(o.status) ? (
          <section className="card overflow-hidden">
            <div className="kente h-1" aria-hidden />
            <div className="p-5">
              <h2 className="font-semibold">{t('otpTitle')}</h2>
              <p className="mt-1 text-sm text-ink-500">{t('otpText')}</p>
              <p className="mt-4 font-mono text-4xl font-bold tracking-[0.4em] text-ink-900">{otp as string}</p>
            </div>
          </section>
        ) : null}

        {CONFIRMABLE.includes(o.status) ? (
          <section className="card p-5">
            <p className="mb-3 text-sm text-ink-500">{t('confirmReceiptText')}</p>
            {o.auto_confirm_at ? <p className="mb-3 text-xs text-ink-400">{t('autoConfirm', { date: fmt(o.auto_confirm_at) })}</p> : null}
            <ActionForm action={buyerConfirmReceipt} className="space-y-3">
              <input type="hidden" name="order_id" value={o.id} />
              <SubmitButton className="btn-primary w-full" confirmText={t('confirmReceiptText')}>{t('confirmReceipt')}</SubmitButton>
            </ActionForm>
          </section>
        ) : null}

        <section className="card p-5">
          <h2 className="mb-4 font-semibold">{t('timeline')}</h2>
          <ol className="space-y-3 border-l-2 border-ink-100 pl-5">
            {(history ?? []).map((h, i) => (
              <li key={i} className="relative text-sm">
                <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-ink-700" />
                <span className="font-medium">{t(`statuses.${h.to_status as 'COMPLETED'}`)}</span>
                <span className="ml-2 text-ink-400">{fmt(h.created_at)}</span>
              </li>
            ))}
          </ol>
        </section>

        {disputeOpen ? (
          <details className="card p-5">
            <summary className="cursor-pointer font-semibold text-red-700">{t('dispute')}</summary>
            <ActionForm action={openDispute} className="mt-4 space-y-4">
              <input type="hidden" name="order_id" value={o.id} />
              <Field label={t('disputeReason')} htmlFor="reason">
                <select id="reason" name="reason" className="input">
                  {(['not_received', 'wrong_item', 'damaged', 'missing_items', 'other'] as const).map((r) => (
                    <option key={r} value={r}>{t(`reasons.${r}`)}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('disputeDescription')} htmlFor="description">
                <textarea id="description" name="description" rows={4} required minLength={10} maxLength={2000} className="input" />
              </Field>
              <SubmitButton className="btn-danger w-full">{t('disputeSubmit')}</SubmitButton>
            </ActionForm>
          </details>
        ) : null}
      </div>
    </div>
  );
}

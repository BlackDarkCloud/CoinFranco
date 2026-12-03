import { getTranslations, setRequestLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { getMyRoles, hasRole } from '@/lib/data/catalog';
import { formatGHS } from '@/lib/money';
import { getAdminCounts } from '@/lib/data/seller';
import { Link } from '@/i18n/navigation';

type Line = { account_code: string; debit_pesewas: number; credit_pesewas: number };

export default async function AdminOverview({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('admin');
  const supabase = await createClient();
  const roles = await getMyRoles();
  const finance = hasRole(roles, 'finance_admin');
  const counts = await getAdminCounts();

  const [{ count: members }, { count: products }, { count: orders }] = await Promise.all([
    supabase.from('profiles').select('id', { count: 'exact', head: true }),
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('orders').select('id', { count: 'exact', head: true }).neq('status', 'AWAITING_PAYMENT')
  ]);

  // Balances per ledger account. Fine at launch volume; move to a SQL view/RPC when the ledger grows.
  const balances: Record<string, number> = {};
  let gmv = 0;
  if (finance) {
    const { data: lines } = await supabase.from('ledger_lines').select('account_code, debit_pesewas, credit_pesewas').limit(100000);
    for (const l of (lines ?? []) as Line[]) {
      balances[l.account_code] = (balances[l.account_code] ?? 0) + Number(l.credit_pesewas) - Number(l.debit_pesewas);
    }
    const { data: completed } = await supabase.from('orders').select('total_pesewas').eq('status', 'COMPLETED').limit(100000);
    gmv = (completed ?? []).reduce((s, o) => s + Number(o.total_pesewas), 0);
  }

  const tiles: [string, string][] = [
    [t('membersCount'), String(members ?? 0)],
    [t('productsCount'), String(products ?? 0)],
    [t('ordersCount'), String(orders ?? 0)]
  ];
  if (finance) {
    tiles.push(
      [t('gmv'), formatGHS(gmv, locale)],
      [t('commissionRevenue'), formatGHS((balances.commission_revenue_product ?? 0) + (balances.commission_revenue_food ?? 0), locale)],
      [t('merchantFunds'), formatGHS(balances.merchant_funds_awaiting ?? 0, locale)],
      [t('pendingLiabilities'), formatGHS(balances.seller_payable_pending ?? 0, locale)],
      [t('eligibleLiabilities'), formatGHS(balances.seller_payable_eligible ?? 0, locale)]
    );
  }

  return (
    <>
    <div className="mb-8 grid gap-4 sm:grid-cols-2">
      <Link href="/admin/candidatures" className="card flex items-center justify-between border-l-4 border-l-ruby-600 p-5 transition hover:shadow-lg">
        <div><p className="text-sm text-ink-500">{t('applicationsWaiting')}</p><p className="mt-1 font-display text-3xl font-semibold">{counts.applications}</p></div>
        <span className="text-2xl text-ink-300" aria-hidden>→</span>
      </Link>
      <Link href="/admin/produits" className="card flex items-center justify-between border-l-4 border-l-gold-400 p-5 transition hover:shadow-lg">
        <div><p className="text-sm text-ink-500">{t('listingsWaiting')}</p><p className="mt-1 font-display text-3xl font-semibold">{counts.products}</p></div>
        <span className="text-2xl text-ink-300" aria-hidden>→</span>
      </Link>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {tiles.map(([label, value]) => (
        <div key={label} className="card p-5">
          <p className="text-sm text-ink-500">{label}</p>
          <p className="mt-2 font-display text-2xl font-semibold">{value}</p>
        </div>
      ))}
    </div>
    </>
  );
}

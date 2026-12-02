import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { categoryName, flattenTree, getCategories, getMyRoles, hasRole, type Category } from '@/lib/data/catalog';
import { bpsToPercent, formatGHS } from '@/lib/money';
import { ActionForm } from '@/components/action-form';
import { SubmitButton } from '@/components/submit-button';
import { Alert } from '@/components/ui';
import { setCommissionRule } from '@/lib/actions/admin';

type Rule = {
  id: string;
  category_id: string;
  rate_bps: number;
  min_pesewas: number | null;
  max_pesewas: number | null;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
};

function currentRule(rules: Rule[], cats: Category[], catId: string): { rule: Rule | null; inherited: boolean } {
  const now = Date.now();
  let id: string | null = catId;
  let inherited = false;
  for (let depth = 0; id && depth < 10; depth++) {
    const r = rules.find(
      (x) => x.category_id === id && x.is_active && new Date(x.effective_from).getTime() <= now &&
        (!x.effective_to || new Date(x.effective_to).getTime() > now)
    );
    if (r) return { rule: r, inherited };
    id = cats.find((c) => c.id === id)?.parent_id ?? null;
    inherited = true;
  }
  return { rule: null, inherited: false };
}

export default async function CommissionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('admin');
  const format = await getFormatter();
  const roles = await getMyRoles();
  if (!hasRole(roles, 'finance_admin')) return <Alert>{t('forbidden')}</Alert>;

  const supabase = await createClient();
  const [products, food, { data }] = await Promise.all([
    getCategories('product'),
    getCategories('food'),
    supabase.from('commission_rules').select('id, category_id, rate_bps, min_pesewas, max_pesewas, effective_from, effective_to, is_active').order('effective_from', { ascending: false })
  ]);
  const rules = (data ?? []) as Rule[];
  const today = new Date().toISOString().slice(0, 10);

  const section = (title: string, cats: Category[]) => (
    <section className="card overflow-hidden">
      <h2 className="border-b border-ink-50 px-5 py-4 font-semibold">{title}</h2>
      <ul className="divide-y divide-ink-50">
        {flattenTree(cats).map((c) => {
          const { rule, inherited } = currentRule(rules, cats, c.id);
          const history = rules.filter((r) => r.category_id === c.id);
          return (
            <li key={c.id} className="px-5 py-4" style={{ paddingLeft: `${20 + c.depth * 24}px` }}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">{categoryName(c, locale)}</p>
                  <p className="text-sm text-ink-500">
                    {t('currentRate')}: <strong className="text-ink-900">{rule ? bpsToPercent(rule.rate_bps) : t('none')}</strong>
                    {rule && inherited ? <span className="ml-1 text-ink-400">({t('inherited')})</span> : null}
                    {rule?.min_pesewas ? ` · min ${formatGHS(rule.min_pesewas, locale)}` : ''}
                    {rule?.max_pesewas ? ` · max ${formatGHS(rule.max_pesewas, locale)}` : ''}
                  </p>
                </div>
                <details className="w-full sm:w-auto">
                  <summary className="btn-secondary btn-sm cursor-pointer list-none">{t('newRate')}</summary>
                  <ActionForm action={setCommissionRule} className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <input type="hidden" name="category_id" value={c.id} />
                    <input name="rate" inputMode="decimal" required placeholder="%" aria-label={t('newRate')} className="input" />
                    <input name="min" inputMode="decimal" placeholder={t('minAmount')} aria-label={t('minAmount')} className="input" />
                    <input name="max" inputMode="decimal" placeholder={t('maxAmount')} aria-label={t('maxAmount')} className="input" />
                    <input name="from" type="date" min={today} defaultValue={today} aria-label={t('effectiveFrom')} className="input" />
                    <SubmitButton className="btn-primary btn-sm col-span-2 sm:col-span-1">{t('apply')}</SubmitButton>
                  </ActionForm>
                </details>
              </div>
              {history.length > 1 ? (
                <details className="mt-2 text-xs text-ink-500">
                  <summary className="cursor-pointer">{t('history')} ({history.length})</summary>
                  <ul className="mt-2 space-y-1">
                    {history.map((r) => (
                      <li key={r.id} className={r.is_active ? '' : 'line-through'}>
                        {bpsToPercent(r.rate_bps)} · {format.dateTime(new Date(r.effective_from), { dateStyle: 'medium' })}
                        {r.effective_to ? ` → ${format.dateTime(new Date(r.effective_to), { dateStyle: 'medium' })}` : ' →'}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-ink-500">{t('commissionsText')}</p>
      {section(t('domainProduct'), products)}
      {section(t('domainFood'), food)}
    </div>
  );
}

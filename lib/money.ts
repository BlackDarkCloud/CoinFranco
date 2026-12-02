/**
 * All money is stored and computed as integer pesewas (1 GH₵ = 100 pesewas).
 * Never use floating point for amounts. Paystack also expects pesewas for GHS.
 */

export function formatGHS(pesewas: number | bigint | null | undefined, locale: string = 'fr'): string {
  const value = Number(pesewas ?? 0) / 100;
  const formatted = new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
  return `GH₵${formatted.replace(/ /g, ' ')}`;
}

/** Parses user input like "300", "300.5", "1 250,00" into pesewas. Returns null if invalid. */
export function parseGHSToPesewas(input: string): number | null {
  const cleaned = input.replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const pesewas = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  return Number.isSafeInteger(pesewas) ? pesewas : null;
}

export function bpsToPercent(bps: number): string {
  return `${(bps / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })}%`;
}

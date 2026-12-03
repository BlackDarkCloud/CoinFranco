import Image from 'next/image';
import { Link } from '@/i18n/navigation';
import { formatGHS } from '@/lib/money';
import { publicImageUrl } from '@/lib/data/catalog';

export type ProductCardData = {
  id: string;
  title: string;
  price_pesewas: number | null;
  kind?: string;
  price_type?: string;
  condition: string;
  product_images: { path: string; sort_order: number }[];
  product_cities: { cities: { name: string } | null }[];
};

export const PRODUCT_CARD_SELECT =
  'id, title, price_pesewas, kind, price_type, condition, created_at, product_images(path, sort_order), product_cities(cities(name))';

export function ProductCard({ p, locale, newLabel, usedLabel, serviceLabel = 'Service', quoteLabel = '', fromLabel = '' }: { p: ProductCardData; locale: string; newLabel: string; usedLabel: string; serviceLabel?: string; quoteLabel?: string; fromLabel?: string }) {
  const img = [...(p.product_images ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0];
  const cities = (p.product_cities ?? []).map((c) => c.cities?.name).filter(Boolean) as string[];
  return (
    <Link href={`/marche/${p.id}`} className="group card flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative aspect-[4/3] bg-ink-100">
        {img ? (
          <Image
            src={publicImageUrl(img.path)}
            alt={p.title}
            fill
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className="object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="grid h-full place-items-center">
            <div className="kente h-1 w-10 rounded-full opacity-60" />
          </div>
        )}
        <span className={`badge absolute left-2.5 top-2.5 shadow-sm ${p.kind === 'service' ? 'bg-leaf-700 text-white' : 'bg-white/95 text-ink-700'}`}>
          {p.kind === 'service' ? serviceLabel : p.condition === 'used' ? usedLabel : newLabel}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug text-ink-800">{p.title}</h3>
        <p className="mt-auto font-display text-lg font-semibold text-ink-950">
          {p.price_pesewas === null ? quoteLabel : `${p.price_type === 'from' ? fromLabel + ' ' : ''}${formatGHS(p.price_pesewas, locale)}`}
        </p>
        {cities.length ? <p className="truncate text-xs text-ink-400">{cities.join(' · ')}</p> : null}
      </div>
    </Link>
  );
}

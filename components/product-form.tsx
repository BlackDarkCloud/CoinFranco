'use client';
import { useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/client';
import { saveProduct } from '@/lib/actions/products';
import { Alert, Field } from './ui';

type Option = { id: string; name: string; depth: number };
type City = { id: number; name: string };
type Existing = { id: string; url: string };

export type ProductInitial = {
  id: string;
  title: string;
  description: string;
  category_id: string;
  kind: 'product' | 'service';
  price_type: 'fixed' | 'from' | 'quote';
  price: string;
  condition: 'new' | 'used';
  quantity: number;
  specs: string;
  delivery_available: boolean;
  pickup_available: boolean;
  city_ids: number[];
  images: Existing[];
};

const MAX_IMAGES = 8;
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function ProductForm({
  userId,
  categories,
  serviceCategories,
  allowedKinds,
  startKind,
  cities,
  businesses,
  initial
}: {
  userId: string;
  categories: Option[];
  serviceCategories: Option[];
  allowedKinds: ('product' | 'service')[];
  startKind: 'product' | 'service';
  cities: City[];
  businesses: { id: string; name: string }[];
  initial?: ProductInitial;
}) {
  const [kind, setKind] = useState<'product' | 'service'>(initial?.kind ?? startKind);
  const [priceType, setPriceType] = useState<'fixed' | 'from' | 'quote'>(initial?.price_type ?? 'fixed');
  const isService = kind === 'service';
  const shownCategories = isService ? serviceCategories : categories;
  return <ProductFormInner {...{ userId, shownCategories, allowedKinds, kind, setKind, priceType, setPriceType, isService, cities, businesses, initial }} />;
}

type InnerProps = {
  userId: string;
  shownCategories: Option[];
  allowedKinds: ('product' | 'service')[];
  kind: 'product' | 'service';
  setKind: (k: 'product' | 'service') => void;
  priceType: 'fixed' | 'from' | 'quote';
  setPriceType: (p: 'fixed' | 'from' | 'quote') => void;
  isService: boolean;
  cities: City[];
  businesses: { id: string; name: string }[];
  initial?: ProductInitial;
};

function ProductFormInner({
  userId, shownCategories: categories, allowedKinds, kind, setKind, priceType, setPriceType, isService, cities, businesses, initial
}: InnerProps) {
  const t = useTranslations('publish');
  const tc = useTranslations('common');
  const tErr = useTranslations('errors');
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [stage, setStage] = useState<'idle' | 'uploading' | 'saving'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const existing = (initial?.images ?? []).filter((i) => !removed.includes(i.id));

  function pickFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files, ...Array.from(list)];
    if (next.some((f) => !TYPES.includes(f.type))) return setError(t('imageType'));
    if (next.some((f) => f.size > MAX_BYTES)) return setError(t('imageTooLarge'));
    if (next.length + existing.length > MAX_IMAGES) return setError(t('tooManyImages'));
    setError(null);
    setFiles(next);
    if (fileRef.current) fileRef.current.value = '';
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    start(async () => {
      try {
        // 1. Upload new photos straight to Supabase Storage (own folder only; enforced by storage policies).
        setStage('uploading');
        const supabase = createClient();
        const paths: string[] = [];
        for (const file of files) {
          const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
          const path = `${userId}/${crypto.randomUUID()}.${ext}`;
          const { error: upErr } = await supabase.storage
            .from('product-images')
            .upload(path, file, { contentType: file.type, cacheControl: '31536000' });
          if (upErr) throw new Error('upload_failed');
          paths.push(path);
        }
        // 2. Save the product on the server (validation + RLS happen there).
        setStage('saving');
        fd.set('new_images', JSON.stringify(paths));
        fd.set('remove_images', JSON.stringify(removed));
        const res = await saveProduct(fd);
        if (res.error) {
          setError(tErr(res.error as 'generic'));
          setStage('idle');
          return;
        }
        router.push(res.ok === 'publish.submittedForReview' ? '/vendeur?posted=review' : '/vendeur?posted=live');
        router.refresh();
      } catch (err) {
        setError(tErr((err as Error).message === 'upload_failed' ? 'upload_failed' : 'generic'));
        setStage('idle');
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {initial ? <input type="hidden" name="id" value={initial.id} /> : null}
      <input type="hidden" name="kind" value={kind} />
      {error ? <Alert>{error}</Alert> : null}

      {!initial && allowedKinds.length > 1 ? (
        <div role="tablist" className="grid grid-cols-2 gap-2 rounded-2xl bg-ink-100 p-1.5">
          {(['product', 'service'] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
              className={`min-h-11 rounded-xl text-sm font-semibold transition ${kind === k ? 'bg-white text-ink-950 shadow-sm' : 'text-ink-500 hover:text-ink-800'}`}>
              {t(k === 'product' ? 'kindProduct' : 'kindService')}
            </button>
          ))}
        </div>
      ) : null}
      <p className="rounded-xl border border-gold-200 bg-gold-50 px-4 py-3 text-sm text-gold-800">{t('noFood')}</p>

      <section className="card space-y-5 p-6">
        <Field label={isService ? t('serviceTitle') : t('productTitle')} htmlFor="title">
          <input id="title" name="title" required minLength={3} maxLength={120} defaultValue={initial?.title} className="input" />
        </Field>
        <Field label={t('description')} htmlFor="description">
          <textarea id="description" name="description" rows={5} maxLength={5000} defaultValue={initial?.description} className="input" />
        </Field>

        <div>
          <span className="label">{t('photos')}</span>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {existing.map((img) => (
              <div key={img.id} className="group relative aspect-square overflow-hidden rounded-xl bg-ink-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt="" className="h-full w-full object-cover" />
                <button type="button" onClick={() => setRemoved([...removed, img.id])}
                  className="absolute inset-x-1 bottom-1 rounded-lg bg-white/95 py-1 text-xs font-semibold text-red-700">
                  {t('removePhoto')}
                </button>
              </div>
            ))}
            {files.map((f, i) => (
              <div key={`${f.name}-${i}`} className="relative aspect-square overflow-hidden rounded-xl bg-ink-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={URL.createObjectURL(f)} alt="" className="h-full w-full object-cover" />
                <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))}
                  className="absolute inset-x-1 bottom-1 rounded-lg bg-white/95 py-1 text-xs font-semibold text-red-700">
                  {t('removePhoto')}
                </button>
              </div>
            ))}
            {existing.length + files.length < MAX_IMAGES ? (
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-ink-200 text-ink-400 hover:border-ink-400 hover:text-ink-600">
                <span className="text-3xl leading-none">+</span>
                <span className="text-xs">{t('photos')}</span>
                <input ref={fileRef} type="file" accept={TYPES.join(',')} multiple className="sr-only" onChange={(e) => pickFiles(e.target.files)} />
              </label>
            ) : null}
          </div>
          <p className="hint">{t('photosHint')}</p>
        </div>
      </section>

      <section className="card grid gap-5 p-6 sm:grid-cols-2">
        <Field label={t('category')} htmlFor="category_id">
          <select id="category_id" name="category_id" required defaultValue={initial?.category_id ?? ''} className="input">
            <option value="" disabled>{t('chooseCategory')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{`${'  '.repeat(c.depth * 2)}${c.name}`}</option>
            ))}
          </select>
        </Field>
        {isService ? (
          <Field label={t('priceType')} htmlFor="price_type">
            <select id="price_type" name="price_type" value={priceType} onChange={(e) => setPriceType(e.target.value as 'fixed')} className="input">
              <option value="fixed">{t('priceFixed')}</option>
              <option value="from">{t('priceFrom')}</option>
              <option value="quote">{t('priceQuote')}</option>
            </select>
          </Field>
        ) : <input type="hidden" name="price_type" value="fixed" />}
        {!(isService && priceType === 'quote') ? (
          <Field label={t('price')} htmlFor="price">
            <input id="price" name="price" inputMode="decimal" required pattern="^\d+([.,]\d{1,2})?$" defaultValue={initial?.price} placeholder="300" className="input" />
          </Field>
        ) : null}
        {!isService ? (
          <>
            <Field label={t('condition')} htmlFor="condition">
              <select id="condition" name="condition" defaultValue={initial?.condition ?? 'new'} className="input">
                <option value="new">{tc('new')}</option>
                <option value="used">{tc('used')}</option>
              </select>
            </Field>
            <Field label={t('quantity')} htmlFor="quantity">
              <input id="quantity" name="quantity" type="number" min={0} max={100000} required defaultValue={initial?.quantity ?? 1} className="input" />
            </Field>
          </>
        ) : null}
        {!initial && businesses.length > 0 ? (
          <Field label={t('sellAs')} htmlFor="business_id">
            <select id="business_id" name="business_id" className="input" defaultValue="">
              <option value="">{t('sellAsMe')}</option>
              {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
        ) : null}
        <div className="sm:col-span-2">
          <Field label={t('specs')} htmlFor="specs" hint={t('specsHint')} optional={tc('optional')}>
            <textarea id="specs" name="specs" rows={3} maxLength={3000} defaultValue={initial?.specs} className="input" />
          </Field>
        </div>
      </section>

      <section className="card space-y-5 p-6">
        {!isService ? (
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2.5 text-sm font-medium">
              <input type="checkbox" name="pickup_available" defaultChecked={initial?.pickup_available ?? true} className="h-5 w-5 rounded border-ink-300 accent-leaf-700" />
              {t('pickupAvailable')}
            </label>
            <label className="flex items-center gap-2.5 text-sm font-medium">
              <input type="checkbox" name="delivery_available" defaultChecked={initial?.delivery_available ?? false} className="h-5 w-5 rounded border-ink-300 accent-leaf-700" />
              {t('deliveryAvailable')}
            </label>
          </div>
        ) : null}
        <fieldset>
          <legend className="label">{isService ? t('serviceCities') : t('cities')}</legend>
          <div className="flex flex-wrap gap-2">
            {cities.map((c) => (
              <label key={c.id} className="cursor-pointer">
                <input type="checkbox" name="city_ids" value={c.id} defaultChecked={initial ? initial.city_ids.includes(c.id) : c.id === cities[0]?.id} className="peer sr-only" />
                <span className="badge border border-ink-200 bg-white px-3.5 py-2 text-sm text-ink-600 peer-checked:border-ink-950 peer-checked:bg-ink-950 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-gold-400">
                  {c.name}
                </span>
              </label>
            ))}
          </div>
          <p className="hint">{t('citiesHint')}</p>
        </fieldset>
      </section>

      <button type="submit" disabled={pending} className="btn-gold w-full sm:w-auto sm:px-10">
        {pending ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />
            {stage === 'uploading' ? t('uploading') : tc('saving')}
          </>
        ) : initial ? t('update') : t('submit')}
      </button>
    </form>
  );
}

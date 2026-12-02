import 'server-only';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

export type City = { id: number; slug: string; name: string };
export type Category = {
  id: string;
  parent_id: string | null;
  domain: string;
  slug: string;
  name_fr: string;
  name_en: string;
  icon: string | null;
  sort_order: number;
};

export const getCities = cache(async (): Promise<City[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from('cities')
    .select('id, slug, name')
    .eq('is_active', true)
    .order('sort_order');
  return data ?? [];
});

export const getCategories = cache(async (domain: 'product' | 'food' | 'business' | 'service'): Promise<Category[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from('categories')
    .select('id, parent_id, domain, slug, name_fr, name_en, icon, sort_order')
    .eq('domain', domain)
    .eq('is_active', true)
    .order('sort_order');
  return data ?? [];
});

export function categoryName(c: Pick<Category, 'name_fr' | 'name_en'>, locale: string) {
  return locale === 'en' ? c.name_en : c.name_fr;
}

/** A category id plus all of its descendants (for filtering by a parent category). */
export function withDescendants(categories: Category[], rootId: string): string[] {
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++) {
    for (const c of categories) if (c.parent_id === ids[i]) ids.push(c.id);
  }
  return ids;
}

/** Categories as an indented list: parents first, children after their parent. */
export function flattenTree(categories: Category[]): (Category & { depth: number })[] {
  const out: (Category & { depth: number })[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const c of categories.filter((x) => x.parent_id === parent)) {
      out.push({ ...c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function publicImageUrl(path: string, bucket = 'product-images') {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`;
}

export async function getMyRoles(): Promise<string[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data } = await supabase.from('user_roles').select('role').eq('user_id', user.id);
  return (data ?? []).map((r) => r.role as string);
}

export function hasRole(roles: string[], role: string) {
  return roles.includes('super_admin') || roles.includes(role);
}

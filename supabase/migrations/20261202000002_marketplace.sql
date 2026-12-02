-- =====================================================================
-- LCFG · Migration 2 · Marketplace (Le Marché)
-- Products are free to publish. One product record serves many cities.
-- =====================================================================

create table public.products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles (id),
  business_id uuid references public.businesses (id),
  category_id uuid not null references public.categories (id),
  title text not null check (char_length(title) between 3 and 120),
  description text not null default '' check (char_length(description) <= 5000),
  price_pesewas bigint not null check (price_pesewas between 100 and 100000000000),
  condition text not null default 'new' check (condition in ('new', 'used')),
  quantity int not null default 1 check (quantity >= 0),
  specs jsonb not null default '{}',
  delivery_available boolean not null default false,
  pickup_available boolean not null default true,
  status text not null default 'active'
    check (status in ('draft', 'active', 'paused', 'sold', 'removed')),
  view_count int not null default 0,
  search tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (delivery_available or pickup_available)
);

create index products_search_idx on public.products using gin (search);
create index products_title_trgm on public.products using gin (title gin_trgm_ops);
create index products_status_created_idx on public.products (status, created_at desc);
create index products_category_idx on public.products (category_id);
create index products_seller_idx on public.products (seller_id);
create index products_price_idx on public.products (price_pesewas);

create trigger products_updated before update on public.products
  for each row execute function public.tg_set_updated_at();

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  path text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on public.product_images (product_id, sort_order);

-- Multi-city availability: a join table, never duplicate product rows.
create table public.product_cities (
  product_id uuid not null references public.products (id) on delete cascade,
  city_id smallint not null references public.cities (id),
  primary key (product_id, city_id)
);
create index product_cities_city_idx on public.product_cities (city_id);

-- Atomic, safe view counter (users cannot write view_count directly).
create or replace function public.increment_product_view(_product uuid)
returns void language sql security definer set search_path = public
as $$
  update public.products set view_count = view_count + 1
  where id = _product and status = 'active';
$$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_cities enable row level security;

create policy products_read on public.products for select
  using (status = 'active' or seller_id = auth.uid() or public.has_role('marketplace_moderator'));

create policy products_insert on public.products for insert
  with check (
    seller_id = auth.uid()
    and status in ('draft', 'active')
    and (business_id is null or public.is_business_member(business_id))
  );

create policy products_update_own on public.products for update
  using (seller_id = auth.uid() and status <> 'removed')
  with check (seller_id = auth.uid() and status in ('draft', 'active', 'paused', 'sold'));

create policy products_moderate on public.products for update
  using (public.has_role('marketplace_moderator'))
  with check (public.has_role('marketplace_moderator'));

create policy products_delete_own on public.products for delete
  using (seller_id = auth.uid());

revoke update on public.products from anon, authenticated;
grant update (category_id, title, description, price_pesewas, condition, quantity, specs,
              delivery_available, pickup_available, status) on public.products to authenticated;

create policy product_images_read on public.product_images for select
  using (exists (select 1 from public.products p where p.id = product_id));
create policy product_images_write on public.product_images for all
  using (exists (select 1 from public.products p where p.id = product_id and p.seller_id = auth.uid()))
  with check (exists (select 1 from public.products p where p.id = product_id and p.seller_id = auth.uid()));

create policy product_cities_read on public.product_cities for select
  using (exists (select 1 from public.products p where p.id = product_id));
create policy product_cities_write on public.product_cities for all
  using (exists (select 1 from public.products p where p.id = product_id and p.seller_id = auth.uid()))
  with check (exists (select 1 from public.products p where p.id = product_id and p.seller_id = auth.uid()));

-- ---------------------------------------------------------------------
-- Storage: product images and avatars (5 MB, images only).
-- Files must live under a folder named after the uploader's user id.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "own folder upload" on storage.objects for insert to authenticated
  with check (
    bucket_id in ('product-images', 'avatars')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "own folder delete" on storage.objects for delete to authenticated
  using (
    bucket_id in ('product-images', 'avatars')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

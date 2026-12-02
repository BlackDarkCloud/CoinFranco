-- =====================================================================
-- LCFG · Migration 1 · Foundation
-- Profiles, roles, cities, categories, businesses, settings, audit log.
-- =====================================================================

create extension if not exists pg_trgm;
create extension if not exists btree_gist;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.app_role as enum (
  'super_admin',
  'finance_admin',
  'marketplace_moderator',
  'business_verifier',
  'support_admin'
);

create type public.business_kind as enum ('business', 'food_vendor', 'organization');

-- ---------------------------------------------------------------------
-- Cities
-- ---------------------------------------------------------------------
create table public.cities (
  id smallint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  region text,
  is_active boolean not null default true,
  sort_order int not null default 0
);

-- ---------------------------------------------------------------------
-- Profiles (public part) + private contact details
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  avatar_url text,
  bio text check (char_length(bio) <= 1000),
  city_id smallint references public.cities (id),
  languages text[] not null default '{fr}',
  country_of_origin text check (char_length(country_of_origin) <= 60),
  interests text[] not null default '{}',
  profession text check (char_length(profession) <= 120),
  social_links jsonb not null default '{}',
  preferred_locale text not null default 'fr' check (preferred_locale in ('fr', 'en')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Phone numbers are private: only the owner (and admins via service code) can read them.
create table public.profile_contacts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  phone text check (phone ~ '^\+?[0-9 ]{9,16}$'),
  phone_verified_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Roles
-- ---------------------------------------------------------------------
create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references public.profiles (id),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create or replace function public.has_role(_role public.app_role)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and (role = _role or role = 'super_admin')
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- Categories (one tree for all domains; admins manage them)
-- ---------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories (id) on delete restrict,
  domain text not null check (domain in ('product', 'food', 'business', 'service')),
  slug text not null,
  name_fr text not null,
  name_en text not null,
  icon text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (domain, slug)
);
create index categories_parent_idx on public.categories (parent_id);

-- ---------------------------------------------------------------------
-- Businesses and their members
-- ---------------------------------------------------------------------
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id),
  kind public.business_kind not null default 'business',
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  logo_url text,
  cover_url text,
  description text check (char_length(description) <= 4000),
  category_id uuid references public.categories (id),
  address text,
  city_id smallint references public.cities (id),
  phone text,
  whatsapp text,
  email text,
  website text,
  opening_hours jsonb not null default '{}',
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'pending', 'verified', 'rejected')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index businesses_city_idx on public.businesses (city_id);
create index businesses_name_trgm on public.businesses using gin (name gin_trgm_ops);

create table public.business_members (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'staff' check (role in ('owner', 'manager', 'staff')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create or replace function public.is_business_member(_business uuid, _roles text[] default '{owner,manager,staff}')
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.business_members
    where business_id = _business and user_id = auth.uid() and role = any (_roles)
  );
$$;

create or replace function public.tg_business_add_owner()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.business_members (business_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict do nothing;
  return new;
end;
$$;
create trigger business_add_owner after insert on public.businesses
  for each row execute function public.tg_business_add_owner();

-- ---------------------------------------------------------------------
-- Platform settings and audit log
-- ---------------------------------------------------------------------
create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

create or replace function public.setting_int(_key text, _default int)
returns int language sql stable security definer set search_path = public
as $$
  select coalesce((select (value #>> '{}')::int from public.platform_settings where key = _key), _default);
$$;

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id),
  action text not null,
  entity_type text not null,
  entity_id text,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

-- ---------------------------------------------------------------------
-- Shared triggers
-- ---------------------------------------------------------------------
create or replace function public.tg_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger profiles_updated before update on public.profiles
  for each row execute function public.tg_set_updated_at();
create trigger businesses_updated before update on public.businesses
  for each row execute function public.tg_set_updated_at();

-- New auth user -> profile row
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, preferred_locale)
  values (
    new.id,
    coalesce(left(new.raw_user_meta_data ->> 'full_name', 120), ''),
    case when new.raw_user_meta_data ->> 'locale' = 'en' then 'en' else 'fr' end
  );
  insert into public.profile_contacts (user_id) values (new.id);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.cities enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_contacts enable row level security;
alter table public.user_roles enable row level security;
alter table public.categories enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.platform_settings enable row level security;
alter table public.audit_logs enable row level security;

create policy cities_read on public.cities for select using (true);
create policy cities_admin on public.cities for all
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

create policy profiles_read on public.profiles for select
  using (status = 'active' or id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());

create policy contacts_own on public.profile_contacts for select using (user_id = auth.uid());
create policy contacts_update_own on public.profile_contacts for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy roles_read_own on public.user_roles for select
  using (user_id = auth.uid() or public.has_role('super_admin'));
create policy roles_manage on public.user_roles for all
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

create policy categories_read on public.categories for select
  using (is_active or public.has_role('marketplace_moderator'));
create policy categories_manage on public.categories for all
  using (public.has_role('marketplace_moderator')) with check (public.has_role('marketplace_moderator'));

create policy businesses_read on public.businesses for select
  using (status = 'active' or public.is_business_member(id) or public.is_admin());
create policy businesses_insert on public.businesses for insert
  with check (owner_id = auth.uid());
create policy businesses_update_member on public.businesses for update
  using (public.is_business_member(id, '{owner,manager}'))
  with check (public.is_business_member(id, '{owner,manager}'));
create policy businesses_update_admin on public.businesses for update
  using (public.has_role('business_verifier')) with check (public.has_role('business_verifier'));

create policy members_read on public.business_members for select
  using (user_id = auth.uid() or public.is_business_member(business_id) or public.is_admin());
create policy members_manage on public.business_members for all
  using (public.is_business_member(business_id, '{owner}'))
  with check (public.is_business_member(business_id, '{owner}') and role <> 'owner');

create policy settings_read on public.platform_settings for select using (true);
create policy settings_manage on public.platform_settings for all
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

create policy audit_read on public.audit_logs for select using (public.is_admin());

-- Column-level protection: users may only edit their own descriptive fields.
revoke update on public.profiles from anon, authenticated;
grant update (full_name, avatar_url, bio, city_id, languages, country_of_origin, interests,
              profession, social_links, preferred_locale) on public.profiles to authenticated;

revoke update on public.profile_contacts from anon, authenticated;
grant update (phone) on public.profile_contacts to authenticated;

-- Members cannot change ownership, verification or suspension status.
revoke update on public.businesses from anon, authenticated;
grant update (name, logo_url, cover_url, description, category_id, address, city_id, phone,
              whatsapp, email, website, opening_hours) on public.businesses to authenticated;

revoke insert, update, delete on public.audit_logs from anon, authenticated;

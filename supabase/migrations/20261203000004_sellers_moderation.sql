-- =====================================================================
-- LCFG · Migration 4 · Sellers, KYC, approvals, services, no food
-- Safe to run on a database that already has migrations 1-3 applied.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Products table: services, moderation, relaxed constraints
-- ---------------------------------------------------------------------
alter table public.products
  add column if not exists kind text not null default 'product' check (kind in ('product', 'service')),
  add column if not exists price_type text not null default 'fixed' check (price_type in ('fixed', 'from', 'quote')),
  add column if not exists approved_at timestamptz,
  add column if not exists moderation_note text,
  add column if not exists moderated_by uuid references public.profiles (id),
  add column if not exists moderated_at timestamptz;

-- Products that were already live before moderation existed stay approved.
update public.products set approved_at = coalesce(approved_at, created_at) where status = 'active' and approved_at is null;

alter table public.products alter column price_pesewas drop not null;

-- Replace the old CHECK constraints (price, delivery/pickup, status) with ones that know about services.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.products'::regclass and contype = 'c'
      and (pg_get_constraintdef(oid) ~ 'price_pesewas'
        or pg_get_constraintdef(oid) ~ 'delivery_available'
        or pg_get_constraintdef(oid) ~ '\mstatus\M')
  loop
    execute format('alter table public.products drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.products
  add constraint products_price_chk check (
    (price_pesewas is null or price_pesewas between 100 and 100000000000)
    and (price_type = 'quote' or price_pesewas is not null)
    and (kind = 'service' or price_pesewas is not null)
  ),
  add constraint products_fulfilment_chk check (kind = 'service' or delivery_available or pickup_available),
  add constraint products_status_chk check (
    status in ('draft', 'pending_review', 'active', 'paused', 'sold', 'rejected', 'removed')
  );

create index if not exists products_kind_status_idx on public.products (kind, status, created_at desc);
create index if not exists products_review_idx on public.products (status) where status = 'pending_review';

-- ---------------------------------------------------------------------
-- 2. Categories: no food in the marketplace, service categories added
-- ---------------------------------------------------------------------
update public.categories set is_active = false where domain = 'product' and slug = 'epicerie';

insert into public.categories (domain, slug, name_fr, name_en, sort_order) values
  ('service', 'btp',            'Bâtiment et rénovation',          'Building and renovation',      1),
  ('service', 'electricite',    'Électricité et plomberie',        'Electrical and plumbing',      2),
  ('service', 'informatique-s', 'Informatique et web',             'IT and web',                   3),
  ('service', 'design',         'Design et graphisme',             'Design and graphics',          4),
  ('service', 'beaute-s',       'Beauté, coiffure et bien-être',   'Beauty, hair and wellness',    5),
  ('service', 'evenementiel',   'Événementiel, photo et vidéo',    'Events, photo and video',      6),
  ('service', 'transport-s',    'Transport et déménagement',       'Transport and moving',         7),
  ('service', 'cours',          'Cours et formation',              'Tutoring and training',        8),
  ('service', 'traduction',     'Traduction et langues',           'Translation and languages',    9),
  ('service', 'admin-juridique','Démarches et conseil',            'Admin and consulting',         10),
  ('service', 'reparation',     'Réparation et maintenance',       'Repairs and maintenance',      11),
  ('service', 'nettoyage',      'Nettoyage et entretien',          'Cleaning and upkeep',          12),
  ('service', 'autres-s',       'Autres services',                 'Other services',               13)
on conflict (domain, slug) do nothing;

-- ---------------------------------------------------------------------
-- 3. Settings
-- ---------------------------------------------------------------------
insert into public.platform_settings (key, value, description) values
  ('auto_approve_after_sales', '100', 'Successful (completed) sales after which a seller no longer needs admin approval for new listings'),
  ('require_phone_otp', '0', '1 = sellers must verify their phone by SMS code (needs an SMS provider configured in Supabase Auth)')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 4. Notifications (in-app messages to a user)
-- ---------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  data jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
create policy notifications_own_read on public.notifications for select using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, update, delete on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

create or replace function public._notify(_user uuid, _kind text, _data jsonb default '{}')
returns void language sql security definer set search_path = public
as $$ insert into public.notifications (user_id, kind, data) values (_user, _kind, coalesce(_data, '{}')); $$;
revoke execute on function public._notify(uuid, text, jsonb) from public, anon, authenticated;

create or replace function public._audit(_action text, _type text, _id text, _data jsonb default '{}')
returns void language sql security definer set search_path = public
as $$ insert into public.audit_logs (actor_id, action, entity_type, entity_id, data) values (auth.uid(), _action, _type, _id, coalesce(_data, '{}')); $$;
revoke execute on function public._audit(text, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Seller applications (KYC)
-- ---------------------------------------------------------------------
create table public.seller_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'changes_requested', 'approved', 'rejected')),
  seller_kind text check (seller_kind in ('products', 'services', 'both')),
  full_legal_name text check (char_length(full_legal_name) <= 120),
  profession text check (char_length(profession) <= 120),
  business_name text check (char_length(business_name) <= 120),
  phone text check (phone ~ '^\+?[0-9 ]{9,16}$'),
  whatsapp text check (whatsapp ~ '^\+?[0-9 ]{9,16}$'),
  country_of_origin text check (char_length(country_of_origin) <= 60),
  region_of_origin text check (char_length(region_of_origin) <= 80),
  city_id smallint references public.cities (id),
  address text check (char_length(address) <= 300),
  id_type text check (id_type in ('ghana_card', 'passport', 'voters_id', 'drivers_license', 'residence_permit')),
  id_number text check (char_length(id_number) <= 40),
  id_front_path text,
  id_back_path text,
  selfie_path text,
  about text check (char_length(about) <= 1500),
  review_note text,
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index seller_applications_status_idx on public.seller_applications (status, submitted_at);
create trigger seller_applications_updated before update on public.seller_applications
  for each row execute function public.tg_set_updated_at();

alter table public.seller_applications enable row level security;

-- Identity documents are readable only by the applicant and identity verifiers.
create policy seller_app_read on public.seller_applications for select
  using (user_id = auth.uid() or public.has_role('business_verifier'));
create policy seller_app_insert on public.seller_applications for insert
  with check (user_id = auth.uid() and status = 'draft');
create policy seller_app_update_own on public.seller_applications for update
  using (user_id = auth.uid() and status in ('draft', 'changes_requested'))
  with check (user_id = auth.uid() and status in ('draft', 'changes_requested'));

revoke update on public.seller_applications from anon, authenticated;
grant update (seller_kind, full_legal_name, profession, business_name, phone, whatsapp, country_of_origin,
              region_of_origin, city_id, address, id_type, id_number, id_front_path, id_back_path,
              selfie_path, about) on public.seller_applications to authenticated;

-- Submitting is a function so completeness and verification rules cannot be skipped.
create or replace function public.submit_seller_application()
returns void language plpgsql security definer set search_path = public, auth
as $$
declare
  _uid uuid := auth.uid();
  a public.seller_applications;
  u auth.users;
begin
  if _uid is null then raise exception 'not_authenticated'; end if;
  select * into a from public.seller_applications where user_id = _uid for update;
  if not found then raise exception 'application_missing'; end if;
  if a.status not in ('draft', 'changes_requested') then raise exception 'application_locked'; end if;

  select * into u from auth.users where id = _uid;
  if u.email_confirmed_at is null then raise exception 'email_not_verified'; end if;
  if public.setting_int('require_phone_otp', 0) = 1 and u.phone_confirmed_at is null then
    raise exception 'phone_not_verified';
  end if;

  if a.seller_kind is null or coalesce(a.full_legal_name, '') = '' or coalesce(a.profession, '') = ''
     or a.phone is null or coalesce(a.country_of_origin, '') = '' or a.city_id is null
     or coalesce(a.address, '') = '' or a.id_type is null or coalesce(a.id_number, '') = ''
     or a.id_front_path is null or a.selfie_path is null then
    raise exception 'application_incomplete';
  end if;
  if a.id_type <> 'passport' and a.id_back_path is null and a.id_type in ('ghana_card', 'drivers_license', 'voters_id') then
    raise exception 'application_incomplete';
  end if;

  update public.seller_applications
    set status = 'submitted', submitted_at = now(), review_note = null
    where id = a.id;
  perform public._audit('seller_application.submitted', 'seller_application', a.id::text);
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Approved sellers and payout accounts
-- ---------------------------------------------------------------------
create table public.seller_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'suspended')),
  display_name text check (char_length(display_name) between 2 and 80),
  approved_at timestamptz not null default now(),
  approved_by uuid references public.profiles (id),
  setup_completed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.seller_accounts enable row level security;
create policy seller_accounts_read on public.seller_accounts for select
  using (user_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.seller_accounts from anon, authenticated;

create table public.seller_payout_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  method text not null check (method in ('momo', 'bank')),
  provider text not null check (char_length(provider) between 2 and 60),   -- MTN, Telecel, AirtelTigo or the bank
  account_name text not null check (char_length(account_name) between 2 and 120),
  account_number text not null check (account_number ~ '^[0-9 ]{8,24}$'),
  status text not null default 'unverified' check (status in ('unverified', 'verified', 'rejected')),
  updated_at timestamptz not null default now()
);
alter table public.seller_payout_accounts enable row level security;
create policy payout_own_read on public.seller_payout_accounts for select
  using (user_id = auth.uid() or public.has_role('finance_admin'));
create policy payout_own_insert on public.seller_payout_accounts for insert
  with check (user_id = auth.uid() and status = 'unverified'
              and exists (select 1 from public.seller_accounts s where s.user_id = auth.uid() and s.status = 'active'));
create policy payout_own_update on public.seller_payout_accounts for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.seller_payout_accounts from anon, authenticated;
grant update (method, provider, account_name, account_number) on public.seller_payout_accounts to authenticated;

-- Changing payout details always puts the account back to "unverified".
create or replace function public.tg_payout_reset()
returns trigger language plpgsql as $$
begin
  if (new.method, new.provider, new.account_name, new.account_number)
     is distinct from (old.method, old.provider, old.account_name, old.account_number) then
    new.status := 'unverified';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger payout_reset before update on public.seller_payout_accounts
  for each row execute function public.tg_payout_reset();

create or replace function public.is_approved_seller(_user uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.seller_accounts
    where user_id = _user and status = 'active' and setup_completed_at is not null
  );
$$;

create or replace function public.seller_successful_sales(_user uuid)
returns int language sql stable security definer set search_path = public
as $$ select count(*)::int from public.orders where seller_id = _user and status = 'COMPLETED'; $$;

-- Seller finishes account set-up (display name + payout details present).
create or replace function public.complete_seller_setup(_display_name text)
returns void language plpgsql security definer set search_path = public
as $$
declare _uid uuid := auth.uid();
begin
  if _uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.seller_accounts where user_id = _uid and status = 'active') then
    raise exception 'not_a_seller';
  end if;
  if not exists (select 1 from public.seller_payout_accounts where user_id = _uid) then
    raise exception 'payout_missing';
  end if;
  if char_length(trim(coalesce(_display_name, ''))) < 2 then raise exception 'invalid_form'; end if;
  update public.seller_accounts
    set display_name = left(trim(_display_name), 80),
        setup_completed_at = coalesce(setup_completed_at, now())
    where user_id = _uid;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Admin review of applications
-- ---------------------------------------------------------------------
create or replace function public.review_seller_application(_id uuid, _decision text, _note text default null)
returns void language plpgsql security definer set search_path = public
as $$
declare a public.seller_applications;
begin
  if not public.has_role('business_verifier') then raise exception 'not_allowed'; end if;
  select * into a from public.seller_applications where id = _id for update;
  if not found then raise exception 'not_found'; end if;
  if a.status <> 'submitted' then raise exception 'application_not_pending'; end if;
  if a.user_id = auth.uid() then raise exception 'cannot_review_own'; end if;
  if _decision not in ('approve', 'reject', 'changes') then raise exception 'invalid_decision'; end if;
  if _decision <> 'approve' and char_length(trim(coalesce(_note, ''))) < 3 then raise exception 'note_required'; end if;

  update public.seller_applications
    set status = case _decision when 'approve' then 'approved' when 'reject' then 'rejected' else 'changes_requested' end,
        review_note = nullif(trim(_note), ''), reviewed_by = auth.uid(), reviewed_at = now()
    where id = _id;

  if _decision = 'approve' then
    insert into public.seller_accounts (user_id, approved_by) values (a.user_id, auth.uid())
    on conflict (user_id) do update set status = 'active', approved_by = auth.uid(), approved_at = now();
    perform public._notify(a.user_id, 'seller_approved');
  elsif _decision = 'reject' then
    perform public._notify(a.user_id, 'seller_rejected', jsonb_build_object('note', trim(_note)));
  else
    perform public._notify(a.user_id, 'seller_changes', jsonb_build_object('note', trim(_note)));
  end if;
  perform public._audit('seller_application.' || _decision, 'seller_application', _id::text);
end;
$$;

-- Super admins can make a test seller instantly (audit-logged). Real sellers go through the application.
create or replace function public.admin_grant_seller(_user uuid, _name text default 'Boutique test')
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.has_role('super_admin') then raise exception 'not_allowed'; end if;
  insert into public.seller_accounts (user_id, approved_by, display_name, setup_completed_at)
  values (_user, auth.uid(), _name, now())
  on conflict (user_id) do update set status = 'active', setup_completed_at = coalesce(public.seller_accounts.setup_completed_at, now());
  perform public._audit('seller.granted', 'seller_account', _user::text);
end;
$$;

-- Suspend / reinstate a seller.
create or replace function public.admin_set_seller_status(_user uuid, _status text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not public.has_role('business_verifier') then raise exception 'not_allowed'; end if;
  if _status not in ('active', 'suspended') then raise exception 'invalid_decision'; end if;
  update public.seller_accounts set status = _status where user_id = _user;
  if _status = 'suspended' then
    update public.products set status = 'paused' where seller_id = _user and status = 'active';
  end if;
  perform public._audit('seller.' || _status, 'seller_account', _user::text);
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Product rules: approval, domain, locking
-- ---------------------------------------------------------------------
create or replace function public.tg_products_rules()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  _actor uuid := auth.uid();
  _dom text;
  _needs_review boolean;
  _content_changed boolean := false;
begin
  -- Services and products live in their own category domains. Food is never allowed.
  select domain into _dom from public.categories where id = new.category_id;
  if _dom is distinct from new.kind then raise exception 'category_domain_mismatch'; end if;

  if new.kind = 'service' then
    new.quantity := 1; new.condition := 'new'; new.delivery_available := false; new.pickup_available := true;
  elsif new.price_type <> 'fixed' then
    new.price_type := 'fixed';
  end if;

  -- Trusted code (SQL editor, service role) has no auth.uid(): rules below are for end users.
  if _actor is null then return new; end if;

  -- A moderator acting on someone else's listing: allowed, handled by moderate_product().
  if tg_op = 'UPDATE' and public.has_role('marketplace_moderator') and old.seller_id <> _actor then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not public.is_approved_seller(new.seller_id) then raise exception 'seller_not_approved'; end if;
    new.approved_at := null; new.moderation_note := null; new.moderated_by := null; new.moderated_at := null;
  else
    if old.status = 'removed' then raise exception 'product_locked'; end if;
    new.approved_at := old.approved_at; new.moderation_note := old.moderation_note;
    new.moderated_by := old.moderated_by; new.moderated_at := old.moderated_at;
    _content_changed := (new.title, new.description, new.price_pesewas, new.category_id, new.kind, new.specs)
                        is distinct from (old.title, old.description, old.price_pesewas, old.category_id, old.kind, old.specs);
    if _content_changed and public.seller_successful_sales(new.seller_id) < public.setting_int('auto_approve_after_sales', 100) then
      new.approved_at := null;     -- edited content must be reviewed again
    end if;
  end if;

  _needs_review := public.seller_successful_sales(new.seller_id) < public.setting_int('auto_approve_after_sales', 100);

  -- A rejected listing that the seller fixes goes back to the review queue, whatever the seller's level.
  if tg_op = 'UPDATE' and old.status = 'rejected' and new.status in ('rejected', 'active') then
    new.status := 'pending_review'; new.approved_at := null;
    return new;
  end if;

  if new.status = 'active' and _needs_review and new.approved_at is null then
    new.status := 'pending_review';
  end if;
  if new.status = 'active' and not _needs_review and new.approved_at is null then
    new.approved_at := now();      -- trusted seller (100+ sales): live immediately
  end if;
  return new;
end;
$$;

drop trigger if exists products_rules on public.products;
create trigger products_rules before insert or update on public.products
  for each row execute function public.tg_products_rules();

-- Policies: sellers may insert/edit while approved; pending/rejected states are visible to the owner.
drop policy if exists products_insert on public.products;
drop policy if exists products_update_own on public.products;
drop policy if exists products_delete_own on public.products;

create policy products_insert on public.products for insert
  with check (
    seller_id = auth.uid()
    and status in ('draft', 'active', 'pending_review')
    and (business_id is null or public.is_business_member(business_id))
  );
create policy products_update_own on public.products for update
  using (seller_id = auth.uid() and status <> 'removed')
  with check (seller_id = auth.uid() and status in ('draft', 'active', 'paused', 'sold', 'pending_review'));
create policy products_delete_own on public.products for delete using (seller_id = auth.uid());
create policy products_delete_mod on public.products for delete using (public.has_role('marketplace_moderator'));

grant update (kind, price_type) on public.products to authenticated;

-- Moderation: approve / reject / revoke, always with an audit trail and a notification.
create or replace function public.moderate_product(_id uuid, _decision text, _note text default null)
returns void language plpgsql security definer set search_path = public
as $$
declare p public.products;
begin
  if not public.has_role('marketplace_moderator') then raise exception 'not_allowed'; end if;
  select * into p from public.products where id = _id for update;
  if not found then raise exception 'not_found'; end if;
  if p.seller_id = auth.uid() then raise exception 'cannot_review_own'; end if;
  if _decision not in ('approve', 'reject', 'revoke') then raise exception 'invalid_decision'; end if;
  if _decision <> 'approve' and char_length(trim(coalesce(_note, ''))) < 3 then raise exception 'note_required'; end if;

  if _decision = 'approve' then
    if p.status not in ('pending_review', 'rejected', 'removed', 'paused') then raise exception 'invalid_state'; end if;
    update public.products set status = 'active', approved_at = now(), moderation_note = null,
           moderated_by = auth.uid(), moderated_at = now() where id = _id;
    perform public._notify(p.seller_id, 'product_approved', jsonb_build_object('product_id', _id, 'title', p.title));
  elsif _decision = 'reject' then
    update public.products set status = 'rejected', moderation_note = trim(_note),
           moderated_by = auth.uid(), moderated_at = now() where id = _id;
    perform public._notify(p.seller_id, 'product_rejected', jsonb_build_object('product_id', _id, 'title', p.title, 'note', trim(_note)));
  else
    update public.products set status = 'removed', moderation_note = trim(_note),
           moderated_by = auth.uid(), moderated_at = now() where id = _id;
    perform public._notify(p.seller_id, 'product_removed', jsonb_build_object('product_id', _id, 'title', p.title, 'note', trim(_note)));
  end if;
  perform public._audit('product.' || _decision, 'product', _id::text, jsonb_build_object('note', _note));
end;
$$;

-- Services cannot be bought through checkout (no stock, no delivery): block at the order layer.
create or replace function public.tg_order_items_no_services()
returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.products where id = new.product_id and kind = 'service') then
    raise exception 'product_unavailable';
  end if;
  return new;
end;
$$;
drop trigger if exists order_items_no_services on public.order_items;
create trigger order_items_no_services before insert on public.order_items
  for each row execute function public.tg_order_items_no_services();

-- ---------------------------------------------------------------------
-- 9. Service requests (buyer -> seller leads)
-- ---------------------------------------------------------------------
create table public.service_requests (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.products (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  message text not null check (char_length(message) between 5 and 1500),
  phone text not null check (phone ~ '^\+?[0-9 ]{9,16}$'),
  status text not null default 'new' check (status in ('new', 'seen', 'closed')),
  created_at timestamptz not null default now()
);
create index service_requests_service_idx on public.service_requests (service_id, created_at desc);
create index service_requests_buyer_idx on public.service_requests (buyer_id, created_at desc);
alter table public.service_requests enable row level security;

create policy service_requests_read on public.service_requests for select using (
  buyer_id = auth.uid()
  or exists (select 1 from public.products p where p.id = service_id and p.seller_id = auth.uid())
);
create policy service_requests_insert on public.service_requests for insert with check (
  buyer_id = auth.uid()
  and exists (select 1 from public.products p
              where p.id = service_id and p.kind = 'service' and p.status = 'active' and p.seller_id <> auth.uid())
);
create policy service_requests_seller_update on public.service_requests for update
  using (exists (select 1 from public.products p where p.id = service_id and p.seller_id = auth.uid()))
  with check (exists (select 1 from public.products p where p.id = service_id and p.seller_id = auth.uid()));
revoke update on public.service_requests from anon, authenticated;
grant update (status) on public.service_requests to authenticated;

-- A seller is told when a request arrives.
create or replace function public.tg_service_request_notify()
returns trigger language plpgsql security definer set search_path = public
as $$
declare p public.products;
begin
  select * into p from public.products where id = new.service_id;
  perform public._notify(p.seller_id, 'service_request', jsonb_build_object('service_id', p.id, 'title', p.title));
  return new;
end;
$$;
create trigger service_request_notify after insert on public.service_requests
  for each row execute function public.tg_service_request_notify();

-- ---------------------------------------------------------------------
-- 10. Private storage for identity documents
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kyc-documents', 'kyc-documents', false, 6291456, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy "kyc own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'kyc-documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "kyc own read" on storage.objects for select to authenticated
  using (bucket_id = 'kyc-documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "kyc own replace" on storage.objects for delete to authenticated
  using (bucket_id = 'kyc-documents' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- 11. Function privileges
-- ---------------------------------------------------------------------
revoke execute on function public.submit_seller_application() from public, anon;
revoke execute on function public.complete_seller_setup(text) from public, anon;
revoke execute on function public.review_seller_application(uuid, text, text) from public, anon;
revoke execute on function public.admin_grant_seller(uuid, text) from public, anon;
revoke execute on function public.admin_set_seller_status(uuid, text) from public, anon;
revoke execute on function public.moderate_product(uuid, text, text) from public, anon;
grant execute on function public.submit_seller_application() to authenticated;
grant execute on function public.complete_seller_setup(text) to authenticated;
grant execute on function public.review_seller_application(uuid, text, text) to authenticated;
grant execute on function public.admin_grant_seller(uuid, text) to authenticated;
grant execute on function public.admin_set_seller_status(uuid, text) to authenticated;
grant execute on function public.moderate_product(uuid, text, text) to authenticated;
grant execute on function public.is_approved_seller(uuid) to authenticated, anon;
grant execute on function public.seller_successful_sales(uuid) to authenticated;

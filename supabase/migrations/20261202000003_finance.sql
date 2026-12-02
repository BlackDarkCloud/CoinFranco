-- =====================================================================
-- LCFG · Migration 3 · Orders + centralized financial engine
--
-- Principles
--  * Amounts are integer pesewas.
--  * Clients never write orders, payments or ledger rows directly:
--    every state change goes through a SECURITY DEFINER function below.
--  * The ledger is double-entry and append-only. Corrections are new
--    reversing entries, never edits.
--  * Merchant funds awaiting settlement are liabilities, not LCFG revenue.
-- =====================================================================

create type public.order_status as enum (
  'AWAITING_PAYMENT',
  'PAYMENT_CONFIRMED',   -- paid, waiting for seller acceptance
  'ACCEPTED',
  'REJECTED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',           -- seller's claim; buyer still has to confirm
  'COMPLETED',
  'CANCELLED',
  'DISPUTED',
  'REFUNDED'
);

-- ---------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  type text not null default 'product' check (type in ('product', 'food')),
  buyer_id uuid not null references public.profiles (id),
  seller_id uuid not null references public.profiles (id),
  business_id uuid references public.businesses (id),
  city_id smallint references public.cities (id),
  fulfilment text not null check (fulfilment in ('delivery', 'pickup')),
  delivery_address text check (char_length(delivery_address) <= 500),
  buyer_phone text,
  notes text check (char_length(notes) <= 500),
  status public.order_status not null default 'AWAITING_PAYMENT',
  subtotal_pesewas bigint not null check (subtotal_pesewas > 0),
  delivery_fee_pesewas bigint not null default 0 check (delivery_fee_pesewas >= 0),
  total_pesewas bigint not null check (total_pesewas > 0),
  currency text not null default 'GHS',
  delivery_otp text,                    -- shown to the buyer, typed by the courier/seller
  paid_at timestamptz,
  delivered_at timestamptz,
  auto_confirm_at timestamptz,          -- buyer silence after this = confirmation (scheduled job)
  completed_at timestamptz,
  eligible_at timestamptz,              -- end of dispute hold; proceeds become payable
  released_at timestamptz,              -- proceeds moved to "eligible"
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_pesewas = subtotal_pesewas + delivery_fee_pesewas),
  check (buyer_id <> seller_id)
);
create index orders_buyer_idx on public.orders (buyer_id, created_at desc);
create index orders_seller_idx on public.orders (seller_id, created_at desc);
create index orders_status_idx on public.orders (status);
create trigger orders_updated before update on public.orders
  for each row execute function public.tg_set_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  product_id uuid references public.products (id) on delete set null,
  title_snapshot text not null,
  category_id uuid not null references public.categories (id),
  unit_price_pesewas bigint not null check (unit_price_pesewas > 0),
  quantity int not null check (quantity > 0),
  line_total_pesewas bigint not null,
  check (line_total_pesewas = unit_price_pesewas * quantity)
);
create index order_items_order_idx on public.order_items (order_id);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id),
  from_status public.order_status,
  to_status public.order_status not null,
  actor_id uuid,
  actor_role text not null,              -- buyer | seller | admin | system | provider
  note text,
  created_at timestamptz not null default now()
);
create index order_history_order_idx on public.order_status_history (order_id, created_at);

create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  opened_by uuid not null references public.profiles (id),
  reason text not null check (reason in
    ('not_received', 'wrong_item', 'damaged', 'missing_items', 'food_problem', 'other')),
  description text not null check (char_length(description) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'resolved_refund', 'resolved_release', 'rejected')),
  resolution_note text,
  resolved_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index disputes_one_open_per_order on public.disputes (order_id) where status = 'open';

-- ---------------------------------------------------------------------
-- Commission rules (products and food share this table; the category's
-- domain tells them apart). Rates in basis points: 500 = 5.00 %.
-- ---------------------------------------------------------------------
create table public.commission_rules (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id),
  rate_bps int not null check (rate_bps between 0 and 10000),
  min_pesewas bigint check (min_pesewas >= 0),
  max_pesewas bigint check (max_pesewas >= 0),
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to > effective_from),
  check (max_pesewas is null or min_pesewas is null or max_pesewas >= min_pesewas),
  exclude using gist (
    category_id with =,
    tstzrange(effective_from, effective_to) with &&
  ) where (is_active)
);

-- Rule for a category at a moment; falls back to parent categories.
create or replace function public.commission_rule_for(_category uuid, _at timestamptz)
returns public.commission_rules
language plpgsql stable security definer set search_path = public
as $$
declare
  _cat uuid := _category;
  _rule public.commission_rules;
  _depth int := 0;
begin
  while _cat is not null and _depth < 10 loop
    select * into _rule from public.commission_rules r
    where r.category_id = _cat and r.is_active
      and r.effective_from <= _at and (r.effective_to is null or r.effective_to > _at)
    limit 1;
    if found then return _rule; end if;
    select parent_id into _cat from public.categories where id = _cat;
    _depth := _depth + 1;
  end loop;
  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- Payments and webhooks
-- ---------------------------------------------------------------------
create table public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  purpose text not null check (purpose in ('order', 'promotion')),
  order_id uuid references public.orders (id),
  payer_id uuid not null references public.profiles (id),
  provider text not null default 'paystack',
  reference text not null,
  amount_pesewas bigint not null check (amount_pesewas > 0),
  currency text not null default 'GHS',
  status text not null default 'initialized'
    check (status in ('initialized', 'success', 'failed', 'abandoned', 'amount_mismatch')),
  provider_transaction_id text,
  channel text,
  paid_at timestamptz,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, reference)
);
create index payment_tx_order_idx on public.payment_transactions (order_id);
create trigger payment_tx_updated before update on public.payment_transactions
  for each row execute function public.tg_set_updated_at();

create table public.webhook_events (
  id bigint generated always as identity primary key,
  provider text not null,
  event_id text not null,
  event_type text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  result text,
  unique (provider, event_id)
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  payment_id uuid not null references public.payment_transactions (id),
  amount_pesewas bigint not null check (amount_pesewas > 0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'processed', 'failed')),
  provider_refund_id text,
  requested_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

-- ---------------------------------------------------------------------
-- Double-entry ledger
-- ---------------------------------------------------------------------
create table public.ledger_accounts (
  code text primary key,
  name text not null,
  kind text not null check (kind in ('asset', 'liability', 'revenue', 'expense'))
);

insert into public.ledger_accounts (code, name, kind) values
  ('provider_clearing',          'Funds held at payment provider',          'asset'),
  ('merchant_funds_awaiting',    'Merchant funds awaiting settlement',      'liability'),
  ('seller_payable_pending',     'Seller payable — in dispute hold',        'liability'),
  ('seller_payable_eligible',    'Seller payable — eligible for payout',    'liability'),
  ('refunds_payable',            'Refunds owed to buyers',                  'liability'),
  ('commission_revenue_product', 'LCFG commission revenue — products',      'revenue'),
  ('commission_revenue_food',    'LCFG commission revenue — food',          'revenue'),
  ('promotion_revenue',          'LCFG promotion revenue',                  'revenue'),
  ('provider_fees',              'Payment provider fees',                   'expense');

create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  source_type text not null,          -- payment | order | refund | payout | adjustment
  source_id uuid not null,
  event text not null,                -- captured | completed | released | reversed ...
  memo text,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (source_type, source_id, event)   -- the same event can never post twice
);

create table public.ledger_lines (
  id bigint generated always as identity primary key,
  entry_id uuid not null references public.ledger_entries (id),
  account_code text not null references public.ledger_accounts (code),
  seller_id uuid references public.profiles (id),
  order_id uuid references public.orders (id),
  debit_pesewas bigint not null default 0 check (debit_pesewas >= 0),
  credit_pesewas bigint not null default 0 check (credit_pesewas >= 0),
  check ((debit_pesewas = 0) <> (credit_pesewas = 0))
);
create index ledger_lines_entry_idx on public.ledger_lines (entry_id);
create index ledger_lines_seller_idx on public.ledger_lines (seller_id, account_code);
create index ledger_lines_order_idx on public.ledger_lines (order_id);

-- Every entry must balance (checked at commit).
create or replace function public.tg_ledger_balanced()
returns trigger language plpgsql as $$
declare
  _d bigint; _c bigint;
begin
  select coalesce(sum(debit_pesewas), 0), coalesce(sum(credit_pesewas), 0)
    into _d, _c from public.ledger_lines where entry_id = new.entry_id;
  if _d <> _c then
    raise exception 'Ledger entry % is unbalanced (debit %, credit %)', new.entry_id, _d, _c;
  end if;
  return null;
end;
$$;
create constraint trigger ledger_balanced after insert on public.ledger_lines
  deferrable initially deferred for each row execute function public.tg_ledger_balanced();

-- Append-only.
create or replace function public.tg_ledger_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'Ledger rows are immutable. Post a reversing entry instead.';
end;
$$;
create trigger ledger_entries_immutable before update or delete on public.ledger_entries
  for each row execute function public.tg_ledger_immutable();
create trigger ledger_lines_immutable before update or delete on public.ledger_lines
  for each row execute function public.tg_ledger_immutable();

-- Commission actually charged, per order line, with the rate used.
create table public.commission_transactions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  order_item_id uuid not null unique references public.order_items (id),
  category_id uuid not null references public.categories (id),
  rule_id uuid references public.commission_rules (id),
  rate_bps int not null,
  base_pesewas bigint not null,
  commission_pesewas bigint not null check (commission_pesewas >= 0),
  ledger_entry_id uuid references public.ledger_entries (id),
  created_at timestamptz not null default now()
);
create index commission_tx_order_idx on public.commission_transactions (order_id);

-- Seller balances are always derived from the ledger, never stored.
create view public.seller_balances with (security_invoker = true) as
select
  seller_id,
  coalesce(sum(credit_pesewas - debit_pesewas) filter (where account_code = 'seller_payable_pending'), 0) as pending_pesewas,
  coalesce(sum(credit_pesewas - debit_pesewas) filter (where account_code = 'seller_payable_eligible'), 0) as eligible_pesewas
from public.ledger_lines
where seller_id is not null
group by seller_id;

-- =====================================================================
-- Internal helpers (not callable by clients)
-- =====================================================================
create or replace function public._log_status(_order uuid, _from public.order_status, _to public.order_status,
                                              _actor uuid, _role text, _note text default null)
returns void language sql security definer set search_path = public
as $$
  insert into public.order_status_history (order_id, from_status, to_status, actor_id, actor_role, note)
  values (_order, _from, _to, _actor, _role, _note);
$$;

create or replace function public._post(_source_type text, _source uuid, _event text, _memo text,
                                        _lines jsonb, _actor uuid default null)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  _entry uuid;
  _l jsonb;
begin
  insert into public.ledger_entries (source_type, source_id, event, memo, created_by)
  values (_source_type, _source, _event, _memo, _actor)
  returning id into _entry;

  for _l in select * from jsonb_array_elements(_lines) loop
    if coalesce((_l ->> 'amount')::bigint, 0) = 0 then continue; end if;
    insert into public.ledger_lines (entry_id, account_code, seller_id, order_id, debit_pesewas, credit_pesewas)
    values (
      _entry,
      _l ->> 'account',
      nullif(_l ->> 'seller', '')::uuid,
      nullif(_l ->> 'order', '')::uuid,
      case when _l ->> 'side' = 'debit' then (_l ->> 'amount')::bigint else 0 end,
      case when _l ->> 'side' = 'credit' then (_l ->> 'amount')::bigint else 0 end
    );
  end loop;
  return _entry;
end;
$$;

-- Completes an order: posts commission and seller proceeds. Idempotent.
create or replace function public._complete_order(_order uuid, _actor uuid, _role text, _note text)
returns void language plpgsql security definer set search_path = public
as $$
declare
  o public.orders;
  it record;
  r public.commission_rules;
  _base bigint;
  _comm bigint;
  _total_comm bigint := 0;
  _hold int;
  _entry uuid;
  _rev_account text;
begin
  select * into o from public.orders where id = _order for update;
  if o.status = 'COMPLETED' then return; end if;
  if o.status not in ('READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED') then
    raise exception 'Order % cannot be completed from status %', o.order_number, o.status;
  end if;

  _rev_account := case when o.type = 'food' then 'commission_revenue_food' else 'commission_revenue_product' end;

  _entry := public._post('order', o.id, 'completed', 'Order completed: ' || o.order_number, '[]'::jsonb, _actor);

  for it in select * from public.order_items where order_id = o.id loop
    r := public.commission_rule_for(it.category_id, coalesce(o.paid_at, o.created_at));
    _base := it.line_total_pesewas;
    if r.id is null then
      _comm := 0;
    else
      _comm := (_base * r.rate_bps + 5000) / 10000;   -- rounded to nearest pesewa
      if r.min_pesewas is not null then _comm := greatest(_comm, r.min_pesewas); end if;
      if r.max_pesewas is not null then _comm := least(_comm, r.max_pesewas); end if;
      _comm := least(_comm, _base);
    end if;

    insert into public.commission_transactions
      (order_id, order_item_id, category_id, rule_id, rate_bps, base_pesewas, commission_pesewas, ledger_entry_id)
    values (o.id, it.id, it.category_id, r.id, coalesce(r.rate_bps, 0), _base, _comm, _entry);

    _total_comm := _total_comm + _comm;
  end loop;

  -- Dr merchant funds (full amount) / Cr commission revenue / Cr seller payable (net)
  insert into public.ledger_lines (entry_id, account_code, seller_id, order_id, debit_pesewas, credit_pesewas) values
    (_entry, 'merchant_funds_awaiting', o.seller_id, o.id, o.total_pesewas, 0),
    (_entry, 'seller_payable_pending', o.seller_id, o.id, 0, o.total_pesewas - _total_comm);
  if _total_comm > 0 then
    insert into public.ledger_lines (entry_id, account_code, seller_id, order_id, debit_pesewas, credit_pesewas)
    values (_entry, _rev_account, o.seller_id, o.id, 0, _total_comm);
  end if;

  _hold := case when o.type = 'food'
                then public.setting_int('food_hold_hours', 12)
                else public.setting_int('product_hold_hours', 48) end;

  update public.orders
     set status = 'COMPLETED', completed_at = now(), eligible_at = now() + make_interval(hours => _hold)
   where id = o.id;
  perform public._log_status(o.id, o.status, 'COMPLETED', _actor, _role, _note);
end;
$$;

-- =====================================================================
-- Client-callable functions (authenticated users)
-- =====================================================================

-- Creates an order from the DB price (never the client's) and a payment record.
create or replace function public.create_product_order(
  _product uuid,
  _quantity int,
  _city smallint,
  _fulfilment text,
  _delivery_address text default null,
  _phone text default null,
  _notes text default null
)
returns table (order_id uuid, order_number text, reference text, amount_pesewas bigint)
language plpgsql security definer set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  p public.products;
  _order uuid;
  _number text;
  _ref text;
  _subtotal bigint;
begin
  if _uid is null then raise exception 'not_authenticated'; end if;
  if _quantity is null or _quantity < 1 or _quantity > 100 then raise exception 'invalid_quantity'; end if;
  if _fulfilment not in ('delivery', 'pickup') then raise exception 'invalid_fulfilment'; end if;

  select * into p from public.products where id = _product for share;
  if not found or p.status <> 'active' then raise exception 'product_unavailable'; end if;
  if p.seller_id = _uid then raise exception 'cannot_buy_own_product'; end if;
  if p.quantity < _quantity then raise exception 'insufficient_stock'; end if;
  if not exists (select 1 from public.product_cities where product_id = p.id and city_id = _city) then
    raise exception 'city_not_available';
  end if;
  if _fulfilment = 'delivery' and not p.delivery_available then raise exception 'delivery_not_available'; end if;
  if _fulfilment = 'pickup' and not p.pickup_available then raise exception 'pickup_not_available'; end if;
  if _fulfilment = 'delivery' and coalesce(trim(_delivery_address), '') = '' then
    raise exception 'delivery_address_required';
  end if;

  _subtotal := p.price_pesewas * _quantity;
  _number := 'LCFG-' || to_char(now() at time zone 'Africa/Accra', 'YYMMDD') || '-'
             || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  _ref := 'lcfg_' || replace(gen_random_uuid()::text, '-', '');

  insert into public.orders (order_number, type, buyer_id, seller_id, business_id, city_id, fulfilment,
                             delivery_address, buyer_phone, notes, subtotal_pesewas, total_pesewas, delivery_otp)
  values (_number, 'product', _uid, p.seller_id, p.business_id, _city, _fulfilment,
          nullif(trim(_delivery_address), ''), nullif(trim(_phone), ''), nullif(trim(_notes), ''),
          _subtotal, _subtotal, lpad((floor(random() * 1000000))::int::text, 6, '0'))
  returning id into _order;

  insert into public.order_items (order_id, product_id, title_snapshot, category_id,
                                  unit_price_pesewas, quantity, line_total_pesewas)
  values (_order, p.id, p.title, p.category_id, p.price_pesewas, _quantity, _subtotal);

  insert into public.payment_transactions (purpose, order_id, payer_id, reference, amount_pesewas)
  values ('order', _order, _uid, _ref, _subtotal);

  perform public._log_status(_order, null, 'AWAITING_PAYMENT', _uid, 'buyer');

  return query select _order, _number, _ref, _subtotal;
end;
$$;

-- Seller moves an order forward. Sellers can never complete or settle.
create or replace function public.seller_update_order(_order uuid, _to public.order_status,
                                                      _note text default null, _otp text default null)
returns void language plpgsql security definer set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  o public.orders;
  _ok boolean;
  _auto int;
begin
  select * into o from public.orders where id = _order for update;
  if not found or o.seller_id <> _uid then raise exception 'not_allowed'; end if;

  _ok := (o.status, _to) in (
    ('PAYMENT_CONFIRMED'::public.order_status, 'ACCEPTED'::public.order_status),
    ('PAYMENT_CONFIRMED', 'REJECTED'),
    ('ACCEPTED', 'PREPARING'),
    ('ACCEPTED', 'REJECTED'),
    ('PREPARING', 'READY_FOR_PICKUP'),
    ('PREPARING', 'OUT_FOR_DELIVERY'),
    ('READY_FOR_PICKUP', 'DELIVERED'),
    ('OUT_FOR_DELIVERY', 'DELIVERED')
  );
  if not _ok then raise exception 'invalid_transition'; end if;

  if _to = 'DELIVERED' then
    -- Delivery OTP from the buyer completes the order immediately.
    if _otp is not null and _otp = o.delivery_otp then
      update public.orders set status = 'DELIVERED', delivered_at = now() where id = o.id;
      perform public._log_status(o.id, o.status, 'DELIVERED', _uid, 'seller', 'OTP verified');
      perform public._complete_order(o.id, _uid, 'system', 'Completed by buyer delivery OTP');
      return;
    elsif _otp is not null then
      raise exception 'invalid_otp';
    end if;
    _auto := case when o.type = 'food'
                  then public.setting_int('food_auto_confirm_hours', 3)
                  else public.setting_int('product_auto_confirm_hours', 72) end;
    update public.orders
       set status = 'DELIVERED', delivered_at = now(), auto_confirm_at = now() + make_interval(hours => _auto)
     where id = o.id;
  elsif _to = 'REJECTED' then
    update public.orders set status = 'REJECTED' where id = o.id;
    -- Put stock back and queue a full refund for an admin to process.
    update public.products p set quantity = p.quantity + oi.quantity,
           status = case when p.status = 'sold' then 'active' else p.status end
      from public.order_items oi where oi.order_id = o.id and oi.product_id = p.id;
    insert into public.refunds (order_id, payment_id, amount_pesewas, reason, requested_by)
    select o.id, pt.id, pt.amount_pesewas, 'seller_rejected', _uid
      from public.payment_transactions pt where pt.order_id = o.id and pt.status = 'success';
  else
    update public.orders set status = _to where id = o.id;
  end if;

  perform public._log_status(o.id, o.status, _to, _uid, 'seller', _note);
end;
$$;

-- Buyer confirms receipt -> COMPLETED.
create or replace function public.buyer_confirm_receipt(_order uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = _order;
  if not found or o.buyer_id <> auth.uid() then raise exception 'not_allowed'; end if;
  perform public._complete_order(_order, auth.uid(), 'buyer', 'Buyer confirmed receipt');
end;
$$;

-- Buyer opens a dispute. Proceeds are frozen until an admin resolves it.
create or replace function public.open_dispute(_order uuid, _reason text, _description text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  o public.orders;
  _id uuid;
begin
  select * into o from public.orders where id = _order for update;
  if not found or o.buyer_id <> auth.uid() then raise exception 'not_allowed'; end if;
  if not (
    o.status in ('PAYMENT_CONFIRMED', 'ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED')
    or (o.status = 'COMPLETED' and o.released_at is null and o.eligible_at > now())
  ) then
    raise exception 'dispute_window_closed';
  end if;

  insert into public.disputes (order_id, opened_by, reason, description)
  values (o.id, auth.uid(), _reason, _description) returning id into _id;
  update public.orders set status = 'DISPUTED' where id = o.id;
  perform public._log_status(o.id, o.status, 'DISPUTED', auth.uid(), 'buyer', _reason);
  return _id;
end;
$$;

-- Finance admin sets a new commission rate from a date. Old rates stay for history.
create or replace function public.admin_set_commission_rule(_category uuid, _rate_bps int,
  _min bigint default null, _max bigint default null, _from timestamptz default now())
returns uuid language plpgsql security definer set search_path = public
as $$
declare
  _id uuid;
begin
  if not public.has_role('finance_admin') then raise exception 'not_allowed'; end if;
  if _from < now() - interval '5 minutes' then raise exception 'cannot_backdate_rules'; end if;

  -- Close the rule that is open at _from (and drop future-dated ones it would overlap).
  update public.commission_rules
     set effective_to = _from
   where category_id = _category and is_active
     and effective_from < _from and (effective_to is null or effective_to > _from);
  update public.commission_rules
     set is_active = false
   where category_id = _category and is_active and effective_from >= _from;

  insert into public.commission_rules (category_id, rate_bps, min_pesewas, max_pesewas, effective_from, created_by)
  values (_category, _rate_bps, _min, _max, _from, auth.uid())
  returning id into _id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, data)
  values (auth.uid(), 'commission_rule.set', 'category', _category::text,
          jsonb_build_object('rate_bps', _rate_bps, 'min', _min, 'max', _max, 'from', _from, 'rule_id', _id));
  return _id;
end;
$$;

-- =====================================================================
-- Server-only functions (service role: payment verification, jobs)
-- =====================================================================

-- Called after the server has verified the payment with the provider.
-- Idempotent: safe to call from both the redirect and the webhook.
create or replace function public.confirm_payment(_reference text, _amount bigint, _currency text,
  _provider_tx text, _channel text, _paid_at timestamptz, _raw jsonb)
returns text language plpgsql security definer set search_path = public
as $$
declare
  pt public.payment_transactions;
  o public.orders;
  it record;
begin
  select * into pt from public.payment_transactions where reference = _reference for update;
  if not found then return 'unknown_reference'; end if;
  if pt.status = 'success' then return 'already_processed'; end if;

  if _amount <> pt.amount_pesewas or upper(_currency) <> pt.currency then
    update public.payment_transactions set status = 'amount_mismatch', raw = _raw where id = pt.id;
    return 'amount_mismatch';
  end if;

  update public.payment_transactions
     set status = 'success', provider_transaction_id = _provider_tx, channel = _channel,
         paid_at = coalesce(_paid_at, now()), raw = _raw
   where id = pt.id;

  if pt.purpose = 'order' then
    select * into o from public.orders where id = pt.order_id for update;

    perform public._post('payment', pt.id, 'captured', 'Payment captured for ' || o.order_number,
      jsonb_build_array(
        jsonb_build_object('account', 'provider_clearing', 'side', 'debit', 'amount', pt.amount_pesewas,
                           'seller', o.seller_id, 'order', o.id),
        jsonb_build_object('account', 'merchant_funds_awaiting', 'side', 'credit', 'amount', pt.amount_pesewas,
                           'seller', o.seller_id, 'order', o.id)));

    if o.status = 'AWAITING_PAYMENT' then
      update public.orders set status = 'PAYMENT_CONFIRMED', paid_at = coalesce(_paid_at, now()) where id = o.id;
      perform public._log_status(o.id, o.status, 'PAYMENT_CONFIRMED', null, 'provider', _reference);

      for it in select * from public.order_items where order_id = o.id loop
        update public.products
           set quantity = greatest(quantity - it.quantity, 0),
               status = case when quantity - it.quantity <= 0 then 'sold' else status end
         where id = it.product_id;
      end loop;
    else
      -- Paid after the order was cancelled: the buyer must be refunded.
      insert into public.refunds (order_id, payment_id, amount_pesewas, reason)
      values (o.id, pt.id, pt.amount_pesewas, 'paid_after_cancellation');
    end if;
  end if;

  return 'confirmed';
end;
$$;

create or replace function public.mark_payment_failed(_reference text, _status text, _raw jsonb)
returns void language sql security definer set search_path = public
as $$
  update public.payment_transactions
     set status = case when _status = 'abandoned' then 'abandoned' else 'failed' end, raw = _raw
   where reference = _reference and status = 'initialized';
$$;

-- Scheduled: buyers who did not respond before auto_confirm_at are treated as confirmed.
create or replace function public.auto_confirm_due_orders()
returns int language plpgsql security definer set search_path = public
as $$
declare
  _id uuid;
  _n int := 0;
begin
  for _id in select id from public.orders
             where status = 'DELIVERED' and auto_confirm_at <= now()
             order by auto_confirm_at limit 500 loop
    perform public._complete_order(_id, null, 'system', 'Auto-confirmed after confirmation period');
    _n := _n + 1;
  end loop;
  return _n;
end;
$$;

-- Scheduled: move proceeds from "pending" to "eligible" once the hold ends.
create or replace function public.release_eligible_proceeds()
returns int language plpgsql security definer set search_path = public
as $$
declare
  o record;
  _net bigint;
  _n int := 0;
begin
  for o in select * from public.orders
           where status = 'COMPLETED' and released_at is null and eligible_at <= now()
           order by eligible_at limit 1000 for update skip locked loop
    select coalesce(sum(credit_pesewas - debit_pesewas), 0) into _net
      from public.ledger_lines
     where order_id = o.id and account_code = 'seller_payable_pending';

    if _net > 0 then
      perform public._post('order', o.id, 'released', 'Hold ended: ' || o.order_number,
        jsonb_build_array(
          jsonb_build_object('account', 'seller_payable_pending', 'side', 'debit', 'amount', _net,
                             'seller', o.seller_id, 'order', o.id),
          jsonb_build_object('account', 'seller_payable_eligible', 'side', 'credit', 'amount', _net,
                             'seller', o.seller_id, 'order', o.id)));
    end if;
    update public.orders set released_at = now() where id = o.id;
    _n := _n + 1;
  end loop;
  return _n;
end;
$$;

-- =====================================================================
-- Permissions
-- =====================================================================
-- Postgres grants EXECUTE to PUBLIC by default; lock everything down first.
revoke execute on function public._log_status(uuid, public.order_status, public.order_status, uuid, text, text) from public, anon, authenticated;
revoke execute on function public._post(text, uuid, text, text, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public._complete_order(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.confirm_payment(text, bigint, text, text, text, timestamptz, jsonb) from public, anon, authenticated;
revoke execute on function public.mark_payment_failed(text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.auto_confirm_due_orders() from public, anon, authenticated;
revoke execute on function public.release_eligible_proceeds() from public, anon, authenticated;
grant execute on function public.confirm_payment(text, bigint, text, text, text, timestamptz, jsonb) to service_role;
grant execute on function public.mark_payment_failed(text, text, jsonb) to service_role;
grant execute on function public.auto_confirm_due_orders() to service_role;
grant execute on function public.release_eligible_proceeds() to service_role;

revoke execute on function public.create_product_order(uuid, int, smallint, text, text, text, text) from public, anon;
revoke execute on function public.seller_update_order(uuid, public.order_status, text, text) from public, anon;
revoke execute on function public.buyer_confirm_receipt(uuid) from public, anon;
revoke execute on function public.open_dispute(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_commission_rule(uuid, int, bigint, bigint, timestamptz) from public, anon;
grant execute on function public.create_product_order(uuid, int, smallint, text, text, text, text) to authenticated;
grant execute on function public.seller_update_order(uuid, public.order_status, text, text) to authenticated;
grant execute on function public.buyer_confirm_receipt(uuid) to authenticated;
grant execute on function public.open_dispute(uuid, text, text) to authenticated;
grant execute on function public.admin_set_commission_rule(uuid, int, bigint, bigint, timestamptz) to authenticated;

-- Tables: read through RLS, never written directly by clients.
revoke insert, update, delete on public.orders, public.order_items, public.order_status_history,
  public.disputes, public.commission_rules, public.payment_transactions, public.webhook_events,
  public.refunds, public.ledger_accounts, public.ledger_entries, public.ledger_lines,
  public.commission_transactions
  from anon, authenticated;

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.disputes enable row level security;
alter table public.commission_rules enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.webhook_events enable row level security;
alter table public.refunds enable row level security;
alter table public.ledger_accounts enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.ledger_lines enable row level security;
alter table public.commission_transactions enable row level security;

create policy orders_read on public.orders for select
  using (buyer_id = auth.uid() or seller_id = auth.uid()
         or public.has_role('finance_admin') or public.has_role('support_admin'));

-- The delivery OTP must only be visible to the buyer.
revoke select on public.orders from anon, authenticated;
grant select (id, order_number, type, buyer_id, seller_id, business_id, city_id, fulfilment,
              delivery_address, buyer_phone, notes, status, subtotal_pesewas, delivery_fee_pesewas,
              total_pesewas, currency, paid_at, delivered_at, auto_confirm_at, completed_at,
              eligible_at, released_at, created_at, updated_at)
  on public.orders to authenticated;

create or replace function public.my_delivery_otp(_order uuid)
returns text language sql stable security definer set search_path = public
as $$
  select delivery_otp from public.orders where id = _order and buyer_id = auth.uid();
$$;
revoke execute on function public.my_delivery_otp(uuid) from public, anon;
grant execute on function public.my_delivery_otp(uuid) to authenticated;

create policy order_items_read on public.order_items for select
  using (exists (select 1 from public.orders o where o.id = order_id));
create policy order_history_read on public.order_status_history for select
  using (exists (select 1 from public.orders o where o.id = order_id));
create policy disputes_read on public.disputes for select
  using (exists (select 1 from public.orders o where o.id = order_id));

create policy commission_rules_read on public.commission_rules for select using (true);

create policy payments_read on public.payment_transactions for select
  using (payer_id = auth.uid() or public.has_role('finance_admin'));
create policy refunds_read on public.refunds for select
  using (public.has_role('finance_admin') or exists (select 1 from public.orders o where o.id = order_id));

create policy ledger_accounts_read on public.ledger_accounts for select using (public.has_role('finance_admin'));
create policy ledger_entries_read on public.ledger_entries for select using (public.has_role('finance_admin'));
create policy ledger_lines_read on public.ledger_lines for select
  using (seller_id = auth.uid() or public.has_role('finance_admin'));
create policy commission_tx_read on public.commission_transactions for select
  using (public.has_role('finance_admin')
         or exists (select 1 from public.orders o where o.id = order_id and o.seller_id = auth.uid()));
-- webhook_events: no client policies at all (service role only).

-- New payment attempt for an unpaid order (e.g. the buyer closed the Paystack page).
-- Providers reject re-used references, so each attempt gets its own reference.
create or replace function public.new_payment_attempt(_order uuid)
returns table (reference text, amount_pesewas bigint)
language plpgsql security definer set search_path = public
as $$
declare
  o public.orders;
  _ref text := 'lcfg_' || replace(gen_random_uuid()::text, '-', '');
begin
  select * into o from public.orders where id = _order for update;
  if not found or o.buyer_id <> auth.uid() then raise exception 'not_allowed'; end if;
  if o.status <> 'AWAITING_PAYMENT' then raise exception 'invalid_transition'; end if;
  insert into public.payment_transactions (purpose, order_id, payer_id, reference, amount_pesewas)
  values ('order', o.id, o.buyer_id, _ref, o.total_pesewas);
  return query select _ref, o.total_pesewas;
end;
$$;
revoke execute on function public.new_payment_attempt(uuid) from public, anon;
grant execute on function public.new_payment_attempt(uuid) to authenticated;

-- =====================================================================
-- LCFG · Demo listings (optional, for testing only)
-- Run in the Supabase SQL editor AFTER migrations + seed.sql and after
-- you have signed up once on the site.
-- 1. Put the e-mail of YOUR account below.
-- 2. Run the whole file. It is safe to run twice.
-- Why the earlier test failed: products.seller_id must be a real user
-- (profile), the category must be a real category id, and every product
-- needs at least one city. This script looks all of that up for you.
-- =====================================================================
do $$
declare
  _email text := 'PUT-YOUR-EMAIL-HERE';       -- <<< change this
  _uid uuid;
  _pid uuid;
  _accra smallint; _kumasi smallint; _takoradi smallint;
  r record;
begin
  select id into _uid from auth.users where lower(email) = lower(_email);
  if _uid is null then
    raise exception 'No user with e-mail %. Sign up on the site first, then edit _email above.', _email;
  end if;

  select id into _accra from public.cities where slug = 'accra';
  select id into _kumasi from public.cities where slug = 'kumasi';
  select id into _takoradi from public.cities where slug = 'takoradi';

  -- Make this account an approved, set-up seller (test shortcut; real sellers use the application form).
  insert into public.seller_accounts (user_id, display_name, setup_completed_at)
  values (_uid, 'Boutique démo', now())
  on conflict (user_id) do update set status = 'active', setup_completed_at = coalesce(public.seller_accounts.setup_completed_at, now());

  for r in
    select * from (values
      ('product', 'mode-femme',      'Robe en wax élégante',           'Robe longue en pagne wax, coupe ajustée, tailles S à XL. Couture soignée.', 28000, 'new',  5, 'fixed'),
      ('product', 'smartphones',     'Smartphone 128 Go débloqué',     'Smartphone en excellent état, batterie à 90%, chargeur inclus.',             145000, 'used', 2, 'fixed'),
      ('product', 'ordinateurs-portables', 'Ordinateur portable 14"',  'Core i5, 8 Go RAM, SSD 256 Go. Idéal pour le travail et les études.',        320000, 'used', 1, 'fixed'),
      ('product', 'soins-peau',      'Beurre de karité pur 500 g',     'Karité brut du nord du Ghana, non raffiné, pour la peau et les cheveux.',    6500, 'new', 40, 'fixed'),
      ('service', 'informatique-s',  'Création de site web vitrine',   'Site professionnel, responsive, en français et en anglais. Livraison en 2 semaines.', 150000, 'new', 1, 'from'),
      ('service', 'cours',           'Cours de français et d''anglais', 'Cours particuliers à domicile ou en ligne, tous niveaux.',                  null,   'new', 1, 'quote'),
      ('service', 'evenementiel',    'Photographe pour mariage et événements', 'Couverture photo et vidéo, album inclus.',                           null,   'new', 1, 'quote')
    ) as v(kind, cat, title, descr, price, cond, qty, ptype)
  loop
    if not exists (select 1 from public.products where seller_id = _uid and title = r.title) then
      insert into public.products
        (seller_id, category_id, title, description, price_pesewas, condition, quantity, kind, price_type,
         delivery_available, pickup_available, status, approved_at)
      select _uid, c.id, r.title, r.descr, r.price, r.cond, r.qty, r.kind, r.ptype,
             (r.kind = 'product'), true, 'active', now()
      from public.categories c where c.domain = r.kind and c.slug = r.cat
      returning id into _pid;
      if _pid is not null then
        insert into public.product_cities (product_id, city_id)
        select _pid, x from unnest(array[_accra, _kumasi, _takoradi]) as x where x is not null
        on conflict do nothing;
      end if;
    end if;
  end loop;
end $$;

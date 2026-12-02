-- =====================================================================
-- LCFG · Seed data (cities, categories, illustrative commission rates,
-- platform settings). Safe to run once on a fresh database.
-- Commission rates below are the spec's ILLUSTRATIVE starting values;
-- change them from Admin > Commissions, never by editing code.
-- =====================================================================

insert into public.cities (slug, name, region, sort_order) values
  ('accra', 'Accra', 'Greater Accra', 1),
  ('tema', 'Tema', 'Greater Accra', 2),
  ('kumasi', 'Kumasi', 'Ashanti', 3),
  ('takoradi', 'Takoradi', 'Western', 4),
  ('cape-coast', 'Cape Coast', 'Central', 5),
  ('tamale', 'Tamale', 'Northern', 6),
  ('ho', 'Ho', 'Volta', 7),
  ('koforidua', 'Koforidua', 'Eastern', 8),
  ('sunyani', 'Sunyani', 'Bono', 9)
on conflict (slug) do nothing;

-- Product categories (top level)
insert into public.categories (domain, slug, name_fr, name_en, icon, sort_order) values
  ('product', 'mode',          'Mode et vêtements',          'Fashion and clothing',        'shirt',    1),
  ('product', 'telephones',    'Téléphones et accessoires',  'Phones and accessories',      'phone',    2),
  ('product', 'electronique',  'Électronique',               'Electronics',                 'tv',       3),
  ('product', 'informatique',  'Ordinateurs et accessoires', 'Computers and accessories',   'laptop',   4),
  ('product', 'beaute',        'Beauté et cosmétiques',      'Beauty and cosmetics',        'sparkles', 5),
  ('product', 'maison',        'Meubles et maison',          'Furniture and home',          'sofa',     6),
  ('product', 'vehicules',     'Véhicules et motos',         'Vehicles and motorbikes',     'car',      7),
  ('product', 'epicerie',      'Épicerie',                   'Groceries',                   'basket',   8),
  ('product', 'immobilier',    'Immobilier',                 'Property',                    'home',     9),
  ('product', 'sport',         'Sport et fitness',           'Sports and fitness',          'dumbbell', 10),
  ('product', 'enfants',       'Enfants et bébés',           'Children''s products',        'baby',     11),
  ('product', 'livres',        'Livres et éducation',        'Books and education',         'book',     12),
  ('product', 'autres',        'Autres produits',            'Other products',              'box',      13)
on conflict (domain, slug) do nothing;

-- A few subcategories (admins add more from the dashboard)
insert into public.categories (domain, parent_id, slug, name_fr, name_en, sort_order)
select 'product', c.id, s.slug, s.name_fr, s.name_en, s.sort_order
from (values
  ('mode', 'mode-femme', 'Femme', 'Women', 1),
  ('mode', 'mode-homme', 'Homme', 'Men', 2),
  ('mode', 'mode-wax', 'Pagnes et wax', 'Wax and fabrics', 3),
  ('telephones', 'smartphones', 'Smartphones', 'Smartphones', 1),
  ('telephones', 'accessoires-tel', 'Accessoires', 'Accessories', 2),
  ('informatique', 'ordinateurs-portables', 'Ordinateurs portables', 'Laptops', 1),
  ('beaute', 'soins-peau', 'Soins de la peau', 'Skincare', 1),
  ('beaute', 'cheveux', 'Cheveux et perruques', 'Hair and wigs', 2)
) as s(parent_slug, slug, name_fr, name_en, sort_order)
join public.categories c on c.domain = 'product' and c.slug = s.parent_slug
on conflict (domain, slug) do nothing;

-- Food categories (used in Phase 5)
insert into public.categories (domain, slug, name_fr, name_en, sort_order) values
  ('food', 'restaurant', 'Plats de restaurant', 'Restaurant meals', 1),
  ('food', 'africain', 'Cuisine africaine traditionnelle', 'Traditional African food', 2),
  ('food', 'fait-maison', 'Fait maison', 'Homemade food', 3),
  ('food', 'fast-food', 'Fast food', 'Fast food', 4),
  ('food', 'boulangerie', 'Boulangerie et pâtisserie', 'Bakery and pastries', 5),
  ('food', 'boissons', 'Boissons', 'Drinks', 6),
  ('food', 'traiteur', 'Traiteur', 'Catering', 7),
  ('food', 'desserts', 'Desserts', 'Desserts', 8)
on conflict (domain, slug) do nothing;

-- Business directory categories
insert into public.categories (domain, slug, name_fr, name_en, sort_order) values
  ('business', 'restaurants', 'Restaurants', 'Restaurants', 1),
  ('business', 'commerce', 'Commerce de détail', 'Retail shops', 2),
  ('business', 'education', 'Éducation', 'Education', 3),
  ('business', 'voyage', 'Voyage', 'Travel', 4),
  ('business', 'immobilier', 'Immobilier', 'Real estate', 5),
  ('business', 'technologie', 'Technologie', 'Technology', 6),
  ('business', 'services-pro', 'Services professionnels', 'Professional services', 7),
  ('business', 'beaute', 'Beauté', 'Beauty', 8),
  ('business', 'transport', 'Transport', 'Transportation', 9),
  ('business', 'sante', 'Services de santé', 'Healthcare services', 10),
  ('business', 'autres', 'Autres', 'Other businesses', 11)
on conflict (domain, slug) do nothing;

-- Illustrative commission rates (basis points: 500 = 5%)
insert into public.commission_rules (category_id, rate_bps)
select c.id, r.bps
from (values
  ('product', 'mode', 500), ('product', 'electronique', 300), ('product', 'informatique', 300),
  ('product', 'beaute', 600), ('product', 'maison', 400), ('product', 'telephones', 300),
  ('product', 'epicerie', 400), ('product', 'vehicules', 200), ('product', 'immobilier', 200),
  ('product', 'sport', 500), ('product', 'enfants', 500), ('product', 'livres', 500),
  ('product', 'autres', 500),
  ('food', 'restaurant', 800), ('food', 'africain', 800), ('food', 'fait-maison', 700),
  ('food', 'fast-food', 800), ('food', 'traiteur', 500), ('food', 'boulangerie', 600),
  ('food', 'boissons', 500), ('food', 'desserts', 600)
) as r(domain, slug, bps)
join public.categories c on c.domain = r.domain and c.slug = r.slug
where not exists (select 1 from public.commission_rules cr where cr.category_id = c.id);

insert into public.platform_settings (key, value, description) values
  ('product_auto_confirm_hours', '72', 'Hours after "delivered" before a silent buyer counts as confirmed (products)'),
  ('food_auto_confirm_hours', '3', 'Same, for food orders'),
  ('product_hold_hours', '48', 'Dispute hold after completion before proceeds become payable (products)'),
  ('food_hold_hours', '12', 'Same, for food orders'),
  ('payout_min_pesewas', '5000', 'Minimum weekly payout (GH₵50). Smaller balances carry forward'),
  ('payout_weekday', '"monday"', 'Official seller payout day')
on conflict (key) do nothing;

-- After your first sign-up, make yourself super admin (replace the email):
-- insert into public.user_roles (user_id, role)
-- select id, 'super_admin' from auth.users where email = 'you@example.com';

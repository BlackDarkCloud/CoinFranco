\set ON_ERROR_STOP 1
-- Users
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','seller@test.gh','{"full_name":"Awa Seller"}'),
 ('22222222-2222-2222-2222-222222222222','buyer@test.gh','{"full_name":"Koffi Buyer","locale":"en"}'),
 ('33333333-3333-3333-3333-333333333333','fin@test.gh','{"full_name":"Fina Admin"}'),
 ('44444444-4444-4444-4444-444444444444','other@test.gh','{"full_name":"Other"}');
insert into public.user_roles values ('33333333-3333-3333-3333-333333333333','finance_admin',null,now());

-- Approved seller (migration 4 requires it)
insert into public.seller_accounts (user_id, display_name, setup_completed_at) values ('11111111-1111-1111-1111-111111111111','Awa Shop', now());
-- Seller publishes a GH₵300 fashion product in Accra + Kumasi (as the seller, through RLS)
set role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
insert into public.products (id, seller_id, category_id, title, price_pesewas, quantity, pickup_available, delivery_available)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','11111111-1111-1111-1111-111111111111', id, 'Robe en wax', 30000, 2, true, true
from public.categories where slug='mode-femme';
insert into public.product_cities select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', id from public.cities where slug in ('accra','kumasi');
reset role;
select set_config('request.jwt.claims','{}',false);
update public.products set status='active', approved_at=now() where id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; -- moderator approval
set role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
\echo '-- seller tries to bump own view_count (must fail):'
\set ON_ERROR_STOP 0
update public.products set view_count = 999;
\set ON_ERROR_STOP 1

-- Buyer orders 1 in Accra
select set_config('request.jwt.claims','{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}',false);
create temp table t as select * from public.create_product_order('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',1,(select id from public.cities where slug='accra'),'pickup');
grant select on t to service_role;
select order_number, amount_pesewas from t;
\echo '-- buyer tries to confirm payment directly (must fail):'
\set ON_ERROR_STOP 0
select public.confirm_payment((select reference from t),30000,'GHS','x','momo',now(),'{}');
insert into public.ledger_entries (source_type, source_id, event) values ('x', gen_random_uuid(), 'x');
\set ON_ERROR_STOP 1

-- Provider confirms (service role), then replay
reset role;
set role service_role;
select set_config('request.jwt.claims','{"role":"service_role"}',false);
select public.confirm_payment((select reference from t),29999,'GHS','tx1','mobile_money',now(),'{}') as wrong_amount_on_new_ref_should_flag;
update public.payment_transactions set status='initialized' where reference=(select reference from t);
select public.confirm_payment((select reference from t),30000,'GHS','tx1','mobile_money',now(),'{}') as first;
select public.confirm_payment((select reference from t),30000,'GHS','tx1','mobile_money',now(),'{}') as replay;

-- Seller flow, ending with the buyer's OTP
reset role; set role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
select public.seller_update_order((select order_id from t),'ACCEPTED');
\echo '-- seller tries to jump to DELIVERED (must fail):'
\set ON_ERROR_STOP 0
select public.seller_update_order((select order_id from t),'DELIVERED');
\set ON_ERROR_STOP 1
select public.seller_update_order((select order_id from t),'PREPARING');
select public.seller_update_order((select order_id from t),'READY_FOR_PICKUP');
reset role;
select set_config('request.jwt.claims','{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}',false);
set role authenticated;
create temp table otp as select public.my_delivery_otp((select order_id from t)) as v;
select set_config('request.jwt.claims','{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
\echo '-- seller can not read the OTP column (must fail):'
\set ON_ERROR_STOP 0
select delivery_otp from public.orders;
\set ON_ERROR_STOP 1
select public.seller_update_order((select order_id from t),'DELIVERED', null, (select v from otp));

-- Results
reset role;
select status, quantity from public.products;
select o.status, o.total_pesewas, ct.rate_bps, ct.commission_pesewas from public.orders o join public.commission_transactions ct on ct.order_id=o.id;
select e.event, l.account_code, l.debit_pesewas, l.credit_pesewas from public.ledger_lines l join public.ledger_entries e on e.id=l.entry_id order by l.id;
select * from public.seller_balances;

-- Rate change must not touch history
select set_config('request.jwt.claims','{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}',false);
set role authenticated;
select public.admin_set_commission_rule((select id from public.categories where slug='mode'), 700) is not null as new_rule;
select (public.commission_rule_for((select id from public.categories where slug='mode-femme'), now())).rate_bps as current_rate_now;
select commission_pesewas as old_order_commission_unchanged from public.commission_transactions;

-- Other user sees nothing
select set_config('request.jwt.claims','{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}',false);
select count(*) as other_user_sees_orders from public.orders;
select count(*) as other_user_sees_ledger from public.ledger_lines;

-- Release after hold
reset role;
update public.orders set eligible_at = now() - interval '1 minute';
set role service_role;
select public.release_eligible_proceeds() as released;
select * from public.seller_balances;
reset role;
\echo '-- immutable ledger (must fail):'
\set ON_ERROR_STOP 0
update public.ledger_lines set credit_pesewas = 1 where id = 1;

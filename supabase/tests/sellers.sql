\set ON_ERROR_STOP 1
-- Users: applicant, admin verifier, moderator, buyer, plain user
insert into auth.users (id, email, raw_user_meta_data) values
 ('a1111111-1111-1111-1111-111111111111','applicant@test.gh','{"full_name":"Ama Applicant"}'),
 ('a2222222-2222-2222-2222-222222222222','verifier@test.gh','{"full_name":"Vera Verifier"}'),
 ('a3333333-3333-3333-3333-333333333333','buyer@test.gh','{"full_name":"Bob Buyer"}'),
 ('a4444444-4444-4444-4444-444444444444','super@test.gh','{"full_name":"Sam Super"}');
insert into public.user_roles (user_id, role) values
 ('a2222222-2222-2222-2222-222222222222','business_verifier'),
 ('a2222222-2222-2222-2222-222222222222','marketplace_moderator'),
 ('a4444444-4444-4444-4444-444444444444','super_admin');

set role authenticated;
select set_config('request.jwt.claims','{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}',false);

\echo '== 1. non-seller cannot publish (expect seller_not_approved)'
\set ON_ERROR_STOP 0
insert into public.products (seller_id, category_id, title, price_pesewas, kind)
 select 'a1111111-1111-1111-1111-111111111111', id, 'Sneaky', 5000, 'product' from public.categories where slug='mode-femme';
\set ON_ERROR_STOP 1

\echo '== 2. incomplete application cannot be submitted'
insert into public.seller_applications (user_id) values ('a1111111-1111-1111-1111-111111111111');
\set ON_ERROR_STOP 0
select public.submit_seller_application();
\set ON_ERROR_STOP 1
update public.seller_applications set seller_kind='both', full_legal_name='Ama Mensah', profession='Tailor',
  phone='+233 24 000 0000', country_of_origin='Togo', city_id=(select id from public.cities where slug='accra'),
  address='12 Osu Street', id_type='ghana_card', id_number='GHA-123456789-0',
  id_front_path='a1111111-1111-1111-1111-111111111111/front.jpg', id_back_path='a1111111-1111-1111-1111-111111111111/back.jpg',
  selfie_path='a1111111-1111-1111-1111-111111111111/selfie.jpg' where user_id='a1111111-1111-1111-1111-111111111111';
\echo '== 2b. applicant cannot approve themselves via update (expect permission denied)'
\set ON_ERROR_STOP 0
update public.seller_applications set status='approved';
\set ON_ERROR_STOP 1
select public.submit_seller_application();
select status from public.seller_applications;

\echo '== 3. applicant cannot call review (expect not_allowed)'
\set ON_ERROR_STOP 0
select public.review_seller_application((select id from public.seller_applications), 'approve');
\set ON_ERROR_STOP 1
\echo '== 3b. buyer cannot read the application'
select set_config('request.jwt.claims','{"sub":"a3333333-3333-3333-3333-333333333333","role":"authenticated"}',false);
select count(*) as visible_to_stranger from public.seller_applications;

\echo '== 4. verifier approves'
select set_config('request.jwt.claims','{"sub":"a2222222-2222-2222-2222-222222222222","role":"authenticated"}',false);
select count(*) as visible_to_verifier from public.seller_applications;
select public.review_seller_application((select id from public.seller_applications), 'approve');
select status from public.seller_applications;

\echo '== 5. approved but set-up incomplete => still cannot publish'
select set_config('request.jwt.claims','{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
select public.is_approved_seller('a1111111-1111-1111-1111-111111111111') as approved_before_setup;
\set ON_ERROR_STOP 0
select public.complete_seller_setup('Ama Couture');  -- payout missing
\set ON_ERROR_STOP 1
insert into public.seller_payout_accounts (user_id, method, provider, account_name, account_number)
 values ('a1111111-1111-1111-1111-111111111111','momo','MTN','Ama Mensah','0240000000');
select public.complete_seller_setup('Ama Couture');
select public.is_approved_seller('a1111111-1111-1111-1111-111111111111') as approved_after_setup;
\echo '== 5b. seller cannot mark own payout verified'
\set ON_ERROR_STOP 0
update public.seller_payout_accounts set status='verified';
\set ON_ERROR_STOP 1

\echo '== 6. new product goes to pending_review, not public'
insert into public.products (id, seller_id, category_id, title, price_pesewas, kind, status)
 select 'b0000000-0000-0000-0000-000000000001','a1111111-1111-1111-1111-111111111111', id, 'Robe wax', 30000, 'product', 'active' from public.categories where slug='mode-femme';
insert into public.product_cities select 'b0000000-0000-0000-0000-000000000001', id from public.cities where slug='accra';
select status from public.products where id='b0000000-0000-0000-0000-000000000001';
\echo '== 6b. seller cannot self-activate'
update public.products set status='active' where id='b0000000-0000-0000-0000-000000000001';
select status as still_pending from public.products where id='b0000000-0000-0000-0000-000000000001';
\echo '== 6c. public (anon) cannot see it'
reset role; set role anon;
select set_config('request.jwt.claims','{"role":"anon"}',false);
select count(*) as anon_visible from public.products where id='b0000000-0000-0000-0000-000000000001';

\echo '== 7. food category refused (epicerie inactive & food domain mismatch)'
reset role; set role authenticated;
select set_config('request.jwt.claims','{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
\set ON_ERROR_STOP 0
insert into public.products (seller_id, category_id, title, price_pesewas, kind)
 select 'a1111111-1111-1111-1111-111111111111', id, 'Jollof rice', 2000, 'product' from public.categories where slug='africain' and domain='food';
\set ON_ERROR_STOP 1

\echo '== 8. moderator approves -> public'
select set_config('request.jwt.claims','{"sub":"a2222222-2222-2222-2222-222222222222","role":"authenticated"}',false);
select public.moderate_product('b0000000-0000-0000-0000-000000000001','approve');
reset role; set role anon;
select set_config('request.jwt.claims','{"role":"anon"}',false);
select count(*) as anon_visible_after from public.products where id='b0000000-0000-0000-0000-000000000001';

\echo '== 9. edit of approved product re-queues it (under 100 sales)'
reset role; set role authenticated;
select set_config('request.jwt.claims','{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
update public.products set price_pesewas = 99999 where id='b0000000-0000-0000-0000-000000000001';
select status as after_edit from public.products where id='b0000000-0000-0000-0000-000000000001';
\echo '== 9b. pausing/sold of approved item does not need review'
select set_config('request.jwt.claims','{"sub":"a2222222-2222-2222-2222-222222222222","role":"authenticated"}',false);
select public.moderate_product('b0000000-0000-0000-0000-000000000001','approve');
select set_config('request.jwt.claims','{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
update public.products set status='paused' where id='b0000000-0000-0000-0000-000000000001';
update public.products set status='active' where id='b0000000-0000-0000-0000-000000000001';
select status as reactivated_unchanged_content from public.products where id='b0000000-0000-0000-0000-000000000001';

\echo '== 10. 100 sales => auto approval'
reset role;
insert into auth.users (id, email) values ('a5555555-5555-5555-5555-555555555555','b2@test.gh');
update public.platform_settings set value='1' where key='auto_approve_after_sales';  -- shrink for the test
insert into public.orders (order_number, buyer_id, seller_id, fulfilment, status, subtotal_pesewas, total_pesewas)
 values ('T-1','a3333333-3333-3333-3333-333333333333','a1111111-1111-1111-1111-111111111111','pickup','COMPLETED',1000,1000);
set role authenticated;
select set_config('request.jwt.claims','{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
insert into public.products (id, seller_id, category_id, title, price_pesewas, kind, status)
 select 'b0000000-0000-0000-0000-000000000002','a1111111-1111-1111-1111-111111111111', id, 'Sac', 5000, 'product', 'active' from public.categories where slug='mode-femme';
select status as trusted_seller_live_immediately from public.products where id='b0000000-0000-0000-0000-000000000002';

\echo '== 11. moderator revokes; seller cannot revive'
select set_config('request.jwt.claims','{"sub":"a2222222-2222-2222-2222-222222222222","role":"authenticated"}',false);
select public.moderate_product('b0000000-0000-0000-0000-000000000002','revoke','Contrefaçon');
select set_config('request.jwt.claims','{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
\set ON_ERROR_STOP 0
update public.products set status='active' where id='b0000000-0000-0000-0000-000000000002';
\set ON_ERROR_STOP 1
select status from public.products where id='b0000000-0000-0000-0000-000000000002';
select kind, (data->>'title') as title from public.notifications where user_id='a1111111-1111-1111-1111-111111111111' order by created_at;

\echo '== 11b. rejected listing: seller edits and resubmits -> pending_review'
select set_config('request.jwt.claims','{"sub":"a2222222-2222-2222-2222-222222222222","role":"authenticated"}',false);
select public.moderate_product('b0000000-0000-0000-0000-000000000001','reject','Photo manquante');
select set_config('request.jwt.claims','{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
update public.products set description='Nouvelle description détaillée' where id='b0000000-0000-0000-0000-000000000001';
select status as rejected_then_edited from public.products where id='b0000000-0000-0000-0000-000000000001';

\echo '== 12. services: quote price ok, cannot be ordered, request flow'
update public.platform_settings set value='100' where key='auto_approve_after_sales';
reset role; update public.platform_settings set value='100' where key='auto_approve_after_sales';
delete from public.orders where order_number='T-1';
set role authenticated;
select set_config('request.jwt.claims','{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
insert into public.products (id, seller_id, category_id, title, price_type, kind, status)
 select 'b0000000-0000-0000-0000-000000000003','a1111111-1111-1111-1111-111111111111', id, 'Couture sur mesure', 'quote', 'service', 'active' from public.categories where slug='autres-s';
insert into public.product_cities select 'b0000000-0000-0000-0000-000000000003', id from public.cities where slug='accra';
select status, price_pesewas from public.products where id='b0000000-0000-0000-0000-000000000003';
\echo '== 12b. service in a product category refused'
\set ON_ERROR_STOP 0
insert into public.products (seller_id, category_id, title, price_type, kind)
 select 'a1111111-1111-1111-1111-111111111111', id, 'Mismatch', 'quote', 'service' from public.categories where slug='mode-femme';
\set ON_ERROR_STOP 1
reset role;
select public.moderate_product('b0000000-0000-0000-0000-000000000003','approve') where false;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"a2222222-2222-2222-2222-222222222222","role":"authenticated"}',false);
select public.moderate_product('b0000000-0000-0000-0000-000000000003','approve');
select set_config('request.jwt.claims','{"sub":"a3333333-3333-3333-3333-333333333333","role":"authenticated"}',false);
\echo '== 12c. checkout of a service refused'
\set ON_ERROR_STOP 0
select * from public.create_product_order('b0000000-0000-0000-0000-000000000003',1,(select id from public.cities where slug='accra'),'pickup');
\set ON_ERROR_STOP 1
insert into public.service_requests (service_id, buyer_id, message, phone)
 values ('b0000000-0000-0000-0000-000000000003','a3333333-3333-3333-3333-333333333333','Une robe pour un mariage','0241112222');
select set_config('request.jwt.claims','{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}',false);
select count(*) as seller_sees_requests from public.service_requests;

\echo '== 13. only super_admin can grant test sellers'
select set_config('request.jwt.claims','{"sub":"a2222222-2222-2222-2222-222222222222","role":"authenticated"}',false);
\set ON_ERROR_STOP 0
select public.admin_grant_seller('a3333333-3333-3333-3333-333333333333');
\set ON_ERROR_STOP 1
select set_config('request.jwt.claims','{"sub":"a4444444-4444-4444-4444-444444444444","role":"authenticated"}',false);
select public.admin_grant_seller('a3333333-3333-3333-3333-333333333333');
select public.is_approved_seller('a3333333-3333-3333-3333-333333333333') as granted;
\echo '== DONE'

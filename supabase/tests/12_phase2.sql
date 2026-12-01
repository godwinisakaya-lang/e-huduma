-- Phase 2: first-admin bootstrap, language, organisation accounts, agent network, commissions, retention, county routing.
\set ON_ERROR_STOP 1
set client_min_messages = notice;

-- ===== First administrator bootstrap =====
select test.superuser();
begin;
update public.profiles set role = 'agent' where role = 'admin';   -- simulate a fresh system with no admin
insert into auth.users (id, email) values ('99999999-9999-9999-9999-999999999999', 'DVHansen.org@gmail.com');
select test.ok((select role from public.profiles where id = '99999999-9999-9999-9999-999999999999') = 'customer', 'bootstrap email is NOT admin before the email is confirmed');
update auth.users set email_confirmed_at = now() where id = '99999999-9999-9999-9999-999999999999';
select test.ok((select role from public.profiles where id = '99999999-9999-9999-9999-999999999999') = 'admin', 'bootstrap email becomes admin once confirmed');
select test.ok(exists (select 1 from public.audit_logs where action = 'bootstrap_admin'), 'bootstrap promotion is audit-logged');
rollback;
begin;
insert into auth.users (id, email, email_confirmed_at) values ('99999999-9999-9999-9999-999999999998', 'dvhansen.org@gmail.com', now());
select test.ok((select role from public.profiles where id = '99999999-9999-9999-9999-999999999998') = 'customer', 'no bootstrap while an administrator already exists');
rollback;

-- ===== Language =====
select test.anon('41.90.7.7');
do $$ declare r jsonb; begin
  r := public.submit_service_request('{"name":"Amina Hassan","phone":"0711555666","category_id":"kra","description":"Nataka kusaidiwa na KRA PIN yangu.","consent":true,"language":"sw"}');
  perform test.set('sw_ref', r ->> 'ref');
end $$;
select test.superuser();
select test.ok((select language from public.tickets where ref = test.get('sw_ref')) = 'sw', 'ticket stores the customer''s language');
select test.ok((select bool_and(payload ->> 'lang' = 'sw') from public.notifications n join public.tickets t on t.id = n.ticket_id where t.ref = test.get('sw_ref')), 'notifications carry the language for Kiswahili templates');

-- ===== Organisation accounts =====
select test.login('66666666-6666-6666-6666-666666666666', 'aal1');
select test.set('org', public.create_organization('{"name":"Upendo Academy","org_type":"school","county":"Nakuru","phone":"0722111222"}')::text);
select test.ok((select status from public.organizations where id = test.get('org')::uuid) = 'pending', 'new organisations start pending');
select test.throws($$select public.submit_service_request(jsonb_build_object('name','Teacher One','phone','0711000001','category_id','tsc','description','TSC profile update please','consent',true,'organization_id',test.get('org')))$$,
  'ORGANIZATION_NOT_ACTIVE', 'pending organisations cannot submit');
select test.throws($$select public.set_organization_status(test.get('org')::uuid, 'active')$$, 'FORBIDDEN', 'customers cannot approve their own organisation');
select test.login('11111111-1111-1111-1111-111111111111');
select public.set_organization_status(test.get('org')::uuid, 'active');
select test.login('66666666-6666-6666-6666-666666666666', 'aal1');
select public.add_org_member(test.get('org')::uuid, 'cust2@example.com', 'member', 'Accounts');
select test.throws($$select public.add_org_member(test.get('org')::uuid, 'nobody@example.com')$$, 'NOT_REGISTERED', 'members must have an account');
select test.throws($$select public.remove_org_member(test.get('org')::uuid, auth.uid())$$, 'LAST_ORG_ADMIN', 'the last organisation admin cannot be removed');
do $$ declare r jsonb; items jsonb := '[]'; begin
  for i in 1..25 loop
    items := items || jsonb_build_array(jsonb_build_object('name', 'Teacher ' || i, 'phone', '0712' || lpad(i::text, 6, '0'), 'category_id', 'tsc', 'description', 'TSC profile update for staff member ' || i));
  end loop;
  items := items || '[{"name":"X","phone":"1","description":"bad row"}]';
  r := public.submit_bulk_requests(test.get('org')::uuid, items, true);
  perform test.ok((select count(*) from jsonb_array_elements(r) e where e ? 'ref') = 25, 'bulk request created 25 tickets (beyond the per-IP limit)');
  perform test.ok((select count(*) from jsonb_array_elements(r) e where e ? 'error') = 1, 'invalid bulk rows are reported, not fatal');
end $$;
select test.ok((public.org_dashboard(test.get('org')::uuid) ->> 'total')::int = 25, 'org admin dashboard sees all organisation requests');
select test.ok((select count(*) from public.tickets where organization_id = test.get('org')::uuid) = 25, 'org admin can read organisation tickets');
select test.ok(jsonb_array_length(public.org_statement(test.get('org')::uuid, current_date) -> 'lines') = 25, 'monthly consolidated statement lists the requests');
select test.login('77777777-7777-7777-7777-777777777777', 'aal1');
select test.ok((public.org_dashboard(test.get('org')::uuid) ->> 'total')::int = 0, 'ordinary members see only their own organisation requests');
select test.ok((select count(*) from public.tickets where organization_id = test.get('org')::uuid) = 0, 'members cannot read colleagues'' tickets');
select test.throws($$select public.org_statement(test.get('org')::uuid, current_date)$$, 'FORBIDDEN', 'members cannot read invoices');
select test.throws($$select public.submit_bulk_requests(test.get('org')::uuid, '[{"name":"A B","phone":"0711000099","description":"bulk by member"}]', true)$$, 'FORBIDDEN', 'members cannot bulk submit');
select test.login('33333333-3333-3333-3333-333333333333');
select test.throws($$select public.org_dashboard(test.get('org')::uuid)$$, 'FORBIDDEN', 'agents cannot open organisation dashboards');

-- ===== Agent network =====
select test.anon('41.90.8.8');
select test.set('app', public.submit_agent_application('{"full_name":"Juma Ali","phone":"0733444555","email":"juma@example.com","county":"Kisumu","sub_county":"Kisumu Central","has_cyber_premises":true,"experience":"Run a cyber cafe for 5 years","consent":true}')::text);
select test.throws($$select public.submit_agent_application('{"full_name":"Juma Ali","phone":"0733444555","email":"juma@example.com","county":"Kisumu","consent":true}')$$, 'ALREADY_APPLIED', 'duplicate applications refused');
select test.ok((select count(*) from public.agent_applications) = 0, 'visitors cannot read applications');
select test.login('11111111-1111-1111-1111-111111111111');
select public.review_agent_application(test.get('app')::uuid, 'shortlisted', 'Call for interview');
select test.ok((select status from public.agent_applications where id = test.get('app')::uuid) = 'shortlisted', 'admin reviews applications');

-- County-aware automatic assignment
insert into public.agent_departments select '44444444-4444-4444-4444-444444444444', id from public.departments where code = 'kra_tax' on conflict do nothing;
update public.system_settings set value = 'true' where key = 'tickets.auto_assign';
select test.anon('41.90.9.1');
do $$ declare r jsonb; begin
  r := public.submit_service_request('{"name":"Coast Customer","phone":"0711777888","category_id":"kra","county":"Mombasa","description":"KRA PIN help in Mombasa please","consent":true}');
  perform test.set('coast', r ->> 'ref');
end $$;
select test.superuser();
select test.ok((select assigned_agent_id from public.tickets where ref = test.get('coast')) = '44444444-4444-4444-4444-444444444444', 'auto-assignment prefers an agent in the customer''s county');
update public.system_settings set value = 'false' where key = 'tickets.auto_assign';

-- Referral commissions: earned on verified payment, approved and paid by finance
update public.system_settings set value = '10' where key = 'referrals.commission_percent';
select test.anon('41.90.9.2');
do $$ declare r jsonb; begin
  r := public.submit_service_request(jsonb_build_object('name','Referred Customer','phone','0711999000','consent',true,'referral_code','KEVIN01',
       'service_id',(select id from public.services where slug='hacked-gmail-account-recovery-guidance'),'description','Hacked account please help',
       'form_data',jsonb_build_object('account_identifier','x@gmail.com','platform','Gmail / Google','issue_type','Suspicious login','account_state','Hacked')));
  perform test.set('ref_t', r ->> 'ref');
end $$;
select test.service();
do $$ declare p jsonb; begin
  p := public.svc_prepare_payment(test.get('ref_t'), '0711999000');
  perform public.svc_record_stk_request((p ->> 'payment_id')::uuid, 'm-9', 'ws_CO_REF', '254711999000', 500, '{}', true, 'ok');
  perform public.svc_record_mpesa_result('ws_CO_REF', 0, 'ok', 'SGH9999999', 500, '254711999000', now(), '{}', true);
end $$;
select test.ok((select amount from public.agent_commissions c join public.tickets t on t.id = c.ticket_id where t.ref = test.get('ref_t')) = 50, '10% referral commission recorded on payment');
select test.login('33333333-3333-3333-3333-333333333333');
select test.ok((select count(*) from public.agent_commissions) = 1, 'agent sees own commissions');
select test.throws($$select public.update_commissions(array(select id from public.agent_commissions), 'approved')$$, 'FORBIDDEN', 'agents cannot approve commissions');
select test.login('55555555-5555-5555-5555-555555555555');
select test.ok(public.update_commissions(array(select id from public.agent_commissions), 'paid', 'MPESA-B2C-1') = 0, 'commissions must be approved before payout');
select test.ok(public.update_commissions(array(select id from public.agent_commissions), 'approved') = 1, 'finance approves commission');
select test.ok(public.update_commissions(array(select id from public.agent_commissions), 'paid', 'MPESA-B2C-1') = 1, 'finance records the payout');
update public.system_settings set value = '0' where key = 'referrals.commission_percent';

-- ===== Document retention =====
select test.superuser();
update public.tickets set closed_at = now() - interval '400 days' where ref = (select ref from public.tickets where status = 'Completed' and source = 'web' limit 1);
select test.service();
do $$ declare n int; d uuid; begin
  select count(*), min(id::text)::uuid into n, d from public.svc_documents_for_purge(100);
  perform test.ok(n = 2, 'documents of tickets closed beyond the retention period are due for purge (' || n || ')');
  perform public.svc_mark_document_purged(d);
  perform test.ok((select status = 'deleted' and deleted_at is not null from public.documents where id = d), 'purged document marked deleted');
  perform test.ok((select count(*) from public.svc_documents_for_purge(100)) = 1, 'purged documents are not returned again');
end $$;
select test.superuser();

-- End-to-end ticket workflow plus permission-boundary tests (mandatory testing list, section 24).
\set ON_ERROR_STOP 1
set client_min_messages = notice;

-- ===== Staff setup by the administrator (MFA session) =====
select test.login('11111111-1111-1111-1111-111111111111');
select test.ok((public.my_access() ->> 'role') = 'admin', 'bootstrap admin recognised');
select public.set_user_role('22222222-2222-2222-2222-222222222222', 'supervisor');
select public.set_user_role('33333333-3333-3333-3333-333333333333', 'agent');
select public.set_user_role('44444444-4444-4444-4444-444444444444', 'agent');
select public.set_user_role('55555555-5555-5555-5555-555555555555', 'finance');
select public.set_user_role('88888888-8888-8888-8888-888888888888', 'finance');
insert into public.agents (profile_id, display_name, employee_code, county, referral_code) values
  ('22222222-2222-2222-2222-222222222222', 'Sam S.', 'SUP-01', 'Nairobi', null),
  ('33333333-3333-3333-3333-333333333333', 'Kevin K.', 'AGT-01', 'Nairobi', 'KEVIN01'),
  ('44444444-4444-4444-4444-444444444444', 'Vera V.', 'AGT-02', 'Mombasa', null);
insert into public.agent_departments select '22222222-2222-2222-2222-222222222222', id from public.departments where code in ('kra_tax','immigration_diaspora');
insert into public.agent_departments select '33333333-3333-3333-3333-333333333333', id from public.departments where code = 'kra_tax';
insert into public.agent_departments select '44444444-4444-4444-4444-444444444444', id from public.departments where code = 'immigration_diaspora';
select test.ok(exists (select 1 from public.audit_logs where action = 'update' and entity_type = 'profiles' and actor_id = '11111111-1111-1111-1111-111111111111'), 'role changes are audit-logged with the actor');
select test.throws($$select public.set_user_role('11111111-1111-1111-1111-111111111111', 'agent')$$, 'LAST_ADMIN', 'the last administrator cannot be demoted');

-- A non-admin cannot raise their own role
select test.login('33333333-3333-3333-3333-333333333333');
select test.throws($$select public.set_user_role('33333333-3333-3333-3333-333333333333', 'admin')$$, 'FORBIDDEN', 'agent cannot escalate own role');
select test.throws($$update public.profiles set role = 'admin' where id = auth.uid()$$, 'permission denied', 'role column is not writable through the API');

-- ===== 1-3. Visitor submits a request; unique server-side ticket; confirmation queued =====
select test.anon('41.90.1.10');
do $$
declare r jsonb; r2 jsonb;
begin
  r := public.submit_service_request(jsonb_build_object(
    'name', 'Mary Wambui', 'phone', '0722 000 111', 'email', 'mary@example.com', 'county', 'Nakuru',
    'service_id', (select id from public.services where slug = 'nil-tax-returns'),
    'description', 'I need my nil returns filed for this year.', 'preferred_contact', 'WhatsApp',
    'consent', true, 'referral_code', 'KEVIN01'));
  perform test.ok(r ->> 'ref' ~ '^EHD-2026-[0-9]{6}$', 'ticket reference format EHD-YYYY-NNNNNN: ' || (r ->> 'ref'));
  perform test.set('t1', r ->> 'ref');
  perform test.ok((public.get_tracked_ticket(r ->> 'tracking_token') ->> 'ref') = r ->> 'ref', 'submitter receives a short tracking session for immediate uploads/payment');
  r2 := public.submit_service_request(jsonb_build_object(
    'name', 'John Mwangi', 'phone', '+254 733 222 333', 'category_id', 'visa',
    'description', 'Help me with a UK visitor visa application please.', 'consent', true,
    'form_data', jsonb_build_object('destination_country', 'United Kingdom', 'travel_purpose', 'Tourist', 'unknown_key', 'dropped')));
  perform test.set('t2', r2 ->> 'ref');
  perform test.ok(right(r2 ->> 'ref', 6)::int = right(r ->> 'ref', 6)::int + 1, 'references are sequential and unique');
end $$;
select test.throws($$select public.submit_service_request('{"name":"X Y","phone":"0711000000","description":"something long enough","consent":false}')$$, 'CONSENT_REQUIRED', 'consent is required');
select test.throws($$select public.submit_service_request('{"name":"X Y","phone":"12345","description":"something long enough","consent":true}')$$, 'INVALID_PHONE', 'invalid phone rejected');
select test.throws($$select public.submit_service_request('{"name":"X Y","phone":"0711000000","description":"my password is 123456 please","consent":true}')$$, 'SECRET_DETECTED', 'passwords/PINs are refused server-side');
select test.throws($$select public.submit_service_request(jsonb_build_object('name','X Y','phone','0711000000','description','recovery please help','consent',true,'service_id',(select id from public.services where slug='hacked-gmail-account-recovery-guidance')))$$, 'MISSING_FIELD:account_identifier', 'service form engine enforces required fields');
select test.throws($$select public.submit_service_request(jsonb_build_object('name','X Y','phone','0711000000','description','visa please help me','consent',true,'category_id','visa','form_data',jsonb_build_object('travel_purpose','Holiday')))$$, 'INVALID_OPTION', 'select fields only accept configured options');
select test.ok((select count(*) from public.tickets) = 0, 'anon cannot read tickets');
select test.throws($$insert into public.tickets (ref) values ('EHD-2026-999999')$$, 'permission denied', 'anon cannot insert tickets directly');
select test.throws($$select public.svc_prepare_payment('x','0711000000')$$, 'permission denied', 'anon cannot call service-role functions');

select test.superuser();
select test.ok((select form_data = '{"destination_country":"United Kingdom","travel_purpose":"Tourist"}'::jsonb from public.tickets where ref = test.get('t2')), 'unknown form keys are dropped, valid ones kept');
select test.ok((select count(*) from public.notifications n join public.tickets t on t.id = n.ticket_id where t.ref = test.get('t1') and n.template = 'ticket_created' and n.channel in ('sms','email')) = 2, 'confirmation queued by SMS and email');
select test.ok((select d.code from public.tickets t join public.departments d on d.id = t.department_id where t.ref = test.get('t1')) = 'kra_tax', 'ticket routed to the KRA and Tax department');
select test.ok(exists (select 1 from public.referrals r join public.tickets t on t.id = r.ticket_id where t.ref = test.get('t1')), 'referral code recorded');

-- Recovery service: fixed KSh 500 consultation fee, payment upfront
select test.anon('41.90.1.11');
do $$ declare r jsonb; begin
  r := public.submit_service_request(jsonb_build_object('name','Paul Recovery','phone','0700123456',
    'service_id',(select id from public.services where slug='hacked-gmail-account-recovery-guidance'),
    'description','My Gmail was hacked yesterday evening.','consent',true,'source','account_recovery',
    'form_data',jsonb_build_object('account_identifier','paul@gmail.com','platform','Gmail / Google','issue_type','Suspicious login','account_state','Hacked')));
  perform test.ok((r ->> 'status') = 'Awaiting Payment' and (r ->> 'assistance_fee')::numeric = 500, 'recovery requests start at Awaiting Payment with the KSh 500 fee');
  perform test.set('t3', r ->> 'ref');
end $$;

-- ===== 4. Tracking =====
select test.anon('41.90.2.20');
select test.ok((select status from public.track_request(test.get('t1'), '+254722000111')) = 'Submitted', 'status summary with reference + phone');
select test.ok(not exists (select 1 from public.track_request(test.get('t1'), '0799999999')), 'wrong phone returns nothing');
select test.ok((public.request_tracking_code('EHD-2026-424242', '0722000111') ->> 'sent')::boolean, 'OTP request for a non-existent ticket answers identically (no enumeration)');
select test.ok((public.request_tracking_code(test.get('t1'), '0722000111') ->> 'sent')::boolean, 'OTP requested for a real ticket');
select test.superuser();
select test.ok((select count(*) from public.notifications where template = 'tracking_code') = 1, 'only the real ticket produced an SMS code');
select test.set('code', (select payload ->> 'code' from public.notifications where template = 'tracking_code'));
select test.anon('41.90.2.20');
select test.ok((public.verify_tracking_code(test.get('t1'), '0722000111', '000000') ->> 'ok')::boolean is false or test.get('code') = '000000', 'wrong code rejected');
do $$ declare r jsonb; begin
  r := public.verify_tracking_code(test.get('t1'), '0722000111', test.get('code'));
  perform test.ok((r ->> 'ok')::boolean and length(r ->> 'token') = 64, 'correct code returns a session token');
  perform test.set('token1', r ->> 'token');
end $$;
select test.throws($$select public.verify_tracking_code(test.get('t1'), '0722000111', test.get('code'))$$, 'INVALID_CODE', 'codes are single-use');
select test.ok((public.get_tracked_ticket(test.get('token1')) ->> 'ref') = test.get('t1'), 'full tracking view with a valid token');
select test.throws($$select public.get_tracked_ticket('deadbeef')$$, 'SESSION_EXPIRED', 'invalid token refused');
select test.superuser();
select test.ok((select payload ? 'code' from public.notifications where template = 'tracking_code'), 'code present until the SMS is dispatched');

-- Brute force / enumeration protection
select test.anon('41.90.9.99');
do $$ begin for i in 1..10 loop perform public.track_request('EHD-2026-000777', '0711111111'); end loop; end $$;
select test.throws($$select public.track_request('EHD-2026-000777', '0711111111')$$, 'RATE_LIMITED', 'repeated lookups of one reference are rate limited');
do $$ begin for i in 1..3 loop perform public.request_tracking_code('EHD-2026-000888', '0711111111'); end loop; end $$;
select test.throws($$select public.request_tracking_code('EHD-2026-000888', '0711111111')$$, 'RATE_LIMITED', 'OTP requests are rate limited per reference');

-- ===== 5. Assignment and agent permission boundaries =====
select test.login('44444444-4444-4444-4444-444444444444');
select test.ok(not exists (select 1 from public.ticket_list where ref = test.get('t1')), 'visa agent cannot see a KRA ticket');
select test.throws($$select public.change_ticket_status((select id from public.tickets where ref = test.get('t1')), 'Under Review')$$, 'FORBIDDEN|null', 'visa agent cannot update a KRA ticket');
select test.login('33333333-3333-3333-3333-333333333333', 'aal1');
select test.ok(not exists (select 1 from public.ticket_list), 'without MFA (aal1) staff permissions are withheld');
select test.login('33333333-3333-3333-3333-333333333333');
select test.set('id1', (select id::text from public.ticket_list where ref = test.get('t1')));
select test.ok(test.get('id1') is not null, 'KRA agent sees the ticket in the department queue');
select test.throws($$select public.change_ticket_status(test.get('id1')::uuid, 'Under Review')$$, 'FORBIDDEN', 'agent cannot update an unassigned department ticket');
select test.throws($$select public.assign_ticket(test.get('id1')::uuid, '44444444-4444-4444-4444-444444444444')$$, 'FORBIDDEN', 'agent cannot assign tickets to others');
select public.assign_ticket(test.get('id1')::uuid, auth.uid(), 'Picking up');
select public.accept_ticket(test.get('id1')::uuid);
select test.ok((select status from public.tickets where id = test.get('id1')::uuid) = 'Assigned', '6. agent assigned (status Assigned)');
select public.change_ticket_status(test.get('id1')::uuid, 'In Progress', 'We have started on your returns.', 'Checked iTax status');
select test.throws($$select public.change_ticket_status(test.get('id1')::uuid, 'Refunded')$$, 'INVALID_TRANSITION', 'invalid transitions are refused');
select test.throws($$select public.change_ticket_status(test.get('id1')::uuid, 'Awaiting Payment')$$, 'FEE_REQUIRED', 'payment cannot be requested before a fee is set');

-- 7. Customer sees the update
select test.anon('41.90.2.20');
select test.ok((public.get_tracked_ticket(test.get('token1')) ->> 'latest_comment') = 'We have started on your returns.', '7. customer sees the public comment');
select test.ok((public.get_tracked_ticket(test.get('token1')) ->> 'agent') = 'Kevin K.', 'customer sees the agent display name');
select test.ok(position('Checked iTax' in public.get_tracked_ticket(test.get('token1'))::text) = 0, 'internal notes are never shown to customers');

-- 8-9. Agent requests documents; customer uploads securely
select test.login('33333333-3333-3333-3333-333333333333');
select public.change_ticket_status(test.get('id1')::uuid, 'Awaiting Customer Information', 'Please upload a copy of your ID.', null, 'Copy of national ID (front and back)');
select test.anon('41.90.2.20');
select test.ok((public.get_tracked_ticket(test.get('token1')) ->> 'outstanding_requirements') like 'Copy of national ID%', '8. outstanding requirements visible to the customer');
select test.ok((public.authorize_ticket_upload(test.get('t1'), test.get('token1')) ->> 'actor') = 'guest', '9. guest upload authorised by tracking session');
select test.throws($$select public.authorize_ticket_upload(test.get('t2'), test.get('token1'))$$, 'FORBIDDEN', 'a token for one ticket cannot upload to another');
select public.tracked_add_message(test.get('token1'), 'Uploaded my ID now, thanks.');
select test.throws($$select public.tracked_add_message(test.get('token1'), 'my M-Pesa PIN is 1234')$$, 'SECRET_DETECTED', 'customers are stopped from sending PINs');
select test.service();
select test.set('doc1', public.svc_register_document(test.get('id1')::uuid, (select customer_id from public.tickets where id = test.get('id1')::uuid),
  'customer_upload', 'guest', null, 'tickets/2026/' || test.get('id1') || '/a1b2c3d4.pdf', 'national-id.pdf', 'application/pdf', 120000,
  repeat('a', 64), true)::text);
select test.throws($$select public.svc_register_document(null, null, 'customer_upload', 'guest', null, 'tickets/2026/x/evil.exe', 'evil.exe', 'application/x-msdownload', 10, null, true)$$, 'check constraint|violates', 'disallowed file types rejected by the database');

-- 10-12. Agent completes, uploads deliverable; customer is notified and downloads
select test.login('33333333-3333-3333-3333-333333333333');
select public.change_ticket_status(test.get('id1')::uuid, 'In Progress', 'Thanks, documents received.', null, '');
select test.service();
select test.set('doc2', public.svc_register_document(test.get('id1')::uuid, (select customer_id from public.tickets where id = test.get('id1')::uuid),
  'deliverable', 'staff', '33333333-3333-3333-3333-333333333333', 'tickets/2026/' || test.get('id1') || '/e5f6a7b8.pdf', 'nil-return-receipt.pdf', 'application/pdf', 50000, null, true)::text);
select test.login('33333333-3333-3333-3333-333333333333');
select public.change_ticket_status(test.get('id1')::uuid, 'Completed', 'Your nil return has been filed. Download the receipt below.');
select test.superuser();
select test.ok(exists (select 1 from public.notifications n where n.ticket_id = test.get('id1')::uuid and n.template = 'ticket_completed'), '11. completion notification queued');
select test.ok((select completed_at is not null and closed_at is not null from public.tickets where id = test.get('id1')::uuid), 'completed_at recorded');
select test.anon('41.90.2.20');
select test.ok((public.authorize_document_download(test.get('doc2')::uuid, test.get('token1')) ->> 'name') = 'nil-return-receipt.pdf', '12. customer authorised to download the deliverable');
select test.throws($$select public.authorize_document_download(test.get('doc2')::uuid, null)$$, 'FORBIDDEN', 'download without identity refused');
select test.superuser();
select test.ok((select count(*) from public.document_access_logs where document_id = test.get('doc2')::uuid and action = 'download') = 1, 'document access is logged');

-- 13. Customer rates the service (verified review)
select test.anon('41.90.2.20');
select test.ok((public.get_tracked_ticket(test.get('token1')) ->> 'can_review')::boolean, 'review offered after completion');
select public.tracked_submit_review(test.get('token1'), '{"overall":5,"professionalism":5,"communication":4,"satisfaction":5,"comment":"Fast and very professional service, thank you!","allow_public":true}');
select test.throws($$select public.tracked_submit_review(test.get('token1'), '{"overall":1,"professionalism":1,"communication":1,"satisfaction":1}')$$, 'ALREADY_REVIEWED', 'one review per ticket');
select test.ok((select count(*) from public.public_testimonials) = 1 and (select display_name from public.public_testimonials) = 'Mary W.', 'opted-in review appears as a genuine testimonial with initials only');

-- 14. Administrator reviews the complete history
select test.login('11111111-1111-1111-1111-111111111111');
do $$ declare h jsonb; begin
  h := public.get_ticket_staff(test.get('id1')::uuid);
  perform test.ok(jsonb_array_length(h -> 'history') >= 10, '14. admin sees the full history (' || jsonb_array_length(h -> 'history') || ' events)');
  perform test.ok(jsonb_array_length(h -> 'notes') = 1, 'internal notes visible to staff');
  perform test.ok(not (h::text like '%storage_path%'), 'staff view never exposes storage paths');
end $$;
select test.throws($$update public.ticket_status_history set public_comment = 'tampered'$$, 'permission denied', 'history cannot be edited through the API');
select test.service();
select test.throws($$update public.ticket_status_history set public_comment = 'tampered'$$, 'APPEND_ONLY', 'history cannot be edited even with the service role');
select test.throws($$delete from public.audit_logs$$, 'APPEND_ONLY', 'audit log is append-only');

-- ===== Payments =====
-- Ticket 2 (visa): supervisor sets fee and requests payment
select test.login('22222222-2222-2222-2222-222222222222');
select test.set('id2', (select id::text from public.tickets where ref = test.get('t2')));
select public.assign_ticket(test.get('id2')::uuid, '44444444-4444-4444-4444-444444444444', 'Visa specialist');
select test.login('44444444-4444-4444-4444-444444444444');
select public.set_ticket_fee(test.get('id2')::uuid, 1500, 'Form preparation and appointment booking');
select public.change_ticket_status(test.get('id2')::uuid, 'In Progress');
select public.change_ticket_status(test.get('id2')::uuid, 'Awaiting Payment', 'Please pay the assistance fee to continue.');
select test.throws($$select public.change_ticket_status(test.get('id2')::uuid, 'Payment Confirmed')$$, 'FORBIDDEN_TRANSITION', 'staff can never mark a ticket paid by hand');
select test.service();
do $$ declare p jsonb; r text; begin
  p := public.svc_prepare_payment(test.get('t2'), '0733222333');
  perform test.ok((p ->> 'amount')::numeric = 1500 and p ->> 'phone' = '254733222333', 'payment amount comes from the database');
  perform public.svc_record_stk_request((p ->> 'payment_id')::uuid, 'm-1', 'ws_CO_FAIL', '254733222333', 1500, '{}', true, 'ok');
  r := public.svc_record_mpesa_result('ws_CO_FAIL', 1032, 'Request cancelled by user', null, null, null, null, '{}', false);
  perform test.ok(r = 'cancelled', 'payment failure recorded (' || r || ')');
  perform test.ok((select status from public.tickets where ref = test.get('t2')) = 'Awaiting Payment', 'failed payment leaves ticket awaiting payment');
  p := public.svc_prepare_payment(test.get('t2'), '0733222333');
  perform public.svc_record_stk_request((p ->> 'payment_id')::uuid, 'm-2', 'ws_CO_OK', '254733222333', 1500, '{}', true, 'ok');
  perform test.throws($q$select public.svc_record_mpesa_result('ws_CO_OK', 0, 'ok', 'SGH1234567', 1500, '254733222333', now(), '{}', false)$q$, 'UNVERIFIED_PAYMENT', 'unverified success callbacks are not trusted');
  r := public.svc_record_mpesa_result('ws_CO_OK', 0, 'The service request is processed successfully.', 'SGH1234567', 1500, '254733222333', now(), '{"Body":{}}', true);
  perform test.ok(r = 'paid', 'verified payment accepted');
  r := public.svc_record_mpesa_result('ws_CO_OK', 0, 'dup', 'SGH1234567', 1500, '254733222333', now(), '{}', true);
  perform test.ok(r = 'duplicate', 'duplicate callback ignored');
  perform test.ok((select callback_count from public.payment_transactions where checkout_request_id = 'ws_CO_OK') = 2, 'duplicate callbacks counted');
  perform test.ok((select count(*) from public.payments where ticket_id = test.get('id2')::uuid and status = 'paid') = 1, 'exactly one paid payment');
  perform test.ok((select status || '/' || payment_status from public.tickets where ref = test.get('t2')) = 'Payment Confirmed/paid', 'ticket moved to Payment Confirmed');
  perform test.ok((select receipt_number ~ '^EHD-RCPT-2026-[0-9]{6}$' from public.payments where status = 'paid'), 'receipt number issued');
  perform test.throws($q$select public.svc_prepare_payment(test.get('t2'), '0733222333')$q$, 'PAYMENT_NOT_DUE', 'cannot pay twice');
end $$;
-- Amount mismatch on the recovery ticket
do $$ declare p jsonb; r text; begin
  p := public.svc_prepare_payment(test.get('t3'), '0700123456');
  perform public.svc_record_stk_request((p ->> 'payment_id')::uuid, 'm-3', 'ws_CO_LOW', '254700123456', 500, '{}', true, 'ok');
  r := public.svc_record_mpesa_result('ws_CO_LOW', 0, 'ok', 'SGH7654321', 50, '254700123456', now(), '{}', true);
  perform test.ok(r = 'amount_mismatch', 'underpayment is not accepted as paid');
end $$;

-- Refunds with four-eyes control
select test.login('55555555-5555-5555-5555-555555555555');
select test.set('refund', public.request_refund((select id from public.payments where status = 'paid' and ticket_id = test.get('id2')::uuid), 1500, 'Embassy appointments unavailable')::text);
select test.throws($$select public.process_refund(test.get('refund')::uuid, true, 'REV-001')$$, 'FOUR_EYES', 'the requester cannot process their own refund');
select test.login('88888888-8888-8888-8888-888888888888');
select public.process_refund(test.get('refund')::uuid, true, 'MPESA-REV-QW12');
select test.superuser();
select test.ok((select status || '/' || payment_status from public.tickets where id = test.get('id2')::uuid) = 'Refunded/refunded', 'refund processed and ticket Refunded');
select test.ok(exists (select 1 from public.notifications where ticket_id = test.get('id2')::uuid and template = 'refund_processed'), 'refund notification queued');
select test.login('44444444-4444-4444-4444-444444444444');
select test.throws($$select public.request_refund((select id from public.payments limit 1), 10, 'agent tries refund')$$, 'FORBIDDEN', 'agents cannot request refunds');

-- ===== Registered customers: isolation, claim, dashboard =====
select test.login('66666666-6666-6666-6666-666666666666', 'aal1');
do $$ declare r jsonb; begin
  r := public.submit_service_request(jsonb_build_object('name','Grace Customer','phone','0711222333','category_id','business',
       'description','Register my business name please.','consent',true));
  perform test.set('t4', r ->> 'ref');
end $$;
select test.ok((public.get_my_ticket(test.get('t4')) ->> 'ref') = test.get('t4'), 'customer opens own ticket');
select test.ok((public.customer_dashboard() ->> 'total')::int = 1, 'customer dashboard counts own tickets');
select test.ok(public.get_my_ticket(test.get('t1')) is null, 'customer cannot open another customer''s ticket');
select test.ok((select count(*) from public.tickets) = 1, 'customer row-level isolation on tickets');
select test.ok((select count(*) from public.customers) = 1, 'customer sees only own customer record');
select test.throws($$select public.admin_overview()$$, 'FORBIDDEN', 'customers cannot read admin reports');
select test.throws($$select public.get_ticket_staff(test.get('id1')::uuid)$$, 'FORBIDDEN', 'customers cannot open the staff view');
select public.add_ticket_message((select id from public.tickets where ref = test.get('t4')), 'Is there any update?');

select test.login('77777777-7777-7777-7777-777777777777', 'aal1');
select test.throws($$select public.claim_guest_tickets()$$, 'PHONE_NOT_VERIFIED', 'claiming guest requests needs a verified phone');
select public.start_phone_verification('0722000111');
select test.superuser();
select test.set('pcode', (select payload ->> 'code' from public.notifications where template = 'phone_verification' order by created_at desc limit 1));
select test.login('77777777-7777-7777-7777-777777777777', 'aal1');
select test.ok(public.confirm_phone_verification(test.get('pcode')), 'phone verified by SMS code');
select test.ok(public.claim_guest_tickets() = 1, 'guest request linked to the verified account');
select test.ok((public.get_my_ticket(test.get('t1')) ->> 'status') = 'Completed', 'claimed ticket visible in the account');
select test.ok((public.export_my_data() -> 'tickets' -> 0 ->> 'ref') = test.get('t1'), 'data portability export includes the customer''s tickets');

-- ===== Admin reports =====
select test.login('11111111-1111-1111-1111-111111111111');
select test.ok((public.admin_overview() ->> 'tickets')::int = 6, 'admin overview counts every ticket (2 legacy + 4 new)');
select test.ok((public.admin_overview() ->> 'gross_revenue')::numeric = 1500 and (public.admin_overview() ->> 'revenue')::numeric = 0
               and (public.admin_overview() ->> 'refunds')::numeric = 1500, 'revenue reported net of refunds');
select test.ok(jsonb_array_length(public.report_summary(current_date - 7, current_date) -> 'daily') = 8, 'daily report covers the range');
select test.login('33333333-3333-3333-3333-333333333333');
select test.throws($$select public.admin_overview()$$, 'FORBIDDEN', 'agents cannot read admin reports');
select test.ok((public.agent_dashboard() ->> 'completed_total')::int = 1, 'agent dashboard shows own completed work');
select test.throws($$insert into public.services (category_id, name, slug) values ('kra','Hack','hack')$$, 'row-level security|permission', 'agents cannot create services');
select test.login('11111111-1111-1111-1111-111111111111');
insert into public.services (category_id, name, slug, ehuduma_fee, featured) values ('kra', 'KRA PIN amendment express', 'kra-pin-amendment-express', 800, true);
select public.archive_service((select id from public.services where slug = 'kra-pin-amendment-express'));
select test.anon();
select test.ok(not exists (select 1 from public.services where slug = 'kra-pin-amendment-express'), 'archived services disappear from the public catalogue');
select test.ok((select count(*) from public.services) > 200, 'public catalogue readable by visitors');

-- ===== Legacy data survived =====
select test.anon('41.90.3.3');
select test.ok((select status from public.track_request('EHD-2026-1234', '0712345678')) = 'In Progress', 'legacy request tracked with its original reference');

-- ===== Notification dispatcher =====
select test.service();
do $$ declare n public.notifications; begin
  select * into n from public.svc_claim_notifications(1);
  perform public.svc_complete_notification(n.id, false, 'test', null, 'provider timeout', null);
  perform test.ok((select status = 'queued' and next_attempt_at > now() and attempts = 1 from public.notifications where id = n.id), 'failed send is retried with back-off');
  update public.notifications set next_attempt_at = now() where id = n.id;
  perform public.svc_complete_notification((select id from public.svc_claim_notifications(100) where id = n.id), true, 'test', '{}', null, 'msg-1');
  perform test.ok((select status = 'sent' from public.notifications where id = n.id), 'successful send recorded');
  perform test.ok((select count(*) from public.notification_logs where notification_id = n.id) = 2, 'delivery attempts logged');
end $$;
do $$ declare n public.notifications; begin
  update public.notifications set next_attempt_at = now() - interval '1 day' where template = 'tracking_code';
  for n in select * from public.svc_claim_notifications(100) loop
    perform public.svc_complete_notification(n.id, true, 'test', '{}', null, null);
  end loop;
  perform test.ok(not exists (select 1 from public.notifications where payload ? 'code' and status = 'sent'), 'one-time codes scrubbed after sending');
end $$;
select test.superuser();

-- 0009 Migrate legacy `requests` into tickets (non-destructive) and finalise function privileges.

-- ---------------------------------------------------------------------------
-- Legacy requests -> tickets. The `requests` table is kept untouched as an archive.
-- ---------------------------------------------------------------------------
insert into public.customers (full_name, phone, email, county, preferred_contact)
select distinct on (r.phone)
  case when char_length(btrim(r.name)) >= 2 then left(btrim(r.name), 120) else 'Customer' end,
  r.phone,
  case when r.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(r.email) <= 160 then lower(r.email) end,
  left(r.county, 60),
  case when r.contact in ('Phone call','WhatsApp','Email') then r.contact else 'Phone call' end
from public.requests r
where r.phone ~ '^[0-9]{9,15}$'
order by r.phone, r.created_at desc
on conflict (phone) where profile_id is null do nothing;

with legacy as (
  select r.*,
    case r.status when 'Received' then 'Submitted' else r.status end as new_status,
    (select c.id from public.service_categories c where c.name = r.category or c.id = r.category limit 1) as cat_id
  from public.requests r
  where r.phone ~ '^[0-9]{9,15}$'
    and r.ref ~ '^[A-Z]{2,6}-[0-9]{4}-[0-9]{4,}$'
    and not exists (select 1 from public.tickets t where t.ref = r.ref)
),
ins as (
  insert into public.tickets (ref, customer_id, customer_name, customer_phone, customer_email, preferred_contact, county,
    category_id, service_id, category_name, service_name, subject, description, department_id, status, payment_status,
    latest_public_comment, outstanding_requirements, source, consent_at, created_at, completed_at, closed_at)
  select l.ref,
    (select c.id from public.customers c where c.phone = l.phone and c.profile_id is null),
    case when char_length(btrim(l.name)) >= 2 then left(btrim(l.name), 120) else 'Customer' end,
    l.phone,
    case when l.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then left(lower(l.email), 160) end,
    case when l.contact in ('Phone call','WhatsApp','Email') then l.contact else 'Phone call' end,
    left(l.county, 60),
    l.cat_id,
    (select s.id from public.services s where s.name = l.service and s.category_id = l.cat_id limit 1),
    coalesce(l.category, 'General enquiry'),
    left(coalesce(nullif(l.service, ''), 'Not sure'), 160),
    left(l.subject, 200),
    left(coalesce(nullif(btrim(l.message), ''), nullif(btrim(l.subject), ''), '(no description provided)'), 6000),
    coalesce((select c.department_id from public.service_categories c where c.id = l.cat_id),
             (select id from public.departments where code = 'customer_support')),
    case when exists (select 1 from public.ticket_statuses s where s.code = l.new_status) then l.new_status else 'Submitted' end,
    'not_quoted',
    left(l.comment, 4000), left(l.needs, 2000), 'legacy', l.created_at, l.created_at,
    case when l.new_status = 'Completed' then coalesce(l.updated_at, l.created_at) end,
    case when l.new_status in ('Completed','Rejected','Cancelled') then coalesce(l.updated_at, l.created_at) end
  from legacy l
  returning id, status, created_at, latest_public_comment
)
insert into public.ticket_status_history (ticket_id, event_type, to_status, actor_type, actor_label, public_comment, created_at)
select id, 'migrated', status, 'system', 'EHUDUMA system', coalesce(latest_public_comment, 'Request received.'), created_at from ins;

do $$
declare v_skipped int;
begin
  select count(*) into v_skipped from public.requests r where not exists (select 1 from public.tickets t where t.ref = r.ref);
  if v_skipped > 0 then
    raise notice 'Legacy requests not migrated (invalid phone or reference): %. They remain in public.requests.', v_skipped;
  end if;
end $$;

-- Legacy archive: staff with tickets.view_all can read it; nobody can write it from the API.
revoke all on public.requests from anon, authenticated;
grant select on public.requests to authenticated;
drop policy if exists legacy_requests_read on public.requests;
create policy legacy_requests_read on public.requests for select to authenticated using (public.has_permission('tickets.view_all'));

-- ---------------------------------------------------------------------------
-- Function privileges. Supabase grants EXECUTE on new public functions to anon and
-- authenticated by default, so every function is locked down explicitly here.
-- ---------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f'
             and p.oid not in (select objid from pg_depend where deptype = 'e') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- Helpers used inside RLS policies must be executable by every API role.
grant execute on function public.has_permission(text), public.is_staff(), public.in_department(uuid), public.current_app_role(),
  public.is_org_admin(uuid), public.is_org_member(uuid), public.staff_can_view_ticket(uuid), public.staff_can_act_on_ticket(uuid),
  public.customer_owns_ticket(uuid), public.can_view_ticket(uuid)
  to anon, authenticated;

-- Public (guest) entry points: each is rate limited and validates its input.
grant execute on function public.submit_service_request(jsonb), public.track_request(text, text),
  public.request_tracking_code(text, text), public.verify_tracking_code(text, text, text), public.get_tracked_ticket(text),
  public.tracked_add_message(text, text), public.tracked_submit_review(text, jsonb),
  public.authorize_ticket_upload(text, text), public.authorize_document_download(uuid, text), public.popular_services(int)
  to anon, authenticated;

-- Signed-in users (each function checks permissions or ownership itself).
grant execute on function public.my_access(), public.set_user_role(uuid, text), public.set_user_status(uuid, text),
  public.archive_service(uuid, boolean), public.change_ticket_status(uuid, text, text, text, text),
  public.assign_ticket(uuid, uuid, text), public.accept_ticket(uuid), public.set_ticket_priority(uuid, text),
  public.escalate_ticket(uuid, text), public.set_ticket_fee(uuid, numeric, text), public.add_ticket_message(uuid, text),
  public.add_internal_note(uuid, text), public.cancel_my_ticket(uuid, text), public.get_my_ticket(text),
  public.get_ticket_staff(uuid), public.save_to_vault(uuid, text), public.attach_vault_document(uuid, uuid, boolean),
  public.request_refund(uuid, numeric, text), public.process_refund(uuid, boolean, text), public.retry_notification(uuid),
  public.start_phone_verification(text), public.confirm_phone_verification(text), public.claim_guest_tickets(),
  public.update_notification_preferences(boolean, boolean, boolean), public.submit_review(uuid, jsonb),
  public.moderate_review(uuid, boolean, text), public.export_my_data(), public.customer_dashboard(),
  public.agent_dashboard(), public.admin_overview(), public.report_summary(date, date)
  to authenticated;

-- svc_* functions stay service_role only (Edge Functions). setting() is internal.
revoke execute on function public.setting(text) from anon, authenticated;

-- Future functions are not executable by API roles unless granted explicitly.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Views
grant select on public.ticket_list, public.service_requests to authenticated;
revoke all on public.ticket_list, public.service_requests from anon;

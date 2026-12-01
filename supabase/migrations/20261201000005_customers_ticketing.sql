-- 0005 Customers, organisations and the universal ticketing engine.

-- ---------------------------------------------------------------------------
-- Customers (guests and registered) and organisations
-- ---------------------------------------------------------------------------
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 160),
  org_type text not null check (org_type in ('sme','company','school','hospital','ngo','sacco','institution','other')),
  registration_number text check (char_length(registration_number) <= 60),
  email text check (char_length(email) <= 160),
  phone text check (phone ~ '^[0-9]{9,15}$'),
  county text,
  status text not null default 'active' check (status in ('pending','active','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations on delete cascade,
  profile_id uuid not null references public.profiles on delete cascade,
  member_role text not null default 'member' check (member_role in ('org_admin','member')),
  department text check (char_length(department) <= 80),
  created_at timestamptz not null default now(),
  primary key (organization_id, profile_id)
);
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  plan_name text not null check (char_length(plan_name) <= 80),
  monthly_fee numeric(12,2) not null check (monthly_fee >= 0),
  included_requests int check (included_requests >= 0),
  status text not null default 'active' check (status in ('trial','active','paused','cancelled')),
  starts_on date not null default current_date,
  ends_on date,
  created_at timestamptz not null default now()
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles on delete set null,
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text not null check (phone ~ '^[0-9]{9,15}$'),
  email text check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 160),
  county text check (char_length(county) <= 60),
  preferred_contact text check (preferred_contact in ('Phone call','WhatsApp','Email','SMS')),
  is_restricted boolean not null default false,
  restriction_reason text check (char_length(restriction_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists customers_phone_idx on public.customers(phone);
-- One guest record per phone number; registered customers have their own record.
create unique index if not exists customers_guest_phone_key on public.customers(phone) where profile_id is null;
drop trigger if exists customers_touch on public.customers;
create trigger customers_touch before update on public.customers for each row execute function private.touch_updated_at();

create or replace function public.is_org_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organization_members m
                 where m.organization_id = p_org and m.profile_id = auth.uid() and m.member_role = 'org_admin')
$$;
create or replace function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organization_members m where m.organization_id = p_org and m.profile_id = auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- Ticket statuses and the transition workflow
-- ---------------------------------------------------------------------------
create table if not exists public.ticket_statuses (
  code text primary key,
  sort_order int not null,
  tone text not null check (tone in ('neutral','action','progress','done','stopped')),
  customer_next_action text not null,
  is_open boolean not null default true
);
insert into public.ticket_statuses (code, sort_order, tone, customer_next_action, is_open) values
  ('Submitted', 10, 'neutral', 'We will review your request and contact you.', true),
  ('Awaiting Payment', 20, 'action', 'Pay the EHUDUMA assistance fee so work can start.', true),
  ('Payment Confirmed', 30, 'progress', 'Payment received. Your request is being prepared for an agent.', true),
  ('Under Review', 40, 'progress', 'An agent is checking your request and requirements.', true),
  ('Awaiting Customer Information', 50, 'action', 'We need more information or documents from you. See the outstanding requirements.', true),
  ('Assigned', 60, 'progress', 'An agent has been assigned and will start shortly.', true),
  ('In Progress', 70, 'progress', 'Your agent is working on the request.', true),
  ('Submitted to Relevant Authority', 80, 'progress', 'Submitted to the relevant authority. Their processing time is outside our control.', true),
  ('Awaiting External Authority', 90, 'progress', 'Waiting for the relevant authority to respond. We will update you.', true),
  ('Completed', 100, 'done', 'Your request is complete. Download any documents and rate the service.', false),
  ('Rejected', 110, 'stopped', 'We could not proceed with this request. See the comment for details.', false),
  ('Cancelled', 120, 'stopped', 'This request was cancelled.', false),
  ('Refunded', 130, 'stopped', 'Your payment has been refunded.', false),
  ('Escalated', 140, 'progress', 'A supervisor is reviewing your request.', true)
on conflict (code) do nothing;

create table if not exists public.ticket_status_transitions (
  from_status text not null references public.ticket_statuses,
  to_status text not null references public.ticket_statuses,
  required_permission text references public.permissions,
  primary key (from_status, to_status),
  check (from_status <> to_status)
);
insert into public.ticket_status_transitions (from_status, to_status, required_permission) values
  ('Submitted','Awaiting Payment',null),('Submitted','Under Review',null),('Submitted','Assigned',null),
  ('Submitted','Rejected','tickets.close_sensitive'),('Submitted','Cancelled','tickets.close_sensitive'),('Submitted','Escalated',null),
  ('Awaiting Payment','Payment Confirmed','system.payments'),('Awaiting Payment','Under Review',null),
  ('Awaiting Payment','Cancelled','tickets.close_sensitive'),('Awaiting Payment','Escalated',null),
  ('Payment Confirmed','Under Review',null),('Payment Confirmed','Assigned',null),('Payment Confirmed','In Progress',null),
  ('Payment Confirmed','Refunded','system.payments'),('Payment Confirmed','Escalated',null),
  ('Under Review','Awaiting Payment',null),('Under Review','Awaiting Customer Information',null),('Under Review','Assigned',null),
  ('Under Review','In Progress',null),('Under Review','Rejected','tickets.close_sensitive'),('Under Review','Cancelled','tickets.close_sensitive'),
  ('Under Review','Escalated',null),
  ('Awaiting Customer Information','Under Review',null),('Awaiting Customer Information','In Progress',null),
  ('Awaiting Customer Information','Cancelled','tickets.close_sensitive'),('Awaiting Customer Information','Escalated',null),
  ('Assigned','In Progress',null),('Assigned','Awaiting Customer Information',null),('Assigned','Under Review',null),('Assigned','Escalated',null),
  ('In Progress','Awaiting Customer Information',null),('In Progress','Awaiting Payment',null),
  ('In Progress','Submitted to Relevant Authority',null),('In Progress','Completed',null),('In Progress','Escalated',null),
  ('Submitted to Relevant Authority','Awaiting External Authority',null),('Submitted to Relevant Authority','Completed',null),
  ('Submitted to Relevant Authority','Awaiting Customer Information',null),('Submitted to Relevant Authority','Escalated',null),
  ('Awaiting External Authority','Completed',null),('Awaiting External Authority','In Progress',null),
  ('Awaiting External Authority','Awaiting Customer Information',null),('Awaiting External Authority','Rejected','tickets.close_sensitive'),
  ('Awaiting External Authority','Escalated',null),
  ('Escalated','Under Review',null),('Escalated','Assigned',null),('Escalated','In Progress',null),
  ('Escalated','Rejected','tickets.close_sensitive'),('Escalated','Cancelled','tickets.close_sensitive'),('Escalated','Refunded','system.payments'),
  ('Completed','Escalated','tickets.close_sensitive'),('Completed','Refunded','system.payments'),
  ('Rejected','Under Review','tickets.close_sensitive'),('Rejected','Refunded','system.payments'),
  ('Cancelled','Refunded','system.payments')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Tickets
-- ---------------------------------------------------------------------------
create table if not exists public.ticket_counters (
  year int primary key,
  last_value bigint not null default 0
);

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique check (ref ~ '^[A-Z]{2,6}-[0-9]{4}-[0-9]{4,}$'),
  customer_id uuid not null references public.customers on delete restrict,
  profile_id uuid references public.profiles on delete set null,
  organization_id uuid references public.organizations on delete set null,
  customer_name text not null check (char_length(customer_name) between 2 and 120),
  customer_phone text not null check (customer_phone ~ '^[0-9]{9,15}$'),
  customer_email text check (char_length(customer_email) <= 160),
  preferred_contact text not null default 'Phone call',
  county text check (char_length(county) <= 60),
  category_id text references public.service_categories on delete restrict,
  service_id uuid references public.services on delete restrict,
  category_name text not null,
  service_name text not null check (char_length(service_name) <= 160),
  subject text check (char_length(subject) <= 200),
  description text not null check (char_length(description) <= 6000),
  form_data jsonb not null default '{}' check (jsonb_typeof(form_data) = 'object'),
  department_id uuid references public.departments on delete set null,
  assigned_agent_id uuid references public.agents on delete set null,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'Submitted' references public.ticket_statuses,
  payment_status text not null default 'not_quoted' check (payment_status in ('not_quoted','unpaid','pending','paid','partially_refunded','refunded','waived')),
  assistance_fee numeric(12,2) check (assistance_fee is null or assistance_fee >= 0),
  fee_note text check (char_length(fee_note) <= 300),
  outstanding_requirements text check (char_length(outstanding_requirements) <= 2000),
  latest_public_comment text check (char_length(latest_public_comment) <= 4000),
  expected_response_at timestamptz,
  due_at timestamptz,
  source text not null default 'web' check (source in ('web','account_recovery','phone','whatsapp','walk_in','organization','legacy')),
  referral_code text,
  language text not null default 'en' check (language in ('en','sw')),
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  closed_at timestamptz
);
create index if not exists tickets_status_idx on public.tickets(status, created_at desc);
create index if not exists tickets_department_idx on public.tickets(department_id, status);
create index if not exists tickets_agent_idx on public.tickets(assigned_agent_id, status);
create index if not exists tickets_customer_idx on public.tickets(customer_id);
create index if not exists tickets_profile_idx on public.tickets(profile_id);
create index if not exists tickets_org_idx on public.tickets(organization_id);
create index if not exists tickets_created_idx on public.tickets(created_at desc);
create index if not exists tickets_phone_idx on public.tickets(customer_phone);
drop trigger if exists tickets_touch on public.tickets;
create trigger tickets_touch before update on public.tickets for each row execute function private.touch_updated_at();

-- Server-side reference generator: one row lock per year, transactional, never reused.
create or replace function private.next_ticket_ref() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_year int := extract(year from (now() at time zone 'Africa/Nairobi'))::int;
  v_n bigint;
  v_prefix text := coalesce((select s.value #>> '{}' from public.system_settings s where s.key = 'tickets.prefix'), 'EHD');
begin
  insert into public.ticket_counters as c (year, last_value) values (v_year, 1)
  on conflict (year) do update set last_value = c.last_value + 1
  returning last_value into v_n;
  return v_prefix || '-' || v_year || '-' || lpad(v_n::text, 6, '0');
end $$;

-- Activity history: append-only audit trail of everything that happens to a ticket.
create table if not exists public.ticket_status_history (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.tickets on delete cascade,
  event_type text not null check (event_type in ('created','status_change','assignment','priority','fee','message','document','payment','refund','review','note','migrated')),
  from_status text,
  to_status text,
  actor_id uuid,
  actor_type text not null check (actor_type in ('customer','staff','system')),
  actor_label text,
  public_comment text check (char_length(public_comment) <= 4000),
  internal_note text check (char_length(internal_note) <= 4000),
  document_id uuid,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists ticket_history_ticket_idx on public.ticket_status_history(ticket_id, created_at);
drop trigger if exists ticket_history_append_only on public.ticket_status_history;
create trigger ticket_history_append_only before update or delete on public.ticket_status_history
  for each row when (pg_trigger_depth() = 0) execute function private.forbid_change();

create table if not exists public.ticket_assignments (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.tickets on delete cascade,
  agent_id uuid not null references public.agents on delete cascade,
  assigned_by uuid,
  reason text check (char_length(reason) <= 500),
  assigned_at timestamptz not null default now(),
  accepted_at timestamptz,
  unassigned_at timestamptz
);
create index if not exists ticket_assignments_ticket_idx on public.ticket_assignments(ticket_id);
create index if not exists ticket_assignments_agent_idx on public.ticket_assignments(agent_id) where unassigned_at is null;

create table if not exists public.ticket_messages (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.tickets on delete cascade,
  sender_type text not null check (sender_type in ('customer','staff','system')),
  sender_id uuid,
  sender_label text,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_by_customer_at timestamptz,
  read_by_staff_at timestamptz
);
create index if not exists ticket_messages_ticket_idx on public.ticket_messages(ticket_id, created_at);

create table if not exists public.ticket_internal_notes (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.tickets on delete cascade,
  author_id uuid not null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists ticket_notes_ticket_idx on public.ticket_internal_notes(ticket_id, created_at);
drop trigger if exists ticket_notes_append_only on public.ticket_internal_notes;
create trigger ticket_notes_append_only before update or delete on public.ticket_internal_notes
  for each row when (pg_trigger_depth() = 0) execute function private.forbid_change();

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
create or replace function public.staff_can_view_ticket(p_ticket uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tickets t where t.id = p_ticket and (
      public.has_permission('tickets.view_all')
      or public.has_permission('tickets.manage_all')
      or (t.assigned_agent_id = auth.uid() and public.has_permission('tickets.update_assigned'))
      or (public.has_permission('tickets.view_department') and public.in_department(t.department_id))
    ))
$$;

create or replace function public.staff_can_act_on_ticket(p_ticket uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tickets t where t.id = p_ticket and (
      public.has_permission('tickets.manage_all')
      or (t.assigned_agent_id = auth.uid() and public.has_permission('tickets.update_assigned'))
      or (public.has_permission('tickets.update_department') and public.in_department(t.department_id))
    ))
$$;

create or replace function public.customer_owns_ticket(p_ticket uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.tickets t left join public.customers c on c.id = t.customer_id
    where t.id = p_ticket and (t.profile_id = auth.uid() or c.profile_id = auth.uid()
      or (t.organization_id is not null and public.is_org_admin(t.organization_id))))
$$;

create or replace function public.can_view_ticket(p_ticket uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.customer_owns_ticket(p_ticket) or public.staff_can_view_ticket(p_ticket)
$$;

create or replace function private.actor_label() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(a.display_name, p.display_name, p.full_name, 'EHUDUMA team')
  from public.profiles p left join public.agents a on a.profile_id = p.id where p.id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Submission (guests and signed-in customers)
-- ---------------------------------------------------------------------------
create or replace function private.validate_form_data(p_service uuid, p_category text, p_data jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f record; v jsonb; v_clean jsonb := '{}';
begin
  if p_data is null then p_data := '{}'; end if;
  if jsonb_typeof(p_data) <> 'object' then raise exception 'INVALID_FORM' using errcode = '22023'; end if;
  for f in
    select * from public.service_form_fields
    where active and ((p_service is not null and service_id = p_service) or category_id = p_category)
  loop
    v := p_data -> f.key;
    if v is null or v = 'null'::jsonb or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}') = '') then
      if f.required then raise exception 'MISSING_FIELD:%', f.key using errcode = '22023'; end if;
      continue;
    end if;
    if jsonb_typeof(v) not in ('string','number','boolean') then raise exception 'INVALID_FIELD:%', f.key using errcode = '22023'; end if;
    if char_length(v #>> '{}') > f.max_length then raise exception 'FIELD_TOO_LONG:%', f.key using errcode = '22023'; end if;
    if f.field_type = 'select' and jsonb_array_length(f.options) > 0 and not (f.options ? (v #>> '{}')) then
      raise exception 'INVALID_OPTION:%', f.key using errcode = '22023';
    end if;
    v_clean := v_clean || jsonb_build_object(f.key, v);
  end loop;
  return v_clean;   -- unknown keys are dropped
end $$;

create or replace function private.contains_secret(p_text text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_text, '') ~* '(password|passcode|\motp\M|\mpin\M|m-?pesa pin|backup code|verification code|security answer)\s*(is|:|=|-)?\s*\S*[0-9]{3,}'
$$;

create or replace function public.submit_service_request(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(p ->> 'name');
  v_phone text := private.normalise_phone(p ->> 'phone');
  v_email text := nullif(lower(btrim(p ->> 'email')), '');
  v_desc text := btrim(coalesce(p ->> 'description', ''));
  v_contact text := coalesce(nullif(p ->> 'preferred_contact', ''), 'Phone call');
  v_county text := left(nullif(btrim(p ->> 'county'), ''), 60);
  v_subject text := left(nullif(btrim(p ->> 'subject'), ''), 200);
  v_cat public.service_categories;
  v_svc public.services;
  v_customer uuid;
  v_profile uuid := auth.uid();
  v_org uuid := nullif(p ->> 'organization_id', '')::uuid;
  v_form jsonb;
  v_ticket public.tickets;
  v_status text := 'Submitted';
  v_payment text := 'not_quoted';
  v_fee numeric;
  v_dept uuid;
  v_ref text;
  v_agent uuid;
  v_sla int := coalesce((public.setting('tickets.response_sla_hours') #>> '{}')::int, 24);
  v_ref_code text := upper(nullif(btrim(p ->> 'referral_code'), ''));
  v_token text;
begin
  -- Abuse protection (organisation bulk submissions are limited per organisation instead, in submit_bulk_requests)
  if not (v_org is not null and current_setting('ehuduma.bulk_org', true) = v_org::text and public.is_org_admin(v_org)) then
    perform private.check_rate_limit('submit:ip:' || private.client_ip(), 20, interval '1 hour');
    perform private.check_rate_limit('submit:phone:' || v_phone, 8, interval '1 hour');
  end if;

  -- Validation
  if coalesce((p ->> 'consent')::boolean, false) is not true then raise exception 'CONSENT_REQUIRED' using errcode = '22023'; end if;
  if v_name is null or char_length(v_name) not between 2 and 120 then raise exception 'INVALID_NAME' using errcode = '22023'; end if;
  if v_phone !~ '^[0-9]{9,15}$' or (v_phone like '254%' and v_phone !~ '^254[17][0-9]{8}$') then
    raise exception 'INVALID_PHONE' using errcode = '22023';
  end if;
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 160) then
    raise exception 'INVALID_EMAIL' using errcode = '22023';
  end if;
  if char_length(v_desc) < 10 or char_length(v_desc) > 6000 then raise exception 'INVALID_DESCRIPTION' using errcode = '22023'; end if;
  if private.contains_secret(v_desc) then raise exception 'SECRET_DETECTED' using errcode = '22023'; end if;
  if v_contact not in ('Phone call','WhatsApp','Email','SMS') then v_contact := 'Phone call'; end if;

  if nullif(p ->> 'service_id', '') is not null then
    select * into v_svc from public.services where id = (p ->> 'service_id')::uuid and active and archived_at is null;
    if v_svc.id is null then raise exception 'UNKNOWN_SERVICE' using errcode = '22023'; end if;
    if v_svc.availability = 'unavailable' then raise exception 'SERVICE_UNAVAILABLE' using errcode = '22023'; end if;
    select * into v_cat from public.service_categories where id = v_svc.category_id;
  elsif nullif(p ->> 'category_id', '') is not null then
    select * into v_cat from public.service_categories where id = p ->> 'category_id' and active;
    if v_cat.id is null then raise exception 'UNKNOWN_CATEGORY' using errcode = '22023'; end if;
  end if;

  v_form := private.validate_form_data(v_svc.id, v_cat.id, p -> 'form_data');

  if exists (select 1 from public.customers where phone = v_phone and is_restricted) then
    raise exception 'ACCOUNT_RESTRICTED' using errcode = '42501', hint = 'Please contact EHUDUMA support.';
  end if;
  if v_org is not null and not public.is_org_member(v_org) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_org is not null and not exists (select 1 from public.organizations where id = v_org and status = 'active') then
    raise exception 'ORGANIZATION_NOT_ACTIVE' using errcode = '22023';
  end if;

  -- Customer record: registered customers get their own; guests share one record per phone.
  if v_profile is not null and exists (select 1 from public.profiles where id = v_profile and role = 'customer') then
    select id into v_customer from public.customers where profile_id = v_profile;
    if v_customer is null then
      insert into public.customers (profile_id, full_name, phone, email, county, preferred_contact)
      values (v_profile, v_name, v_phone, v_email, v_county, v_contact) returning id into v_customer;
    end if;
  else
    v_profile := null;  -- staff submitting on behalf of someone create a guest-style record
    insert into public.customers (full_name, phone, email, county, preferred_contact)
    values (v_name, v_phone, v_email, v_county, v_contact)
    on conflict (phone) where profile_id is null do update set email = coalesce(public.customers.email, excluded.email)
    returning id into v_customer;
  end if;

  v_fee := v_svc.ehuduma_fee;
  if v_fee is not null and v_fee > 0 then
    v_payment := 'unpaid';
    if v_svc.payment_upfront then v_status := 'Awaiting Payment'; end if;
  end if;
  v_dept := coalesce(v_svc.department_id, v_cat.department_id,
                     (select id from public.departments where code = 'customer_support'));

  v_ref := private.next_ticket_ref();
  insert into public.tickets (ref, customer_id, profile_id, organization_id, customer_name, customer_phone, customer_email,
    preferred_contact, county, category_id, service_id, category_name, service_name, subject, description, form_data,
    department_id, status, payment_status, assistance_fee, fee_note, expected_response_at, source, referral_code, language, consent_at)
  values (v_ref, v_customer, v_profile, v_org, v_name, v_phone, v_email, v_contact, v_county, v_cat.id, v_svc.id,
    coalesce(v_cat.name, 'General enquiry'), coalesce(v_svc.name, left(nullif(btrim(p ->> 'service_name'), ''), 160), 'Not sure'),
    v_subject, v_desc, v_form, v_dept, v_status, v_payment, v_fee, v_svc.ehuduma_fee_note,
    now() + make_interval(hours => v_sla),
    case when p ->> 'source' in ('web','account_recovery') then p ->> 'source' else 'web' end,
    v_ref_code, case when p ->> 'language' = 'sw' then 'sw' else 'en' end, now())
  returning * into v_ticket;

  insert into public.ticket_status_history (ticket_id, event_type, to_status, actor_id, actor_type, actor_label, public_comment)
  values (v_ticket.id, 'created', v_status, auth.uid(), 'customer', 'Customer', 'Request received.');

  -- Referral (agent network foundation)
  if v_ref_code is not null then
    insert into public.referrals (agent_id, referral_code, ticket_id, customer_id)
    select a.profile_id, v_ref_code, v_ticket.id, v_customer from public.agents a where a.referral_code = v_ref_code and a.active
    on conflict do nothing;
  end if;

  -- Optional automatic assignment to the least-loaded active agent in the department.
  if coalesce((public.setting('tickets.auto_assign'))::boolean, false) and v_status = 'Submitted' then
    select a.profile_id into v_agent
    from public.agents a join public.agent_departments ad on ad.agent_id = a.profile_id
    join public.profiles pr on pr.id = a.profile_id and pr.status = 'active'
    where ad.department_id = v_dept and a.active
      and (select count(*) from public.tickets t join public.ticket_statuses s on s.code = t.status
           where t.assigned_agent_id = a.profile_id and s.is_open) < a.max_open_tickets
    order by (a.county is not null and a.county = v_county) desc,   -- agents covering the customer's county first
             (select count(*) from public.tickets t join public.ticket_statuses s on s.code = t.status
              where t.assigned_agent_id = a.profile_id and s.is_open), random()
    limit 1;
    if v_agent is not null then perform private.do_assign(v_ticket.id, v_agent, null, 'Automatic assignment', 'system'); end if;
  end if;

  -- The submitter gets a 30-minute tracking session so they can upload documents and pay straight away.
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.tracking_sessions (token_hash, ticket_id, expires_at)
  values (private.hash_secret(v_token), v_ticket.id, now() + interval '30 minutes');

  return jsonb_build_object('ref', v_ticket.ref, 'status', v_status, 'assistance_fee', v_fee,
                            'payment_required', v_status = 'Awaiting Payment', 'tracking_token', v_token);
end $$;

-- ---------------------------------------------------------------------------
-- Status changes, assignment, priority, fees, messages
-- ---------------------------------------------------------------------------
create or replace function private.apply_status(p_ticket uuid, p_to text, p_actor_type text, p_comment text, p_note text,
                                                p_outstanding text, p_bypass_permission boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_from text; v_perm text; v_found boolean;
begin
  select status into v_from from public.tickets where id = p_ticket for update;
  if v_from is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_from = p_to then raise exception 'SAME_STATUS' using errcode = '22023'; end if;
  select true, required_permission into v_found, v_perm from public.ticket_status_transitions
  where from_status = v_from and to_status = p_to;
  if not coalesce(v_found, false) then
    raise exception 'INVALID_TRANSITION: % -> %', v_from, p_to using errcode = '22023';
  end if;
  if v_perm is not null and not p_bypass_permission and not public.has_permission(v_perm) then
    raise exception 'FORBIDDEN_TRANSITION: % -> %', v_from, p_to using errcode = '42501';
  end if;
  update public.tickets set
    status = p_to,
    latest_public_comment = coalesce(nullif(btrim(p_comment), ''), latest_public_comment),
    outstanding_requirements = case when p_outstanding is null then outstanding_requirements else nullif(btrim(p_outstanding), '') end,
    completed_at = case when p_to = 'Completed' then now() else completed_at end,
    closed_at = case when p_to in ('Completed','Rejected','Cancelled','Refunded') then now() else null end
  where id = p_ticket;
  insert into public.ticket_status_history (ticket_id, event_type, from_status, to_status, actor_id, actor_type, actor_label, public_comment, internal_note)
  values (p_ticket, 'status_change', v_from, p_to, auth.uid(), p_actor_type,
          case when p_actor_type = 'system' then 'EHUDUMA system' when p_actor_type = 'customer' then 'Customer' else private.actor_label() end,
          nullif(btrim(p_comment), ''), nullif(btrim(p_note), ''));
  if nullif(btrim(p_note), '') is not null and p_actor_type = 'staff' then
    insert into public.ticket_internal_notes (ticket_id, author_id, body) values (p_ticket, auth.uid(), btrim(p_note));
  end if;
end $$;

create or replace function public.change_ticket_status(p_ticket uuid, p_status text, p_public_comment text default null,
                                                      p_internal_note text default null, p_outstanding text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.staff_can_act_on_ticket(p_ticket) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_status = 'Awaiting Payment'
     and coalesce((select assistance_fee from public.tickets where id = p_ticket), 0) <= 0 then
    raise exception 'FEE_REQUIRED' using errcode = '22023', hint = 'Set the assistance fee before requesting payment.';
  end if;
  perform private.apply_status(p_ticket, p_status, 'staff', p_public_comment, p_internal_note, p_outstanding);
  if p_status = 'Awaiting Payment' then
    update public.tickets set payment_status = 'unpaid' where id = p_ticket and payment_status = 'not_quoted';
  end if;
end $$;

create or replace function private.do_assign(p_ticket uuid, p_agent uuid, p_by uuid, p_reason text, p_actor_type text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status text; v_name text;
begin
  select display_name into v_name from public.agents where profile_id = p_agent and active;
  if v_name is null then raise exception 'AGENT_UNAVAILABLE' using errcode = '22023'; end if;
  update public.ticket_assignments set unassigned_at = now() where ticket_id = p_ticket and unassigned_at is null;
  insert into public.ticket_assignments (ticket_id, agent_id, assigned_by, reason) values (p_ticket, p_agent, p_by, left(p_reason, 500));
  update public.tickets set assigned_agent_id = p_agent where id = p_ticket returning status into v_status;
  insert into public.ticket_status_history (ticket_id, event_type, actor_id, actor_type, actor_label, public_comment, metadata)
  values (p_ticket, 'assignment', p_by, p_actor_type, case when p_actor_type = 'system' then 'EHUDUMA system' else private.actor_label() end,
          'Agent ' || v_name || ' is handling your request.', jsonb_build_object('agent_id', p_agent));
  if exists (select 1 from public.ticket_status_transitions where from_status = v_status and to_status = 'Assigned') then
    perform private.apply_status(p_ticket, 'Assigned', case when p_actor_type = 'system' then 'system' else 'staff' end, null, null, null, true);
  end if;
end $$;

create or replace function public.assign_ticket(p_ticket uuid, p_agent uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_dept uuid; v_current uuid;
begin
  select department_id, assigned_agent_id into v_dept, v_current from public.tickets where id = p_ticket;
  if v_dept is null and v_current is null and not exists (select 1 from public.tickets where id = p_ticket) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if public.has_permission('tickets.assign') and (public.has_permission('tickets.manage_all') or public.in_department(v_dept)) then
    null;  -- supervisors/admins
  elsif p_agent = auth.uid() and v_current is null and public.has_permission('tickets.self_assign') and public.in_department(v_dept) then
    null;  -- an agent picking up an unassigned ticket from their own queue
  else
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not public.has_permission('tickets.manage_all')
     and not exists (select 1 from public.agent_departments where agent_id = p_agent and department_id = v_dept) then
    raise exception 'AGENT_NOT_IN_DEPARTMENT' using errcode = '22023';
  end if;
  perform private.do_assign(p_ticket, p_agent, auth.uid(), p_reason, 'staff');
end $$;

create or replace function public.accept_ticket(p_ticket uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.ticket_assignments set accepted_at = now()
  where ticket_id = p_ticket and agent_id = auth.uid() and unassigned_at is null and accepted_at is null;
  if not found then raise exception 'NOT_ASSIGNED' using errcode = '42501'; end if;
  insert into public.ticket_status_history (ticket_id, event_type, actor_id, actor_type, actor_label, internal_note)
  values (p_ticket, 'assignment', auth.uid(), 'staff', private.actor_label(), 'Assignment accepted');
end $$;

create or replace function public.set_ticket_priority(p_ticket uuid, p_priority text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.has_permission('tickets.prioritise') and public.staff_can_view_ticket(p_ticket)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.tickets set priority = p_priority where id = p_ticket;
  insert into public.ticket_status_history (ticket_id, event_type, actor_id, actor_type, actor_label, internal_note, metadata)
  values (p_ticket, 'priority', auth.uid(), 'staff', private.actor_label(), 'Priority set to ' || p_priority, jsonb_build_object('priority', p_priority));
end $$;

create or replace function public.escalate_ticket(p_ticket uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.staff_can_act_on_ticket(p_ticket) or public.customer_owns_ticket(p_ticket)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'REASON_REQUIRED' using errcode = '22023'; end if;
  perform private.apply_status(p_ticket, 'Escalated', case when public.is_staff() then 'staff' else 'customer' end,
                               'Escalated to a supervisor.', p_reason, null);
  update public.tickets set priority = case when priority in ('low','normal') then 'high' else priority end where id = p_ticket;
end $$;

create or replace function public.set_ticket_fee(p_ticket uuid, p_amount numeric, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_pay text;
begin
  if not (public.has_permission('tickets.quote') and public.staff_can_act_on_ticket(p_ticket)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_amount is null or p_amount < 0 or p_amount > 1000000 then raise exception 'INVALID_AMOUNT' using errcode = '22023'; end if;
  select payment_status into v_pay from public.tickets where id = p_ticket for update;
  if v_pay in ('paid','pending','partially_refunded','refunded') then raise exception 'ALREADY_PAID' using errcode = '22023'; end if;
  update public.tickets set assistance_fee = p_amount, fee_note = left(p_note, 300),
         payment_status = case when p_amount = 0 then 'waived' else 'unpaid' end
  where id = p_ticket;
  insert into public.ticket_status_history (ticket_id, event_type, actor_id, actor_type, actor_label, public_comment, metadata)
  values (p_ticket, 'fee', auth.uid(), 'staff', private.actor_label(),
          'EHUDUMA assistance fee: KSh ' || to_char(p_amount, 'FM999,999,990.00') || coalesce('. ' || nullif(btrim(p_note), ''), '')
            || '. Official government fees, if any, are separate.',
          jsonb_build_object('amount', p_amount));
end $$;

create or replace function private.post_message(p_ticket uuid, p_body text, p_sender_type text, p_label text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if char_length(btrim(coalesce(p_body, ''))) < 1 or char_length(p_body) > 4000 then raise exception 'INVALID_MESSAGE' using errcode = '22023'; end if;
  if p_sender_type = 'customer' and private.contains_secret(p_body) then raise exception 'SECRET_DETECTED' using errcode = '22023'; end if;
  perform private.check_rate_limit('msg:' || p_ticket || ':' || coalesce(auth.uid()::text, private.client_ip()), 30, interval '10 minutes');
  insert into public.ticket_messages (ticket_id, sender_type, sender_id, sender_label, body)
  values (p_ticket, p_sender_type, auth.uid(), p_label, btrim(p_body)) returning id into v_id;
  insert into public.ticket_status_history (ticket_id, event_type, actor_id, actor_type, actor_label, metadata)
  values (p_ticket, 'message', auth.uid(), p_sender_type, p_label, jsonb_build_object('message_id', v_id));
  return v_id;
end $$;

create or replace function public.add_ticket_message(p_ticket uuid, p_body text) returns bigint
language plpgsql security definer set search_path = '' as $$
begin
  if public.staff_can_act_on_ticket(p_ticket) then
    return private.post_message(p_ticket, p_body, 'staff', private.actor_label());
  elsif public.customer_owns_ticket(p_ticket) then
    return private.post_message(p_ticket, p_body, 'customer', 'You');
  end if;
  raise exception 'FORBIDDEN' using errcode = '42501';
end $$;

create or replace function public.add_internal_note(p_ticket uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.staff_can_view_ticket(p_ticket) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_body, ''))) < 1 then raise exception 'INVALID_NOTE' using errcode = '22023'; end if;
  insert into public.ticket_internal_notes (ticket_id, author_id, body) values (p_ticket, auth.uid(), left(btrim(p_body), 4000));
  insert into public.ticket_status_history (ticket_id, event_type, actor_id, actor_type, actor_label, internal_note)
  values (p_ticket, 'note', auth.uid(), 'staff', private.actor_label(), left(btrim(p_body), 4000));
end $$;

create or replace function public.cancel_my_ticket(p_ticket uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if not public.customer_owns_ticket(p_ticket) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select status into v_status from public.tickets where id = p_ticket;
  if v_status not in ('Submitted','Awaiting Payment') then raise exception 'CANNOT_CANCEL' using errcode = '22023'; end if;
  perform private.apply_status(p_ticket, 'Cancelled', 'customer', 'Cancelled by the customer.', p_reason, null, true);
end $$;

-- ---------------------------------------------------------------------------
-- Read models
-- ---------------------------------------------------------------------------
-- Staff list view (RLS of the underlying tables applies: security_invoker).
create or replace view public.ticket_list with (security_invoker = true) as
  select t.id, t.ref, t.customer_name, t.customer_phone, t.customer_email, t.county, t.category_id, t.category_name,
         t.service_id, t.service_name, t.subject, t.status, t.priority, t.payment_status, t.assistance_fee,
         t.department_id, d.name as department_name, t.assigned_agent_id, a.display_name as agent_name,
         t.organization_id, t.source, t.created_at, t.updated_at, t.expected_response_at, t.completed_at,
         s.is_open, s.tone,
         (s.is_open and t.expected_response_at < now() and t.status in ('Submitted','Under Review','Payment Confirmed')) as is_overdue
  from public.tickets t
  join public.ticket_statuses s on s.code = t.status
  left join public.departments d on d.id = t.department_id
  left join public.agents a on a.profile_id = t.assigned_agent_id;

-- Spec name for the request record; tickets are the single source of truth.
create or replace view public.service_requests with (security_invoker = true) as select * from public.ticket_list;

-- Full staff view of one ticket, including internal notes and assignments.
create or replace function public.get_ticket_staff(p_ticket uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.staff_can_view_ticket(p_ticket) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return (
    select jsonb_build_object(
      'ticket', to_jsonb(tl), 'description', t.description, 'form_data', t.form_data, 'preferred_contact', t.preferred_contact,
      'outstanding_requirements', t.outstanding_requirements, 'latest_comment', t.latest_public_comment, 'fee_note', t.fee_note,
      'customer_id', t.customer_id, 'has_account', t.profile_id is not null,
      'can_act', public.staff_can_act_on_ticket(t.id),
      'allowed_transitions', coalesce((select jsonb_agg(tr.to_status order by st.sort_order)
                                       from public.ticket_status_transitions tr join public.ticket_statuses st on st.code = tr.to_status
                                       where tr.from_status = t.status
                                         and (tr.required_permission is null or (tr.required_permission <> 'system.payments' and public.has_permission(tr.required_permission)))), '[]'),
      'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at, h.id) from public.ticket_status_history h where h.ticket_id = t.id), '[]'),
      'notes', coalesce((select jsonb_agg(jsonb_build_object('at', n.created_at, 'body', n.body, 'by', coalesce(ag.display_name, pr.full_name, 'Staff')) order by n.created_at)
                         from public.ticket_internal_notes n left join public.agents ag on ag.profile_id = n.author_id
                         left join public.profiles pr on pr.id = n.author_id where n.ticket_id = t.id), '[]'),
      'messages', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at, m.id) from public.ticket_messages m where m.ticket_id = t.id), '[]'),
      'assignments', coalesce((select jsonb_agg(jsonb_build_object('agent', ag.display_name, 'at', x.assigned_at, 'accepted_at', x.accepted_at, 'ended', x.unassigned_at, 'reason', x.reason) order by x.assigned_at)
                               from public.ticket_assignments x join public.agents ag on ag.profile_id = x.agent_id where x.ticket_id = t.id), '[]'),
      'documents', coalesce((select jsonb_agg(to_jsonb(doc) - 'storage_path' - 'sha256' order by doc.created_at)
                             from public.documents doc where doc.ticket_id = t.id and doc.deleted_at is null), '[]'),
      'payments', coalesce((select jsonb_agg(to_jsonb(pm) order by pm.created_at) from public.payments pm where pm.ticket_id = t.id), '[]')
    )
    from public.tickets t join public.ticket_list tl on tl.id = t.id where t.id = p_ticket);
end $$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.subscriptions enable row level security;
alter table public.customers enable row level security;
alter table public.ticket_statuses enable row level security;
alter table public.ticket_status_transitions enable row level security;
alter table public.ticket_counters enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_status_history enable row level security;
alter table public.ticket_assignments enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.ticket_internal_notes enable row level security;

drop policy if exists statuses_read on public.ticket_statuses;
create policy statuses_read on public.ticket_statuses for select to anon, authenticated using (true);
drop policy if exists transitions_read on public.ticket_status_transitions;
create policy transitions_read on public.ticket_status_transitions for select to authenticated using (public.is_staff());

drop policy if exists orgs_read on public.organizations;
create policy orgs_read on public.organizations for select to authenticated
  using (public.is_org_member(id) or public.has_permission('organizations.manage'));
drop policy if exists orgs_manage on public.organizations;
create policy orgs_manage on public.organizations for all to authenticated
  using (public.has_permission('organizations.manage')) with check (public.has_permission('organizations.manage'));
drop policy if exists org_members_read on public.organization_members;
create policy org_members_read on public.organization_members for select to authenticated
  using (profile_id = auth.uid() or public.is_org_admin(organization_id) or public.has_permission('organizations.manage'));
drop policy if exists org_members_manage on public.organization_members;
create policy org_members_manage on public.organization_members for all to authenticated
  using (public.is_org_admin(organization_id) or public.has_permission('organizations.manage'))
  with check (public.is_org_admin(organization_id) or public.has_permission('organizations.manage'));
drop policy if exists subscriptions_read on public.subscriptions;
create policy subscriptions_read on public.subscriptions for select to authenticated
  using (public.is_org_admin(organization_id) or public.has_permission('organizations.manage'));
drop policy if exists subscriptions_manage on public.subscriptions;
create policy subscriptions_manage on public.subscriptions for all to authenticated
  using (public.has_permission('organizations.manage')) with check (public.has_permission('organizations.manage'));

drop policy if exists customers_read on public.customers;
create policy customers_read on public.customers for select to authenticated
  using (profile_id = auth.uid() or public.has_permission('customers.view')
         or exists (select 1 from public.tickets t where t.customer_id = customers.id and public.staff_can_view_ticket(t.id)));
drop policy if exists customers_manage on public.customers;
create policy customers_manage on public.customers for update to authenticated
  using (public.has_permission('customers.manage')) with check (public.has_permission('customers.manage'));

drop policy if exists tickets_read on public.tickets;
create policy tickets_read on public.tickets for select to authenticated
  using (public.can_view_ticket(id));
-- No direct INSERT/UPDATE/DELETE: every change goes through the functions above.
revoke insert, update, delete, truncate on public.tickets, public.ticket_status_history, public.ticket_assignments,
  public.ticket_messages, public.ticket_internal_notes, public.ticket_counters, public.customers from anon, authenticated;
grant update (is_restricted, restriction_reason, full_name, email, county) on public.customers to authenticated;

drop policy if exists history_read on public.ticket_status_history;
create policy history_read on public.ticket_status_history for select to authenticated
  using (public.staff_can_view_ticket(ticket_id));
drop policy if exists assignments_read on public.ticket_assignments;
create policy assignments_read on public.ticket_assignments for select to authenticated
  using (public.staff_can_view_ticket(ticket_id));
drop policy if exists messages_read on public.ticket_messages;
create policy messages_read on public.ticket_messages for select to authenticated
  using (public.can_view_ticket(ticket_id));
drop policy if exists notes_read on public.ticket_internal_notes;
create policy notes_read on public.ticket_internal_notes for select to authenticated
  using (public.staff_can_view_ticket(ticket_id));

do $$
declare t text;
begin
  foreach t in array array['customers','organizations','organization_members','subscriptions','ticket_status_transitions'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row()', t || '_audit', t);
  end loop;
end $$;

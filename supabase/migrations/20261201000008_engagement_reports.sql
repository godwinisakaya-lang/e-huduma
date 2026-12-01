-- 0008 Reviews, complaints, data-protection requests, agent network (referrals, commissions),
-- customer/agent/admin read models and reports.

-- ---------------------------------------------------------------------------
-- Verified reviews (only for the customer's own COMPLETED tickets)
-- ---------------------------------------------------------------------------
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null unique references public.tickets on delete cascade,
  customer_id uuid not null references public.customers on delete cascade,
  agent_id uuid references public.agents on delete set null,
  service_id uuid references public.services on delete set null,
  overall smallint not null check (overall between 1 and 5),
  professionalism smallint not null check (professionalism between 1 and 5),
  communication smallint not null check (communication between 1 and 5),
  satisfaction smallint not null check (satisfaction between 1 and 5),
  comment text check (char_length(comment) <= 2000),
  allow_public boolean not null default false,
  display_name text check (char_length(display_name) <= 40),
  -- Moderation hides a review; the customer's words are never edited.
  status text not null default 'published' check (status in ('published','hidden')),
  moderation_reason text check (char_length(moderation_reason) <= 500),
  moderated_by uuid,
  moderated_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists reviews_agent_idx on public.reviews(agent_id);
-- Comments can never be changed after submission (only status columns via moderate_review).
create or replace function private.reviews_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.overall, new.professionalism, new.communication, new.satisfaction, new.comment, new.ticket_id)
     is distinct from (old.overall, old.professionalism, old.communication, old.satisfaction, old.comment, old.ticket_id) then
    raise exception 'REVIEW_IMMUTABLE' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists reviews_immutable on public.reviews;
create trigger reviews_immutable before update on public.reviews for each row execute function private.reviews_immutable();

create or replace function private.insert_review(p_ticket uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t public.tickets; v_id uuid;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.status <> 'Completed' then raise exception 'NOT_COMPLETED' using errcode = '22023'; end if;
  if exists (select 1 from public.reviews where ticket_id = p_ticket) then raise exception 'ALREADY_REVIEWED' using errcode = '22023'; end if;
  insert into public.reviews (ticket_id, customer_id, agent_id, service_id, overall, professionalism, communication, satisfaction,
                              comment, allow_public, display_name)
  values (t.id, t.customer_id, t.assigned_agent_id, t.service_id, (p ->> 'overall')::smallint, (p ->> 'professionalism')::smallint,
          (p ->> 'communication')::smallint, (p ->> 'satisfaction')::smallint, nullif(left(btrim(p ->> 'comment'), 2000), ''),
          coalesce((p ->> 'allow_public')::boolean, false),
          left(split_part(t.customer_name, ' ', 1), 30) || coalesce(' ' || left(nullif(split_part(t.customer_name, ' ', 2), ''), 1) || '.', ''))
  returning id into v_id;
  insert into public.ticket_status_history (ticket_id, event_type, actor_type, actor_label, metadata)
  values (t.id, 'review', 'customer', 'Customer', jsonb_build_object('overall', (p ->> 'overall')::int));
  return v_id;
end $$;

create or replace function public.submit_review(p_ticket uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not public.customer_owns_ticket(p_ticket) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return private.insert_review(p_ticket, p);
end $$;

create or replace function public.tracked_submit_review(p_token text, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_ticket uuid := private.tracking_ticket(p_token);
begin
  if v_ticket is null then raise exception 'SESSION_EXPIRED' using errcode = '42501'; end if;
  return private.insert_review(v_ticket, p);
end $$;

create or replace function public.moderate_review(p_review uuid, p_hide boolean, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('reviews.moderate') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_hide and char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'REASON_REQUIRED' using errcode = '22023'; end if;
  update public.reviews set status = case when p_hide then 'hidden' else 'published' end,
         moderation_reason = nullif(btrim(p_reason), ''), moderated_by = auth.uid(), moderated_at = now()
  where id = p_review;
end $$;

-- Genuine testimonials: verified, published, customer opted in to public display.
create or replace view public.public_testimonials with (security_invoker = false) as
  select r.id, r.overall, r.comment, r.display_name, s.name as service_name, r.created_at
  from public.reviews r left join public.services s on s.id = r.service_id
  where r.status = 'published' and r.allow_public and r.comment is not null and char_length(r.comment) >= 20;

-- ---------------------------------------------------------------------------
-- Complaints and data-protection requests
-- ---------------------------------------------------------------------------
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid references public.tickets on delete set null,
  profile_id uuid references public.profiles on delete set null,
  subject text not null check (char_length(subject) between 3 and 160),
  body text not null check (char_length(body) between 10 and 4000),
  status text not null default 'open' check (status in ('open','in_review','resolved','closed')),
  resolution text check (char_length(resolution) <= 4000),
  handled_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists complaints_touch on public.complaints;
create trigger complaints_touch before update on public.complaints for each row execute function private.touch_updated_at();

create table if not exists public.data_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles on delete cascade,
  request_type text not null check (request_type in ('access','correction','deletion','portability','objection')),
  details text check (char_length(details) <= 4000),
  status text not null default 'open' check (status in ('open','in_review','completed','rejected')),
  resolution text check (char_length(resolution) <= 4000),
  handled_by uuid,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

alter table public.reviews enable row level security;
alter table public.complaints enable row level security;
alter table public.data_requests enable row level security;

drop policy if exists reviews_read on public.reviews;
create policy reviews_read on public.reviews for select to authenticated
  using (public.customer_owns_ticket(ticket_id) or public.has_permission('reviews.moderate') or public.has_permission('reports.view')
         or (agent_id = auth.uid() and public.is_staff()));
drop policy if exists complaints_own on public.complaints;
create policy complaints_own on public.complaints for select to authenticated
  using (profile_id = auth.uid() or public.has_permission('complaints.manage'));
drop policy if exists complaints_insert on public.complaints;
create policy complaints_insert on public.complaints for insert to authenticated
  with check (profile_id = auth.uid() and status = 'open' and resolution is null and handled_by is null
              and (ticket_id is null or public.customer_owns_ticket(ticket_id)));
drop policy if exists complaints_manage on public.complaints;
create policy complaints_manage on public.complaints for update to authenticated
  using (public.has_permission('complaints.manage')) with check (public.has_permission('complaints.manage'));
drop policy if exists data_requests_own on public.data_requests;
create policy data_requests_own on public.data_requests for select to authenticated
  using (profile_id = auth.uid() or public.has_permission('complaints.manage'));
drop policy if exists data_requests_insert on public.data_requests;
create policy data_requests_insert on public.data_requests for insert to authenticated
  with check (profile_id = auth.uid() and status = 'open' and resolution is null);
drop policy if exists data_requests_manage on public.data_requests;
create policy data_requests_manage on public.data_requests for update to authenticated
  using (public.has_permission('complaints.manage')) with check (public.has_permission('complaints.manage'));
revoke insert, update, delete on public.reviews from anon, authenticated;
revoke delete on public.complaints, public.data_requests from anon, authenticated;
grant select on public.public_testimonials to anon, authenticated;

-- Right to data portability / access: everything we hold about the signed-in customer.
create or replace function public.export_my_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform private.check_rate_limit('export:' || auth.uid(), 5, interval '1 hour');
  return jsonb_build_object(
    'generated_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'customer_records', coalesce((select jsonb_agg(to_jsonb(c)) from public.customers c where c.profile_id = auth.uid()), '[]'),
    'tickets', coalesce((select jsonb_agg(private.ticket_customer_view(t.id) || jsonb_build_object('description', t.description, 'form_data', t.form_data))
                         from public.tickets t where public.customer_owns_ticket(t.id)), '[]'),
    'payments', coalesce((select jsonb_agg(to_jsonb(p) - 'customer_id') from public.payments p where public.customer_owns_ticket(p.ticket_id)), '[]'),
    'reviews', coalesce((select jsonb_agg(to_jsonb(r)) from public.reviews r where public.customer_owns_ticket(r.ticket_id)), '[]'),
    'complaints', coalesce((select jsonb_agg(to_jsonb(c)) from public.complaints c where c.profile_id = auth.uid()), '[]'),
    'data_requests', coalesce((select jsonb_agg(to_jsonb(d)) from public.data_requests d where d.profile_id = auth.uid()), '[]'),
    'notification_preferences', (select to_jsonb(n) from public.notification_preferences n where n.profile_id = auth.uid())
  );
end $$;

-- ---------------------------------------------------------------------------
-- Agent network: referrals and commissions
-- ---------------------------------------------------------------------------
create table if not exists public.referrals (
  id bigint generated always as identity primary key,
  agent_id uuid not null references public.agents on delete cascade,
  referral_code text not null,
  ticket_id uuid not null unique references public.tickets on delete cascade,
  customer_id uuid references public.customers on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.agent_commissions (
  id bigint generated always as identity primary key,
  agent_id uuid not null references public.agents on delete cascade,
  ticket_id uuid not null references public.tickets on delete cascade,
  payment_id uuid not null unique references public.payments on delete cascade,
  rate_percent numeric(5,2) not null check (rate_percent between 0 and 100),
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'pending' check (status in ('pending','approved','paid','void')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
alter table public.referrals enable row level security;
alter table public.agent_commissions enable row level security;
drop policy if exists referrals_read on public.referrals;
create policy referrals_read on public.referrals for select to authenticated using (agent_id = auth.uid() or public.has_permission('agents.manage'));
drop policy if exists commissions_read on public.agent_commissions;
create policy commissions_read on public.agent_commissions for select to authenticated
  using (agent_id = auth.uid() or public.has_permission('agents.manage') or public.has_permission('payments.view'));
drop policy if exists commissions_manage on public.agent_commissions;
create policy commissions_manage on public.agent_commissions for update to authenticated
  using (public.has_permission('payments.refund_process')) with check (public.has_permission('payments.refund_process'));
revoke insert, delete on public.referrals, public.agent_commissions from anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['reviews','complaints','data_requests','agent_commissions'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row()', t || '_audit', t);
  end loop;
end $$;

-- Customer-facing view of one ticket (shared by account, tracking token and agent previews).
create or replace function private.ticket_customer_view(p_ticket uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'ref', t.ref, 'service', t.service_name, 'category', t.category_name, 'subject', t.subject,
    'status', t.status, 'tone', s.tone, 'next_action', s.customer_next_action, 'is_open', s.is_open,
    'priority', t.priority, 'payment_status', t.payment_status, 'assistance_fee', t.assistance_fee, 'fee_note', t.fee_note,
    'department', d.name, 'agent', a.display_name,
    'latest_comment', t.latest_public_comment, 'outstanding_requirements', t.outstanding_requirements,
    'created_at', t.created_at, 'updated_at', t.updated_at, 'expected_response_at', t.expected_response_at,
    'completed_at', t.completed_at,
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('at', h.created_at, 'type', h.event_type, 'from', h.from_status, 'to', h.to_status,
                                          'by', case when h.actor_type = 'staff' then h.actor_label when h.actor_type = 'system' then 'EHUDUMA' else 'You' end,
                                          'comment', h.public_comment) order by h.created_at, h.id)
      from public.ticket_status_history h
      where h.ticket_id = t.id and (h.event_type in ('created','status_change','payment','refund') or h.public_comment is not null)), '[]'),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'at', m.created_at, 'from', m.sender_type, 'by', m.sender_label, 'body', m.body) order by m.created_at, m.id)
      from public.ticket_messages m where m.ticket_id = t.id), '[]'),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object('id', doc.id, 'name', doc.original_name, 'kind', doc.kind, 'size', doc.size_bytes,
                                          'at', doc.created_at, 'status', doc.status) order by doc.created_at)
      from public.documents doc where doc.ticket_id = t.id and doc.customer_visible and doc.deleted_at is null), '[]'),
    'can_review', t.status = 'Completed' and not exists (select 1 from public.reviews r where r.ticket_id = t.id),
    'can_pay', t.status = 'Awaiting Payment' and t.payment_status in ('unpaid','pending') and coalesce(t.assistance_fee, 0) > 0,
    'can_upload', s.is_open
  )
  from public.tickets t join public.ticket_statuses s on s.code = t.status
  left join public.departments d on d.id = t.department_id
  left join public.agents a on a.profile_id = t.assigned_agent_id
  where t.id = p_ticket
$$;

create or replace function public.get_my_ticket(p_ref text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from public.tickets where ref = upper(btrim(p_ref));
  if v_id is null or not public.can_view_ticket(v_id) then return null; end if;
  return private.ticket_customer_view(v_id);
end $$;

create or replace function public.get_my_ticket(p_ref text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from public.tickets where ref = upper(btrim(p_ref));
  if v_id is null or not public.can_view_ticket(v_id) then return null; end if;
  return private.ticket_customer_view(v_id);
end $$;

-- ---------------------------------------------------------------------------
-- Dashboards and reports
-- ---------------------------------------------------------------------------
create or replace function public.customer_dashboard() returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (select t.*, s.is_open from public.tickets t join public.ticket_statuses s on s.code = t.status
                where public.customer_owns_ticket(t.id))
  select jsonb_build_object(
    'total', (select count(*) from mine),
    'active', (select count(*) from mine where is_open),
    'completed', (select count(*) from mine where status = 'Completed'),
    'pending_payments', (select count(*) from mine where status = 'Awaiting Payment' and payment_status in ('unpaid','pending')),
    'awaiting_documents', (select count(*) from mine where status = 'Awaiting Customer Information'),
    'unread_notifications', (select count(*) from public.notifications n where n.profile_id = auth.uid() and n.channel = 'in_app' and n.read_at is null),
    'recent_activity', coalesce((select jsonb_agg(x order by x.at desc) from (
        select h.created_at as at, m.ref, coalesce(h.public_comment, h.to_status) as text
        from public.ticket_status_history h join mine m on m.id = h.ticket_id
        where h.public_comment is not null or h.event_type = 'status_change'
        order by h.created_at desc limit 8) x), '[]'))
  where auth.uid() is not null
$$;

create or replace function public.agent_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return (
    with mine as (select t.*, s.is_open from public.tickets t join public.ticket_statuses s on s.code = t.status where t.assigned_agent_id = auth.uid()),
         queue as (select t.* from public.tickets t join public.ticket_statuses s on s.code = t.status
                   where s.is_open and t.assigned_agent_id is null and public.in_department(t.department_id))
    select jsonb_build_object(
      'assigned_open', (select count(*) from mine where is_open),
      'new_assignments', (select count(*) from public.ticket_assignments a where a.agent_id = auth.uid() and a.unassigned_at is null and a.accepted_at is null),
      'awaiting_customer', (select count(*) from mine where status = 'Awaiting Customer Information'),
      'urgent', (select count(*) from mine where is_open and priority in ('high','urgent')),
      'overdue', (select count(*) from mine where is_open and expected_response_at < now() and status in ('Submitted','Under Review','Assigned','Payment Confirmed')),
      'completed_total', (select count(*) from mine where status = 'Completed'),
      'completed_today', (select count(*) from mine where status = 'Completed' and completed_at >= date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'),
      'department_queue', (select count(*) from queue),
      'avg_rating', (select round(avg(overall)::numeric, 2) from public.reviews r where r.agent_id = auth.uid() and r.status = 'published'),
      'avg_resolution_hours', (select round(avg(extract(epoch from completed_at - created_at) / 3600)::numeric, 1) from mine where completed_at is not null)
    ));
end $$;

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_permission('reports.view') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return (
    select jsonb_build_object(
      'customers', (select count(*) from public.customers),
      'registered_customers', (select count(*) from public.profiles where role = 'customer'),
      'tickets', (select count(*) from public.tickets),
      'new_today', (select count(*) from public.tickets where created_at >= date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi'),
      'new_unassigned', (select count(*) from public.tickets where status = 'Submitted' and assigned_agent_id is null),
      'active', (select count(*) from public.tickets t join public.ticket_statuses s on s.code = t.status where s.is_open),
      'completed', (select count(*) from public.tickets where status = 'Completed'),
      'overdue', (select count(*) from public.ticket_list where is_overdue),
      'gross_revenue', (select coalesce(sum(amount), 0) from public.payments where status in ('paid','partially_refunded','refunded')),
      'revenue', (select coalesce(sum(amount), 0) from public.payments where status in ('paid','partially_refunded','refunded'))
                 - (select coalesce(sum(amount), 0) from public.refunds where status = 'processed'),
      'revenue_month', (select coalesce(sum(amount), 0) from public.payments where status in ('paid','partially_refunded') and paid_at >= date_trunc('month', now())),
      'pending_payments', (select count(*) from public.tickets where status = 'Awaiting Payment'),
      'refunds', (select coalesce(sum(amount), 0) from public.refunds where status = 'processed'),
      'refunds_pending', (select count(*) from public.refunds where status = 'requested'),
      'avg_resolution_hours', (select round(avg(extract(epoch from completed_at - created_at) / 3600)::numeric, 1) from public.tickets where completed_at is not null),
      'satisfaction', (select round(avg(overall)::numeric, 2) from public.reviews where status = 'published'),
      'reviews', (select count(*) from public.reviews),
      'open_complaints', (select count(*) from public.complaints where status in ('open','in_review')),
      'failed_notifications', (select count(*) from public.notifications where status = 'failed'),
      'by_status', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.tickets group by status) x)
    ));
end $$;

create or replace function public.report_summary(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz := (p_from::timestamp at time zone 'Africa/Nairobi');
        v_to timestamptz := ((p_to + 1)::timestamp at time zone 'Africa/Nairobi');
begin
  if not public.has_permission('reports.view') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_to < p_from or p_to - p_from > 366 then raise exception 'INVALID_RANGE' using errcode = '22023'; end if;
  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'created', c, 'completed', k, 'revenue', r) order by d) from (
        select g::date d,
          (select count(*) from public.tickets t where (t.created_at at time zone 'Africa/Nairobi')::date = g::date) c,
          (select count(*) from public.tickets t where (t.completed_at at time zone 'Africa/Nairobi')::date = g::date) k,
          (select coalesce(sum(amount), 0) from public.payments p where p.status in ('paid','partially_refunded') and (p.paid_at at time zone 'Africa/Nairobi')::date = g::date) r
        from generate_series(p_from, p_to, interval '1 day') g) x), '[]'),
    'service_demand', coalesce((select jsonb_agg(x order by x.requests desc) from (
        select service_name as service, category_name as category, count(*) requests,
               count(*) filter (where status = 'Completed') completed
        from public.tickets where created_at >= v_from and created_at < v_to
        group by service_name, category_name order by count(*) desc limit 25) x), '[]'),
    'revenue_by_service', coalesce((select jsonb_agg(x order by x.revenue desc) from (
        select t.service_name as service, sum(p.amount) revenue, count(*) payments
        from public.payments p join public.tickets t on t.id = p.ticket_id
        where p.status in ('paid','partially_refunded') and p.paid_at >= v_from and p.paid_at < v_to
        group by t.service_name order by sum(p.amount) desc limit 25) x), '[]'),
    'revenue_by_department', coalesce((select jsonb_agg(x order by x.revenue desc) from (
        select coalesce(d.name, 'Unassigned') as department, sum(p.amount) revenue
        from public.payments p join public.tickets t on t.id = p.ticket_id left join public.departments d on d.id = t.department_id
        where p.status in ('paid','partially_refunded') and p.paid_at >= v_from and p.paid_at < v_to
        group by d.name) x), '[]'),
    'agents', coalesce((select jsonb_agg(x order by x.completed desc) from (
        select a.display_name as agent,
               count(t.id) filter (where t.created_at >= v_from and t.created_at < v_to) assigned,
               count(t.id) filter (where t.completed_at >= v_from and t.completed_at < v_to) completed,
               round(avg(extract(epoch from t.completed_at - t.created_at) / 3600) filter (where t.completed_at >= v_from and t.completed_at < v_to)::numeric, 1) avg_hours,
               (select round(avg(r.overall)::numeric, 2) from public.reviews r where r.agent_id = a.profile_id and r.created_at >= v_from and r.created_at < v_to) rating
        from public.agents a left join public.tickets t on t.assigned_agent_id = a.profile_id
        group by a.profile_id, a.display_name) x), '[]'),
    'completion_rate', (select round(100.0 * count(*) filter (where status = 'Completed') / nullif(count(*), 0), 1)
                        from public.tickets where created_at >= v_from and created_at < v_to),
    'satisfaction', (select jsonb_build_object('avg', round(avg(overall)::numeric, 2), 'count', count(*),
                       'professionalism', round(avg(professionalism)::numeric, 2), 'communication', round(avg(communication)::numeric, 2))
                     from public.reviews where created_at >= v_from and created_at < v_to)
  );
end $$;

-- Services in demand / recently added, for the public homepage (no personal data).
create or replace function public.popular_services(p_limit int default 8) returns table (id uuid, slug text, name text, category_id text, requests bigint)
language sql stable security definer set search_path = '' as $$
  select s.id, s.slug, s.name, s.category_id, count(t.id) as requests
  from public.services s left join public.tickets t on t.service_id = s.id and t.created_at > now() - interval '90 days'
  where s.active and s.archived_at is null
  group by s.id order by count(t.id) desc, s.featured desc, s.sort_order limit least(greatest(p_limit, 1), 24)
$$;

-- SERVICE ROLE ONLY: generic rate limiter for Edge Functions (e.g. the AI assistant).
create or replace function public.svc_rate_limit(p_key text, p_max int, p_window_seconds int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rate_limit(left(p_key, 200), p_max, make_interval(secs => p_window_seconds));
end $$;

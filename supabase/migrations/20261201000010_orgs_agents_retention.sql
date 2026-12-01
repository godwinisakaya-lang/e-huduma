-- 0010 First-administrator bootstrap, language preference, organisation accounts, agent network,
-- document retention and realtime.

-- ---------------------------------------------------------------------------
-- First administrator: the configured email becomes admin once it is CONFIRMED,
-- and only while no active administrator exists.
-- ---------------------------------------------------------------------------
insert into public.system_settings (key, value, description) values
  ('bootstrap.admin_email', '"dvhansen.org@gmail.com"', 'Becomes administrator after confirming this email, only while no active administrator exists')
on conflict (key) do nothing;

create or replace function private.maybe_bootstrap_admin(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_email text := (select s.value #>> '{}' from public.system_settings s where s.key = 'bootstrap.admin_email');
begin
  if v_email is null or exists (select 1 from public.profiles where role = 'admin' and status = 'active') then return; end if;
  if exists (select 1 from auth.users u where u.id = p_user and u.email_confirmed_at is not null and lower(u.email) = lower(v_email)) then
    insert into public.profiles (id, role, email) select u.id, 'customer', u.email from auth.users u where u.id = p_user on conflict (id) do nothing;
    update public.profiles set role = 'admin' where id = p_user;
    perform private.audit('bootstrap_admin', 'profiles', p_user::text, null, jsonb_build_object('role', 'admin'));
  end if;
end $$;

create or replace function private.on_auth_user_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null and (tg_op = 'INSERT' or old.email_confirmed_at is null) then
    perform private.maybe_bootstrap_admin(new.id);
  end if;
  return new;
end $$;
drop trigger if exists zz_on_auth_user_confirmed on auth.users;   -- "zz" runs after on_auth_user_created
create trigger zz_on_auth_user_confirmed after insert or update of email_confirmed_at on auth.users
  for each row execute function private.on_auth_user_confirmed();
-- If the owner already has a confirmed account, promote now.
select private.maybe_bootstrap_admin(u.id) from auth.users u
where lower(u.email) = lower((select value #>> '{}' from public.system_settings where key = 'bootstrap.admin_email'));

-- ---------------------------------------------------------------------------
-- Language preference (English / Kiswahili) for notifications and the interface
-- ---------------------------------------------------------------------------
alter table public.tickets add column if not exists language text not null default 'en';
alter table public.tickets drop constraint if exists tickets_language_check;
alter table public.tickets add constraint tickets_language_check check (language in ('en','sw'));
alter table public.profiles add column if not exists language text not null default 'en';
alter table public.profiles drop constraint if exists profiles_language_check;
alter table public.profiles add constraint profiles_language_check check (language in ('en','sw'));
grant update (full_name, display_name, language) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Organisation accounts
-- ---------------------------------------------------------------------------
create or replace function public.create_organization(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_phone text := nullif(private.normalise_phone(p ->> 'phone'), '');
begin
  if auth.uid() is null or public.current_app_role() is distinct from 'customer' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  perform private.check_rate_limit('org:create:' || auth.uid(), 3, interval '1 day');
  if char_length(btrim(coalesce(p ->> 'name', ''))) < 2 then raise exception 'INVALID_NAME' using errcode = '22023'; end if;
  insert into public.organizations (name, org_type, registration_number, email, phone, county, status)
  values (left(btrim(p ->> 'name'), 160), coalesce(nullif(p ->> 'org_type', ''), 'other'), left(nullif(btrim(p ->> 'registration_number'), ''), 60),
          left(nullif(lower(btrim(p ->> 'email')), ''), 160), v_phone, left(nullif(p ->> 'county', ''), 60), 'pending')
  returning id into v_id;
  insert into public.organization_members (organization_id, profile_id, member_role) values (v_id, auth.uid(), 'org_admin');
  return v_id;
end $$;

create or replace function public.set_organization_status(p_org uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('organizations.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.organizations set status = p_status, updated_at = now() where id = p_org;
end $$;

-- Members must already have a registered EHUDUMA account (they sign up, then the org admin adds them).
create or replace function public.add_org_member(p_org uuid, p_email text, p_role text default 'member', p_department text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_profile uuid;
begin
  if not public.is_org_admin(p_org) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select id into v_profile from public.profiles where lower(email) = lower(btrim(p_email)) and role = 'customer' and status = 'active';
  if v_profile is null then raise exception 'NOT_REGISTERED' using errcode = '22023', hint = 'Ask them to create an EHUDUMA account first.'; end if;
  insert into public.organization_members (organization_id, profile_id, member_role, department)
  values (p_org, v_profile, case when p_role = 'org_admin' then 'org_admin' else 'member' end, left(p_department, 80))
  on conflict (organization_id, profile_id) do update set member_role = excluded.member_role, department = excluded.department;
end $$;

create or replace function public.remove_org_member(p_org uuid, p_profile uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_org_admin(p_org) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if (select member_role from public.organization_members where organization_id = p_org and profile_id = p_profile) = 'org_admin'
     and (select count(*) from public.organization_members where organization_id = p_org and member_role = 'org_admin') <= 1 then
    raise exception 'LAST_ORG_ADMIN' using errcode = '22023';
  end if;
  delete from public.organization_members where organization_id = p_org and profile_id = p_profile;
end $$;

create or replace function public.submit_bulk_requests(p_org uuid, p_items jsonb, p_consent boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_item jsonb; v_out jsonb := '[]'; v_r jsonb; v_n int := 0;
begin
  if not public.is_org_admin(p_org) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_consent is not true then raise exception 'CONSENT_REQUIRED' using errcode = '22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then raise exception 'INVALID_BATCH' using errcode = '22023'; end if;
  perform private.check_rate_limit('bulk:' || p_org, 10, interval '1 hour');
  perform set_config('ehuduma.bulk_org', p_org::text, true);
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_n := v_n + 1;
    begin
      v_r := public.submit_service_request(v_item || jsonb_build_object('organization_id', p_org, 'consent', true));
      v_out := v_out || jsonb_build_array(jsonb_build_object('row', v_n, 'ref', v_r ->> 'ref'));
    exception when others then
      v_out := v_out || jsonb_build_array(jsonb_build_object('row', v_n, 'error', split_part(sqlerrm, ':', 1)));
    end;
  end loop;
  perform set_config('ehuduma.bulk_org', '', true);
  return v_out;
end $$;

create or replace function public.org_dashboard(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_admin boolean := public.is_org_admin(p_org);
begin
  if not (public.is_org_member(p_org) or public.has_permission('organizations.manage')) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return (
    with t as (select tk.*, s.is_open from public.tickets tk join public.ticket_statuses s on s.code = tk.status
               where tk.organization_id = p_org and (v_admin or tk.profile_id = auth.uid() or public.has_permission('organizations.manage')))
    select jsonb_build_object(
      'organization', (select to_jsonb(o) from public.organizations o where o.id = p_org),
      'is_admin', v_admin,
      'members', case when v_admin or public.has_permission('organizations.manage') then coalesce((
          select jsonb_agg(jsonb_build_object('profile_id', m.profile_id, 'name', p.full_name, 'email', p.email, 'role', m.member_role, 'department', m.department) order by p.full_name)
          from public.organization_members m join public.profiles p on p.id = m.profile_id where m.organization_id = p_org), '[]') else '[]' end,
      'total', (select count(*) from t), 'active', (select count(*) from t where is_open),
      'completed', (select count(*) from t where status = 'Completed'),
      'awaiting_payment', (select count(*) from t where status = 'Awaiting Payment'),
      'tickets', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'ref', ref, 'service', service_name, 'customer', customer_name,
                            'status', status, 'fee', assistance_fee, 'payment_status', payment_status, 'created_at', created_at) order by created_at desc)
                           from (select * from t order by created_at desc limit 200) x), '[]'),
      'subscription', (select to_jsonb(s) from public.subscriptions s where s.organization_id = p_org and s.status in ('trial','active') order by s.starts_on desc limit 1)
    ));
end $$;

-- Consolidated monthly statement (invoice) for an organisation.
create or replace function public.org_statement(p_org uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz := (date_trunc('month', p_month)::timestamp at time zone 'Africa/Nairobi');
        v_to timestamptz := ((date_trunc('month', p_month) + interval '1 month')::timestamp at time zone 'Africa/Nairobi');
begin
  if not (public.is_org_admin(p_org) or public.has_permission('organizations.manage')) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return jsonb_build_object(
    'organization', (select jsonb_build_object('name', name, 'registration_number', registration_number, 'email', email, 'county', county) from public.organizations where id = p_org),
    'month', to_char(date_trunc('month', p_month), 'YYYY-MM'),
    'statement_number', 'EHD-STM-' || to_char(date_trunc('month', p_month), 'YYYYMM') || '-' || upper(left(replace(p_org::text, '-', ''), 6)),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('ref', t.ref, 'date', t.created_at, 'service', t.service_name, 'employee', t.customer_name,
                         'status', t.status, 'fee', t.assistance_fee, 'paid', coalesce((select sum(amount) from public.payments p where p.ticket_id = t.id and p.status in ('paid','partially_refunded')), 0))
                         order by t.created_at)
                       from public.tickets t where t.organization_id = p_org and t.created_at >= v_from and t.created_at < v_to), '[]'),
    'total_fees', (select coalesce(sum(assistance_fee), 0) from public.tickets where organization_id = p_org and created_at >= v_from and created_at < v_to and status not in ('Cancelled','Rejected')),
    'total_paid', (select coalesce(sum(p.amount), 0) from public.payments p join public.tickets t on t.id = p.ticket_id
                   where t.organization_id = p_org and p.status in ('paid','partially_refunded') and t.created_at >= v_from and t.created_at < v_to),
    'subscription', (select jsonb_build_object('plan', plan_name, 'monthly_fee', monthly_fee, 'included_requests', included_requests)
                     from public.subscriptions where organization_id = p_org and status in ('trial','active') and starts_on < (date_trunc('month', p_month) + interval '1 month')::date
                       and (ends_on is null or ends_on >= date_trunc('month', p_month)::date) order by starts_on desc limit 1)
  );
end $$;

-- ---------------------------------------------------------------------------
-- Agent network: public applications, review, commissions payout
-- ---------------------------------------------------------------------------
create table if not exists public.agent_applications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles on delete set null,
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text not null check (phone ~ '^[0-9]{9,15}$'),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 160),
  county text not null check (char_length(county) <= 60),
  sub_county text check (char_length(sub_county) <= 60),
  coverage text check (char_length(coverage) <= 500),
  experience text check (char_length(experience) <= 2000),
  has_cyber_premises boolean not null default false,
  status text not null default 'pending' check (status in ('pending','shortlisted','approved','rejected')),
  review_notes text check (char_length(review_notes) <= 2000),
  reviewed_by uuid,
  reviewed_at timestamptz,
  consent_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists agent_applications_status_idx on public.agent_applications(status, created_at desc);
alter table public.agent_applications enable row level security;
drop policy if exists agent_applications_read on public.agent_applications;
create policy agent_applications_read on public.agent_applications for select to authenticated
  using (public.has_permission('agents.manage') or profile_id = auth.uid());
revoke insert, update, delete on public.agent_applications from anon, authenticated;

create or replace function public.submit_agent_application(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_phone text := private.normalise_phone(p ->> 'phone');
begin
  perform private.check_rate_limit('agentapp:ip:' || private.client_ip(), 5, interval '1 day');
  if coalesce((p ->> 'consent')::boolean, false) is not true then raise exception 'CONSENT_REQUIRED' using errcode = '22023'; end if;
  if v_phone !~ '^[0-9]{9,15}$' then raise exception 'INVALID_PHONE' using errcode = '22023'; end if;
  if exists (select 1 from public.agent_applications where phone = v_phone and status in ('pending','shortlisted')) then
    raise exception 'ALREADY_APPLIED' using errcode = '22023';
  end if;
  insert into public.agent_applications (profile_id, full_name, phone, email, county, sub_county, coverage, experience, has_cyber_premises, consent_at)
  values (auth.uid(), btrim(p ->> 'full_name'), v_phone, lower(btrim(p ->> 'email')), p ->> 'county', nullif(btrim(p ->> 'sub_county'), ''),
          nullif(btrim(p ->> 'coverage'), ''), nullif(btrim(p ->> 'experience'), ''), coalesce((p ->> 'has_cyber_premises')::boolean, false), now())
  returning id into v_id;
  return v_id;
exception when check_violation then raise exception 'INVALID_APPLICATION' using errcode = '22023';
end $$;

create or replace function public.review_agent_application(p_id uuid, p_status text, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('agents.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.agent_applications set status = p_status, review_notes = nullif(btrim(p_notes), ''), reviewed_by = auth.uid(), reviewed_at = now() where id = p_id;
end $$;

alter table public.agent_commissions add column if not exists payout_reference text check (char_length(payout_reference) <= 60);
alter table public.agent_commissions add column if not exists approved_by uuid;

create or replace function public.update_commissions(p_ids bigint[], p_status text, p_reference text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if not public.has_permission('payments.refund_process') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_status not in ('approved','paid','void') then raise exception 'INVALID_STATUS' using errcode = '22023'; end if;
  if p_status = 'paid' and char_length(btrim(coalesce(p_reference, ''))) < 4 then raise exception 'REFERENCE_REQUIRED' using errcode = '22023'; end if;
  update public.agent_commissions set status = p_status,
         approved_by = case when p_status = 'approved' then auth.uid() else approved_by end,
         paid_at = case when p_status = 'paid' then now() else paid_at end,
         payout_reference = case when p_status = 'paid' then btrim(p_reference) else payout_reference end
  where id = any(p_ids)
    and ((p_status = 'approved' and status = 'pending') or (p_status = 'paid' and status = 'approved') or (p_status = 'void' and status in ('pending','approved')));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Document retention (run daily by the documents-retention Edge Function)
-- ---------------------------------------------------------------------------
create or replace function public.svc_documents_for_purge(p_limit int default 100) returns table (id uuid, storage_path text)
language sql stable security definer set search_path = '' as $$
  select d.id, d.storage_path
  from public.documents d join public.tickets t on t.id = d.ticket_id
  where d.deleted_at is null and t.closed_at is not null
    and t.closed_at < now() - make_interval(days => coalesce((public.setting('documents.retention_days') #>> '{}')::int, 365))
    and not exists (select 1 from public.customer_documents v where v.document_id = d.id)               -- kept in a customer's vault
    and not exists (select 1 from public.documents o join public.customer_documents v on v.document_id = o.id
                    where o.storage_path = d.storage_path and o.deleted_at is null)                       -- file shared with a vault copy
  order by t.closed_at limit least(greatest(p_limit, 1), 500)
$$;

create or replace function public.svc_mark_document_purged(p_document uuid) returns void
language sql security definer set search_path = '' as $$
  update public.documents set deleted_at = now(), status = 'deleted' where id = p_document and deleted_at is null;
  insert into public.document_access_logs (document_id, actor_type, action) values (p_document, 'system', 'delete');
$$;

-- ---------------------------------------------------------------------------
-- Realtime: customers get live updates on their tickets and messages (RLS applies to Realtime).
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['tickets','ticket_messages','ticket_status_history'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Privileges for the new functions
-- ---------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('create_organization','set_organization_status','add_org_member','remove_org_member',
             'submit_bulk_requests','org_dashboard','org_statement','submit_agent_application','review_agent_application','update_commissions',
             'svc_documents_for_purge','svc_mark_document_purged') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
grant execute on function public.create_organization(jsonb), public.set_organization_status(uuid, text), public.add_org_member(uuid, text, text, text),
  public.remove_org_member(uuid, uuid), public.submit_bulk_requests(uuid, jsonb, boolean), public.org_dashboard(uuid), public.org_statement(uuid, date),
  public.review_agent_application(uuid, text, text), public.update_commissions(bigint[], text, text) to authenticated;
grant execute on function public.submit_agent_application(jsonb) to anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['agent_applications'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row()', t || '_audit', t);
  end loop;
end $$;

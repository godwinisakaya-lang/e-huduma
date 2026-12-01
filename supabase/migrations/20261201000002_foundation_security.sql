-- 0002 Foundation: private schema, roles & permissions, profiles, departments, agents,
-- system settings, audit logging and rate limiting.
-- Every SECURITY DEFINER function sets search_path = '' and uses fully-qualified names.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public;

-- Remove the legacy policies/functions that are replaced below (they had no fixed search_path).
drop policy if exists "own profile" on public.profiles;
drop policy if exists "guest insert" on public.requests;
drop policy if exists "staff read" on public.requests;
drop policy if exists "staff update" on public.requests;
drop policy if exists "public read services" on public.services;
drop policy if exists "staff manage services" on public.services;
drop function if exists public.track_request(text, text);

-- ---------------------------------------------------------------------------
-- Shared trigger: updated_at
-- ---------------------------------------------------------------------------
create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------------------
-- Roles and permissions
-- ---------------------------------------------------------------------------
create table if not exists public.roles (
  id text primary key check (id ~ '^[a-z_]{2,30}$'),
  name text not null,
  description text,
  is_staff boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.permissions (
  id text primary key check (id ~ '^[a-z_]+\.[a-z_]+$'),
  description text not null
);
create table if not exists public.role_permissions (
  role_id text not null references public.roles on delete cascade,
  permission_id text not null references public.permissions on delete cascade,
  primary key (role_id, permission_id)
);

insert into public.roles (id, name, description, is_staff) values
  ('customer', 'Customer', 'Registered customer. Sees only their own requests.', false),
  ('agent', 'Agent', 'Handles tickets assigned to them or their department queue.', true),
  ('supervisor', 'Supervisor', 'Manages department queues, assignment and escalations.', true),
  ('finance', 'Finance', 'Payments, reconciliation and refunds.', true),
  ('admin', 'Administrator', 'Full access to the platform.', true)
on conflict (id) do nothing;

insert into public.permissions (id, description) values
  ('tickets.view_all', 'View every ticket'),
  ('tickets.view_department', 'View tickets in own departments'),
  ('tickets.update_assigned', 'Update tickets assigned to self'),
  ('tickets.update_department', 'Update any ticket in own departments'),
  ('tickets.manage_all', 'Update any ticket'),
  ('tickets.assign', 'Assign and reassign tickets'),
  ('tickets.self_assign', 'Pick up unassigned tickets in own departments'),
  ('tickets.prioritise', 'Change ticket priority'),
  ('tickets.close_sensitive', 'Reject, cancel or reopen tickets'),
  ('tickets.quote', 'Set the EHUDUMA assistance fee on a ticket'),
  ('tickets.export', 'Export ticket reports'),
  ('customers.view', 'View customer directory and profiles'),
  ('customers.manage', 'Restrict or update customers'),
  ('agents.manage', 'Create, edit, activate and deactivate agents'),
  ('departments.manage', 'Manage departments'),
  ('services.manage', 'Manage service categories, services and forms'),
  ('settings.manage', 'Manage system settings'),
  ('users.manage_roles', 'Change user roles'),
  ('payments.view', 'View payments and transactions'),
  ('payments.refund_request', 'Request refunds'),
  ('payments.refund_process', 'Approve and process refunds'),
  ('reports.view', 'View analytics and reports'),
  ('audit.view', 'View audit logs'),
  ('reviews.moderate', 'Hide or restore abusive reviews'),
  ('complaints.manage', 'Handle complaints and data requests'),
  ('organizations.manage', 'Manage organisation accounts'),
  ('system.payments', 'Reserved for the payment system. Never grant to a role.')
on conflict (id) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r, p from (values
  ('agent','tickets.view_department'),('agent','tickets.update_assigned'),('agent','tickets.self_assign'),('agent','tickets.quote'),
  ('supervisor','tickets.view_department'),('supervisor','tickets.update_assigned'),('supervisor','tickets.self_assign'),('supervisor','tickets.quote'),
  ('supervisor','tickets.update_department'),('supervisor','tickets.assign'),('supervisor','tickets.prioritise'),('supervisor','tickets.close_sensitive'),
  ('supervisor','tickets.export'),('supervisor','customers.view'),('supervisor','reports.view'),('supervisor','complaints.manage'),
  ('supervisor','reviews.moderate'),('supervisor','payments.refund_request'),
  ('finance','tickets.view_all'),('finance','payments.view'),('finance','payments.refund_request'),('finance','payments.refund_process'),
  ('finance','reports.view'),('finance','customers.view'),('finance','tickets.export')
) v(r, p)
on conflict do nothing;
-- Admin gets every permission except the reserved system one.
insert into public.role_permissions (role_id, permission_id)
select 'admin', id from public.permissions where id <> 'system.payments'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user). Legacy roles: 'staff' -> 'agent'.
-- ---------------------------------------------------------------------------
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.profiles'::regclass and contype = 'c' loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end $$;
update public.profiles set role = 'agent' where role = 'staff';
update public.profiles set role = 'customer' where role not in (select id from public.roles);

alter table public.profiles
  add column if not exists full_name text check (char_length(full_name) <= 120),
  add column if not exists display_name text check (char_length(display_name) <= 60),
  add column if not exists email text,
  add column if not exists phone text check (phone ~ '^[0-9]{9,15}$'),
  add column if not exists phone_verified_at timestamptz,
  add column if not exists status text not null default 'active',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
alter table public.profiles drop constraint if exists profiles_status_check;
alter table public.profiles add constraint profiles_status_check check (status in ('active','suspended','deleted'));
alter table public.profiles drop constraint if exists profiles_role_fkey;
alter table public.profiles add constraint profiles_role_fkey foreign key (role) references public.roles(id);
create index if not exists profiles_phone_idx on public.profiles(phone);
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();

-- New auth users always start as customers. Roles are only raised by an admin (set_user_role).
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, role, email, full_name)
  values (new.id, 'customer', new.email, left(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 120))
  on conflict (id) do nothing;
  insert into public.notification_preferences (profile_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- System settings
-- ---------------------------------------------------------------------------
create table if not exists public.system_settings (
  key text primary key check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$'),
  value jsonb not null,
  description text,
  is_public boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users on delete set null
);
insert into public.system_settings (key, value, description, is_public) values
  ('business.name', '"EHUDUMA"', 'Trading name', true),
  ('business.tagline', '"Ni Huduma Place Uko."', 'Tagline', true),
  ('contact.phone_display', '"0748 495 299"', 'Phone number as displayed', true),
  ('contact.phone_e164', '"+254748495299"', 'Phone number for tel: links', true),
  ('contact.whatsapp', '"254748495299"', 'WhatsApp number (digits only)', true),
  ('contact.email', '"dvhansen.org@gmail.com"', 'Support email. Replace with a business address before launch.', true),
  ('business.operating_hours', '"Monday to Saturday, 8:00 am to 6:00 pm (EAT)"', 'Operating hours', true),
  ('tickets.prefix', '"EHD"', 'Ticket reference prefix', false),
  ('tickets.response_sla_hours', '24', 'Expected EHUDUMA first response, in hours', true),
  ('tickets.auto_assign', 'false', 'Automatically assign new tickets to the least-loaded agent in the department', false),
  ('security.require_staff_mfa', 'true', 'Staff permissions require a multi-factor (aal2) session', false),
  ('payments.mpesa_enabled', 'false', 'Turn on once Daraja credentials are configured', true),
  ('notifications.whatsapp_enabled', 'false', 'Turn on once the WhatsApp Business Platform is approved', false),
  ('referrals.commission_percent', '0', 'Agent referral commission as a percentage of the EHUDUMA fee', false),
  ('documents.retention_days', '365', 'Days to keep customer documents after a ticket is closed', false),
  ('documents.max_upload_mb', '10', 'Maximum upload size in MB', true)
on conflict (key) do nothing;

create or replace function public.setting(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select s.value from public.system_settings s where s.key = p_key
$$;
revoke all on function public.setting(text) from public;

-- ---------------------------------------------------------------------------
-- Departments and agents
-- ---------------------------------------------------------------------------
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z_]{2,40}$'),
  name text not null check (char_length(name) between 2 and 80),
  description text check (char_length(description) <= 500),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists departments_touch on public.departments;
create trigger departments_touch before update on public.departments for each row execute function private.touch_updated_at();

insert into public.departments (code, name, description) values
  ('government', 'Government Services', 'eCitizen, identity, civil registration, SHA, NSSF, land, legal and other public services'),
  ('kra_tax', 'KRA and Tax', 'KRA PIN, returns, compliance and eTIMS'),
  ('business', 'Business Registration', 'Business names, companies, AGPO and permits'),
  ('education_employment', 'Education and Employment', 'HELB, KUCCPS, TSC, CVs and job applications'),
  ('immigration_diaspora', 'Immigration and Diaspora', 'Passports, visas, citizenship and diaspora services'),
  ('transport_ntsa', 'Transport and NTSA', 'Driving licences, logbooks and NTSA accounts'),
  ('account_recovery', 'Digital Account Recovery', 'Hacked, locked, deleted or disabled accounts'),
  ('technology', 'Technology and IT', 'Digital and cyber services'),
  ('customer_support', 'Customer Support', 'General enquiries and triage'),
  ('finance', 'Finance and Payments', 'Payments, receipts and refunds')
on conflict (code) do nothing;

create table if not exists public.agents (
  profile_id uuid primary key references public.profiles on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 60),
  employee_code text unique check (employee_code ~ '^[A-Z0-9-]{2,20}$'),
  county text, sub_county text,
  coverage_areas text[] not null default '{}',
  referral_code text unique check (referral_code ~ '^[A-Z0-9]{4,12}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected')),
  active boolean not null default true,
  max_open_tickets int not null default 40 check (max_open_tickets between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists agents_touch on public.agents;
create trigger agents_touch before update on public.agents for each row execute function private.touch_updated_at();

create table if not exists public.agent_departments (
  agent_id uuid not null references public.agents on delete cascade,
  department_id uuid not null references public.departments on delete cascade,
  primary key (agent_id, department_id)
);
create index if not exists agent_departments_dept_idx on public.agent_departments(department_id);

-- ---------------------------------------------------------------------------
-- Authorization helpers (used by RLS policies and RPCs)
-- ---------------------------------------------------------------------------
create or replace function public.current_app_role() returns text
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.status = 'active'
$$;

-- Staff permissions require an MFA (aal2) session when security.require_staff_mfa is on.
create or replace function private.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value = 'false'::jsonb from public.system_settings s where s.key = 'security.require_staff_mfa'), false)
      or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
$$;

create or replace function public.has_permission(p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join public.roles r on r.id = p.role
    join public.role_permissions rp on rp.role_id = p.role
    where p.id = auth.uid() and p.status = 'active' and rp.permission_id = p_perm
      and (not r.is_staff or private.mfa_ok())
  )
$$;

-- Kept for backward compatibility with the original schema.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.roles r on r.id = p.role
    where p.id = auth.uid() and p.status = 'active' and r.is_staff
  ) and private.mfa_ok()
$$;

create or replace function public.in_department(p_department uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.agent_departments ad join public.agents a on a.profile_id = ad.agent_id
    where ad.agent_id = auth.uid() and ad.department_id = p_department and a.active
  )
$$;

-- Lets the frontend decide which portal to show. Contains no secrets.
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'role', p.role,
    'is_staff', coalesce(r.is_staff, false),
    'mfa_required', coalesce(r.is_staff, false) and not private.mfa_ok(),
    'permissions', coalesce((select jsonb_agg(rp.permission_id order by rp.permission_id)
                             from public.role_permissions rp where rp.role_id = p.role), '[]'::jsonb),
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'code', d.code, 'name', d.name))
                             from public.agent_departments ad join public.departments d on d.id = ad.department_id
                             where ad.agent_id = p.id), '[]'::jsonb),
    'full_name', p.full_name, 'display_name', p.display_name,
    'phone', p.phone, 'phone_verified', p.phone_verified_at is not null, 'status', p.status
  )
  from public.profiles p left join public.roles r on r.id = p.role
  where p.id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  old_data jsonb,
  new_data jsonb,
  ip text,
  metadata jsonb not null default '{}'
);
create index if not exists audit_logs_entity_idx on public.audit_logs(entity_type, entity_id);
create index if not exists audit_logs_actor_idx on public.audit_logs(actor_id, occurred_at desc);
create index if not exists audit_logs_time_idx on public.audit_logs(occurred_at desc);

create or replace function private.client_ip() returns text
language sql stable set search_path = '' as $$
  select coalesce(
    nullif(split_part(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1), ''),
    nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip',
    'unknown')
$$;

create or replace function private.audit(p_action text, p_entity text, p_id text, p_old jsonb, p_new jsonb, p_meta jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, old_data, new_data, ip, metadata)
  values (auth.uid(), public.current_app_role(), p_action, p_entity, p_id, p_old, p_new, private.client_ip(), coalesce(p_meta, '{}'))
$$;

create or replace function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_id text;
begin
  v_id := coalesce(to_jsonb(coalesce(new, old)) ->> 'id', to_jsonb(coalesce(new, old)) ->> 'key',
                   to_jsonb(coalesce(new, old)) ->> 'profile_id');
  perform private.audit(lower(tg_op), tg_table_name, v_id,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

create or replace function private.forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin raise exception 'APPEND_ONLY: % rows cannot be changed or deleted', tg_table_name using errcode = '42501'; end $$;

drop trigger if exists audit_logs_append_only on public.audit_logs;
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function private.forbid_change();

do $$
declare t text;
begin
  foreach t in array array['profiles','roles','role_permissions','departments','agents','agent_departments','system_settings'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row()', t || '_audit', t);
  end loop;
end $$;

-- Kenyan local numbers (07.., 01..) become 2547.., 2541..; everything else is digits only.
create or replace function private.normalise_phone(p text) returns text
language sql immutable set search_path = '' as $$
  select case when d ~ '^0[17][0-9]{8}$' then '254' || substr(d, 2) else d end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x
$$;

-- ---------------------------------------------------------------------------
-- Rate limiting (sliding window, stored in the private schema)
-- ---------------------------------------------------------------------------
create table if not exists private.rate_limit_hits (
  id bigint generated always as identity primary key,
  key text not null,
  hit_at timestamptz not null default now()
);
create index if not exists rate_limit_hits_key_idx on private.rate_limit_hits(key, hit_at);

create or replace function private.check_rate_limit(p_key text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  delete from private.rate_limit_hits where key = p_key and hit_at < now() - p_window;
  select count(*) into v_count from private.rate_limit_hits where key = p_key and hit_at >= now() - p_window;
  if v_count >= p_max then
    raise exception 'RATE_LIMITED' using errcode = 'P0429', hint = 'Too many attempts. Please wait and try again.';
  end if;
  insert into private.rate_limit_hits (key) values (p_key);
end $$;

-- ---------------------------------------------------------------------------
-- RLS for the tables above
-- ---------------------------------------------------------------------------
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.system_settings enable row level security;
alter table public.departments enable row level security;
alter table public.agents enable row level security;
alter table public.agent_departments enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists roles_read on public.roles;
create policy roles_read on public.roles for select to authenticated using (true);
drop policy if exists permissions_read on public.permissions;
create policy permissions_read on public.permissions for select to authenticated using (true);
drop policy if exists role_permissions_read on public.role_permissions;
create policy role_permissions_read on public.role_permissions for select to authenticated using (true);

drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_permission('customers.view') or public.has_permission('agents.manage'));
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
-- Column-level: a user may only edit their own names. Role, status and phone go through RPCs.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name, display_name) on public.profiles to authenticated;

drop policy if exists settings_public_read on public.system_settings;
create policy settings_public_read on public.system_settings for select to anon, authenticated
  using (is_public or public.has_permission('settings.manage'));
drop policy if exists settings_manage on public.system_settings;
create policy settings_manage on public.system_settings for all to authenticated
  using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));

drop policy if exists departments_read on public.departments;
create policy departments_read on public.departments for select to anon, authenticated using (active or public.is_staff());
drop policy if exists departments_manage on public.departments;
create policy departments_manage on public.departments for all to authenticated
  using (public.has_permission('departments.manage')) with check (public.has_permission('departments.manage'));

drop policy if exists agents_read on public.agents;
create policy agents_read on public.agents for select to authenticated using (public.is_staff());
drop policy if exists agents_manage on public.agents;
create policy agents_manage on public.agents for all to authenticated
  using (public.has_permission('agents.manage')) with check (public.has_permission('agents.manage'));

drop policy if exists agent_departments_read on public.agent_departments;
create policy agent_departments_read on public.agent_departments for select to authenticated using (public.is_staff());
drop policy if exists agent_departments_manage on public.agent_departments;
create policy agent_departments_manage on public.agent_departments for all to authenticated
  using (public.has_permission('agents.manage')) with check (public.has_permission('agents.manage'));

drop policy if exists audit_read on public.audit_logs;
create policy audit_read on public.audit_logs for select to authenticated using (public.has_permission('audit.view'));
revoke insert, update, delete, truncate on public.audit_logs from anon, authenticated;

-- Role changes (admin only; the last active admin cannot be demoted).
create or replace function public.set_user_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  if not public.has_permission('users.manage_roles') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.roles where id = p_role) then
    raise exception 'UNKNOWN_ROLE' using errcode = '22023';
  end if;
  select role into v_old from public.profiles where id = p_user for update;
  if v_old is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_old = 'admin' and p_role <> 'admin'
     and (select count(*) from public.profiles where role = 'admin' and status = 'active') <= 1 then
    raise exception 'LAST_ADMIN' using errcode = '22023', hint = 'Appoint another administrator first.';
  end if;
  update public.profiles set role = p_role where id = p_user;
end $$;

create or replace function public.set_user_status(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('users.manage_roles') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'CANNOT_CHANGE_SELF' using errcode = '22023'; end if;
  update public.profiles set status = p_status where id = p_user;
  update public.agents set active = (p_status = 'active') where profile_id = p_user;
end $$;

-- Lock down function execution: nothing is callable by PUBLIC by default.
revoke execute on all functions in schema private from public;
revoke execute on function public.set_user_role(uuid, text) from public;
revoke execute on function public.set_user_status(uuid, text) from public;
grant execute on function public.set_user_role(uuid, text), public.set_user_status(uuid, text) to authenticated;
grant execute on function public.my_access() to authenticated;
-- Note: private.* functions are only ever invoked from SECURITY DEFINER functions owned by the
-- migration role, so anon/authenticated need no grants on the private schema at all.

-- 0003 Dynamic service management: categories, services (extends the legacy table in place),
-- requirements and configurable form fields. Seed data follows in 0004.

create table if not exists public.service_categories (
  id text primary key check (id ~ '^[a-z0-9_-]{2,40}$'),
  name text not null check (char_length(name) between 2 and 80),
  icon text check (char_length(icon) <= 16),
  blurb text check (char_length(blurb) <= 160),
  description text check (char_length(description) <= 4000),
  department_id uuid references public.departments on delete set null,
  sort_order int not null default 100,
  active boolean not null default true,
  seo_title text check (char_length(seo_title) <= 70),
  seo_description text check (char_length(seo_description) <= 170),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists service_categories_touch on public.service_categories;
create trigger service_categories_touch before update on public.service_categories for each row execute function private.touch_updated_at();

-- Extend the existing services table without dropping it, so admin-added services survive.
alter table public.services
  add column if not exists slug text,
  add column if not exists detailed_description text check (char_length(detailed_description) <= 8000),
  add column if not exists requirements_summary text check (char_length(requirements_summary) <= 4000),
  add column if not exists ehuduma_fee numeric(12,2) check (ehuduma_fee is null or ehuduma_fee >= 0),
  add column if not exists ehuduma_fee_note text check (char_length(ehuduma_fee_note) <= 300),
  add column if not exists payment_upfront boolean not null default false,
  add column if not exists official_fee numeric(12,2) check (official_fee is null or official_fee >= 0),
  add column if not exists official_fee_note text check (char_length(official_fee_note) <= 300),
  add column if not exists third_party_fee numeric(12,2) check (third_party_fee is null or third_party_fee >= 0),
  add column if not exists third_party_fee_note text check (char_length(third_party_fee_note) <= 300),
  add column if not exists handling_time text check (char_length(handling_time) <= 80),
  add column if not exists authority_disclaimer text check (char_length(authority_disclaimer) <= 600),
  add column if not exists seo_title text check (char_length(seo_title) <= 70),
  add column if not exists seo_description text check (char_length(seo_description) <= 170),
  add column if not exists featured boolean not null default false,
  add column if not exists availability text not null default 'available',
  add column if not exists department_id uuid references public.departments on delete set null,
  add column if not exists sort_order int not null default 100,
  add column if not exists is_builtin boolean not null default false,
  add column if not exists archived_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

alter table public.services drop constraint if exists services_availability_check;
alter table public.services add constraint services_availability_check check (availability in ('available','limited','unavailable'));
alter table public.services drop constraint if exists services_name_check;
alter table public.services add constraint services_name_check check (char_length(name) between 2 and 160);
alter table public.services drop constraint if exists services_description_check;
alter table public.services add constraint services_description_check check (char_length(description) <= 600);

-- Give legacy admin-added services a unique slug.
with s as (
  select id, trim(both '-' from regexp_replace(regexp_replace(lower(name), '&', 'and', 'g'), '[^a-z0-9]+', '-', 'g')) as base,
         row_number() over (partition by trim(both '-' from regexp_replace(regexp_replace(lower(name), '&', 'and', 'g'), '[^a-z0-9]+', '-', 'g')) order by created_at) as n
  from public.services where slug is null
)
update public.services t set slug = case when s.n = 1 then s.base else s.base || '-' || s.n end
from s where t.id = s.id;
alter table public.services alter column slug set not null;
create unique index if not exists services_slug_key on public.services(slug);
alter table public.services drop constraint if exists services_slug_check;
alter table public.services add constraint services_slug_check check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 120);
create index if not exists services_category_idx on public.services(category_id) where archived_at is null;
create index if not exists services_featured_idx on public.services(featured) where featured and active;
drop trigger if exists services_touch on public.services;
create trigger services_touch before update on public.services for each row execute function private.touch_updated_at();

create table if not exists public.service_requirements (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services on delete cascade,
  kind text not null default 'document' check (kind in ('document','requirement','eligibility')),
  label text not null check (char_length(label) between 2 and 200),
  details text check (char_length(details) <= 1000),
  required boolean not null default true,
  sort_order int not null default 100,
  created_at timestamptz not null default now()
);
create index if not exists service_requirements_service_idx on public.service_requirements(service_id);

-- Configurable form engine. A field belongs to one service, or to a whole category (applies to all its services).
create table if not exists public.service_form_fields (
  id uuid primary key default gen_random_uuid(),
  service_id uuid references public.services on delete cascade,
  category_id text references public.service_categories on delete cascade,
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  label text not null check (char_length(label) between 2 and 160),
  field_type text not null check (field_type in ('text','textarea','number','date','select','checkbox','email','phone','country','county')),
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array'),
  required boolean not null default false,
  help_text text check (char_length(help_text) <= 300),
  placeholder text check (char_length(placeholder) <= 120),
  max_length int not null default 500 check (max_length between 1 and 4000),
  sort_order int not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check ((service_id is null) <> (category_id is null))
);
create unique index if not exists service_form_fields_service_key on public.service_form_fields(service_id, key) where service_id is not null;
create unique index if not exists service_form_fields_category_key on public.service_form_fields(category_id, key) where category_id is not null;

-- RLS
alter table public.service_categories enable row level security;
alter table public.service_requirements enable row level security;
alter table public.service_form_fields enable row level security;

drop policy if exists categories_read on public.service_categories;
create policy categories_read on public.service_categories for select to anon, authenticated
  using (active or public.has_permission('services.manage'));
drop policy if exists categories_manage on public.service_categories;
create policy categories_manage on public.service_categories for all to authenticated
  using (public.has_permission('services.manage')) with check (public.has_permission('services.manage'));

drop policy if exists services_read on public.services;
create policy services_read on public.services for select to anon, authenticated
  using ((active and archived_at is null) or public.has_permission('services.manage'));
drop policy if exists services_manage on public.services;
create policy services_manage on public.services for all to authenticated
  using (public.has_permission('services.manage')) with check (public.has_permission('services.manage'));

drop policy if exists requirements_read on public.service_requirements;
create policy requirements_read on public.service_requirements for select to anon, authenticated using (true);
drop policy if exists requirements_manage on public.service_requirements;
create policy requirements_manage on public.service_requirements for all to authenticated
  using (public.has_permission('services.manage')) with check (public.has_permission('services.manage'));

drop policy if exists form_fields_read on public.service_form_fields;
create policy form_fields_read on public.service_form_fields for select to anon, authenticated using (active or public.has_permission('services.manage'));
drop policy if exists form_fields_manage on public.service_form_fields;
create policy form_fields_manage on public.service_form_fields for all to authenticated
  using (public.has_permission('services.manage')) with check (public.has_permission('services.manage'));

-- Services are archived, never hard-deleted, once tickets reference them (FK in 0005 is ON DELETE RESTRICT).
create or replace function public.archive_service(p_service uuid, p_archive boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('services.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.services set archived_at = case when p_archive then now() end, active = not p_archive where id = p_service;
end $$;
revoke execute on function public.archive_service(uuid, boolean) from public, anon;

do $$
declare t text;
begin
  foreach t in array array['service_categories','services','service_requirements','service_form_fields'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row()', t || '_audit', t);
  end loop;
end $$;

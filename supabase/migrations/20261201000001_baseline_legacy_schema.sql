-- 0001 Baseline: the ORIGINAL EHUDUMA schema, made idempotent.
-- On an existing production database every statement here is a no-op, so no data is touched.
-- On a fresh database it recreates the legacy tables so later migrations run identically everywhere.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null default 'customer'
);
create table if not exists public.requests (
  ref text primary key,
  name text not null, phone text not null, email text, county text,
  category text, service text, subject text, message text, contact text,
  status text not null default 'Received',
  comment text, needs text,
  created_at timestamptz not null default now(), updated_at timestamptz
);
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  category_id text not null, name text not null, description text,
  active boolean not null default true, created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.requests enable row level security;
alter table public.services enable row level security;

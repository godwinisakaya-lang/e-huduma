-- Run this once in the Supabase SQL editor.
create table if not exists profiles (
  id uuid primary key references auth.users on delete cascade,
  role text not null default 'customer' check (role in ('customer','staff','admin'))
);
create table if not exists requests (
  ref text primary key,
  name text not null, phone text not null, email text, county text,
  category text, service text, subject text, message text, contact text,
  status text not null default 'Received',
  comment text, needs text,
  created_at timestamptz not null default now(), updated_at timestamptz
);
create table if not exists services (
  id uuid primary key default gen_random_uuid(),
  category_id text not null, name text not null, description text,
  active boolean not null default true, created_at timestamptz not null default now()
);

create or replace function is_staff() returns boolean language sql security definer stable as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('staff','admin'));
$$;

alter table profiles enable row level security;
alter table requests enable row level security;
alter table services enable row level security;

create policy "own profile" on profiles for select using (id = auth.uid());
-- Anyone (guest) may submit a request, but only as a fresh 'Received' request.
create policy "guest insert" on requests for insert to anon, authenticated with check (status = 'Received' and comment is null);
create policy "staff read" on requests for select using (is_staff());
create policy "staff update" on requests for update using (is_staff());
create policy "public read services" on services for select using (active or is_staff());
create policy "staff manage services" on services for all using (is_staff()) with check (is_staff());

-- Customers track only their own request: reference AND phone must match.
create or replace function track_request(p_ref text, p_phone text)
returns table (ref text, service text, status text, comment text, needs text, created_at timestamptz, updated_at timestamptz)
language sql security definer as $$
  select r.ref, r.service, r.status, r.comment, r.needs, r.created_at, r.updated_at
  from requests r where r.ref = p_ref and r.phone = p_phone;
$$;
grant execute on function track_request(text, text) to anon, authenticated;

-- Make yourself admin after creating your user in Supabase Auth:
-- insert into profiles (id, role) values ('<your-auth-user-uuid>', 'admin');

-- Test helpers: switch identity like PostgREST does, and assertions.
create schema if not exists test;
grant usage on schema test to anon, authenticated, service_role;

create or replace function test.login(p_user uuid, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('role', 'none', false);
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, false);
  perform set_config('request.headers', '{"x-forwarded-for":"10.0.0.' || (abs(hashtext(p_user::text)) % 250) || '"}', false);
  execute 'set role authenticated';
end $$;
create or replace function test.anon(p_ip text default '10.1.1.1') returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  perform set_config('request.headers', json_build_object('x-forwarded-for', p_ip)::text, false);
  execute 'set role anon';
end $$;
create or replace function test.service() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"service_role"}', false);
  execute 'set role service_role';
end $$;
create or replace function test.superuser() returns void language plpgsql as $$
begin execute 'reset role'; perform set_config('request.jwt.claims', '', false); end $$;

create or replace function test.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL: %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;
-- Runs SQL and asserts it fails with an error message matching the pattern.
create or replace function test.throws(p_sql text, p_pattern text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ~* p_pattern then raise notice 'ok - % (%)', p_msg, sqlerrm; return; end if;
    raise exception 'FAIL: % - expected /%/ but got: %', p_msg, p_pattern, sqlerrm;
  end;
  raise exception 'FAIL: % - expected an error /%/ but the statement succeeded', p_msg, p_pattern;
end $$;
grant execute on all functions in schema test to anon, authenticated, service_role;

-- Shared state between test steps
create table test.vars (k text primary key, v text);
grant all on test.vars to anon, authenticated, service_role;
create or replace function test.set(k text, v text) returns void language sql as $$
  insert into test.vars values (k, v) on conflict (k) do update set v = excluded.v $$;
create or replace function test.get(k text) returns text language sql as $$ select v from test.vars where test.vars.k = $1 $$;
grant execute on all functions in schema test to anon, authenticated, service_role;

-- Fixture users
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'admin@ehuduma.test', '{"full_name":"Asha Admin"}'),
  ('22222222-2222-2222-2222-222222222222', 'super@ehuduma.test', '{"full_name":"Sam Supervisor"}'),
  ('33333333-3333-3333-3333-333333333333', 'kra.agent@ehuduma.test', '{"full_name":"Kevin Agent"}'),
  ('44444444-4444-4444-4444-444444444444', 'visa.agent@ehuduma.test', '{"full_name":"Vera Agent"}'),
  ('55555555-5555-5555-5555-555555555555', 'finance@ehuduma.test', '{"full_name":"Fiona Finance"}'),
  ('66666666-6666-6666-6666-666666666666', 'cust1@example.com', '{"full_name":"Grace Customer"}'),
  ('77777777-7777-7777-7777-777777777777', 'cust2@example.com', '{"full_name":"Brian Customer"}'),
  ('88888888-8888-8888-8888-888888888888', 'finance2@ehuduma.test', '{"full_name":"Felix Finance"}');
-- Bootstrap the first administrator (the only manual SQL step in production; see docs/DEPLOYMENT.md).
update public.profiles set role = 'admin' where id = '11111111-1111-1111-1111-111111111111';

-- 0007 Centralised notifications (SMS, email, WhatsApp, in-app), secure OTP tracking and phone verification.

-- ---------------------------------------------------------------------------
-- Notifications queue, delivery logs and preferences
-- ---------------------------------------------------------------------------
create table if not exists public.notification_preferences (
  profile_id uuid primary key references public.profiles on delete cascade,
  sms boolean not null default true,
  email boolean not null default true,
  whatsapp boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid references public.tickets on delete cascade,
  profile_id uuid references public.profiles on delete cascade,
  channel text not null check (channel in ('sms','email','whatsapp','in_app')),
  recipient text not null check (char_length(recipient) <= 200),
  template text not null check (template ~ '^[a-z_]{2,40}$'),
  payload jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued','sending','sent','failed','skipped')),
  attempts int not null default 0,
  max_attempts int not null default 5,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  provider_message_id text,
  sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_queue_idx on public.notifications(next_attempt_at) where status = 'queued';
create index if not exists notifications_profile_idx on public.notifications(profile_id, created_at desc) where channel = 'in_app';
create index if not exists notifications_ticket_idx on public.notifications(ticket_id);

create table if not exists public.notification_logs (
  id bigint generated always as identity primary key,
  notification_id uuid not null references public.notifications on delete cascade,
  attempt int not null,
  status text not null check (status in ('sent','failed','skipped')),
  provider text,
  response jsonb,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists notification_logs_idx on public.notification_logs(notification_id);

alter table public.notification_preferences enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_logs enable row level security;

drop policy if exists prefs_own on public.notification_preferences;
create policy prefs_own on public.notification_preferences for select to authenticated using (profile_id = auth.uid());
drop policy if exists prefs_own_update on public.notification_preferences;
create policy prefs_own_update on public.notification_preferences for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());
revoke insert, delete on public.notification_preferences from anon, authenticated;

-- Customers see only their own in-app notifications; staff with settings permission see delivery status (never payloads with codes).
drop policy if exists notifications_own on public.notifications;
create policy notifications_own on public.notifications for select to authenticated
  using ((channel = 'in_app' and profile_id = auth.uid()) or public.has_permission('settings.manage'));
drop policy if exists notification_logs_read on public.notification_logs;
create policy notification_logs_read on public.notification_logs for select to authenticated using (public.has_permission('settings.manage'));
revoke insert, update, delete, truncate on public.notifications, public.notification_logs from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;
drop policy if exists notifications_mark_read on public.notifications;
create policy notifications_mark_read on public.notifications for update to authenticated
  using (channel = 'in_app' and profile_id = auth.uid()) with check (channel = 'in_app' and profile_id = auth.uid());

-- Decide channels for a ticket's customer and queue one notification per channel.
create or replace function private.notify_ticket(p_ticket uuid, p_template text, p_payload jsonb default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tickets; pref public.notification_preferences; v_payload jsonb; v_wa boolean;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.id is null then return; end if;
  v_payload := jsonb_build_object('ref', t.ref, 'service', t.service_name, 'status', t.status, 'name', split_part(t.customer_name, ' ', 1),
                                  'lang', t.language)
               || coalesce(p_payload, '{}');
  v_wa := coalesce((public.setting('notifications.whatsapp_enabled'))::boolean, false);
  if t.profile_id is not null then
    select * into pref from public.notification_preferences where profile_id = t.profile_id;
    insert into public.notifications (ticket_id, profile_id, channel, recipient, template, payload, status)
    values (t.id, t.profile_id, 'in_app', t.profile_id::text, p_template, v_payload, 'sent');
  end if;
  if coalesce(pref.sms, true) then
    insert into public.notifications (ticket_id, profile_id, channel, recipient, template, payload)
    values (t.id, t.profile_id, 'sms', t.customer_phone, p_template, v_payload);
  end if;
  if t.customer_email is not null and coalesce(pref.email, true) then
    insert into public.notifications (ticket_id, profile_id, channel, recipient, template, payload)
    values (t.id, t.profile_id, 'email', t.customer_email, p_template, v_payload);
  end if;
  if v_wa and (coalesce(pref.whatsapp, false) or (t.profile_id is null and t.preferred_contact = 'WhatsApp')) then
    insert into public.notifications (ticket_id, profile_id, channel, recipient, template, payload)
    values (t.id, t.profile_id, 'whatsapp', t.customer_phone, p_template, v_payload);
  end if;
end $$;

-- Every customer-relevant ticket event becomes a notification, from one central trigger.
create or replace function private.on_ticket_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.event_type = 'created' then
    perform private.notify_ticket(new.ticket_id, 'ticket_created', jsonb_build_object('status', new.to_status));
  elsif new.event_type = 'status_change' then
    perform private.notify_ticket(new.ticket_id,
      case new.to_status
        when 'Payment Confirmed' then 'payment_confirmed'
        when 'Awaiting Customer Information' then 'documents_required'
        when 'Completed' then 'ticket_completed'
        when 'Refunded' then 'refund_processed'
        when 'Awaiting Payment' then 'payment_requested'
        else 'status_changed' end,
      jsonb_build_object('status', new.to_status, 'comment', new.public_comment));
  elsif new.event_type = 'assignment' and new.public_comment is not null then
    perform private.notify_ticket(new.ticket_id, 'agent_assigned', jsonb_build_object('comment', new.public_comment));
  elsif new.event_type = 'message' and new.actor_type = 'staff' then
    perform private.notify_ticket(new.ticket_id, 'agent_message', '{}');
  end if;
  return new;
end $$;
drop trigger if exists ticket_history_notify on public.ticket_status_history;
create trigger ticket_history_notify after insert on public.ticket_status_history
  for each row execute function private.on_ticket_event();

-- SERVICE ROLE ONLY: the dispatcher claims a batch (skip-locked so several workers can run safely).
create or replace function public.svc_claim_notifications(p_limit int default 25) returns setof public.notifications
language sql security definer set search_path = '' as $$
  update public.notifications n set status = 'sending', attempts = n.attempts + 1
  where n.id in (select id from public.notifications where status = 'queued' and next_attempt_at <= now()
                 order by next_attempt_at limit least(greatest(p_limit, 1), 100) for update skip locked)
  returning n.*
$$;

create or replace function public.svc_complete_notification(p_id uuid, p_ok boolean, p_provider text, p_response jsonb,
                                                            p_error text, p_provider_id text, p_skipped boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare n public.notifications;
begin
  select * into n from public.notifications where id = p_id for update;
  insert into public.notification_logs (notification_id, attempt, status, provider, response, error)
  values (p_id, n.attempts, case when p_skipped then 'skipped' when p_ok then 'sent' else 'failed' end, p_provider, p_response, left(p_error, 1000));
  if p_ok or p_skipped then
    update public.notifications set status = case when p_skipped then 'skipped' else 'sent' end, sent_at = now(),
           provider_message_id = p_provider_id, last_error = left(p_error, 1000),
           payload = payload - 'code'   -- one-time codes are scrubbed once handled
    where id = p_id;
  elsif n.attempts >= n.max_attempts then
    update public.notifications set status = 'failed', last_error = left(p_error, 1000), payload = payload - 'code' where id = p_id;
  else
    update public.notifications set status = 'queued', last_error = left(p_error, 1000),
           next_attempt_at = now() + make_interval(secs => least(3600, 30 * power(2, n.attempts)::int)) where id = p_id;
  end if;
end $$;

-- Admin: retry a failed notification.
create or replace function public.retry_notification(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_permission('settings.manage') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.notifications set status = 'queued', next_attempt_at = now(), max_attempts = attempts + 3
  where id = p_id and status = 'failed' and template not in ('tracking_code','phone_verification');
end $$;

-- ---------------------------------------------------------------------------
-- Secure tracking: reference + phone shows a status summary; full details need an OTP.
-- ---------------------------------------------------------------------------
create table if not exists private.tracking_otps (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets on delete cascade,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tracking_otps_ticket_idx on private.tracking_otps(ticket_id, created_at desc);
create table if not exists private.tracking_sessions (
  token_hash text primary key,
  ticket_id uuid not null references public.tickets on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create table if not exists private.phone_otps (
  profile_id uuid primary key references public.profiles on delete cascade,
  phone text not null,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null
);

create or replace function private.hash_secret(p text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(convert_to('ehuduma:' || p, 'UTF8'), 'sha256'), 'hex')
$$;
create or replace function private.random_code() returns text
language sql volatile set search_path = '' as $$
  select lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0')
$$;
create or replace function private.tracking_ticket(p_token text) returns uuid
language sql stable security definer set search_path = '' as $$
  select s.ticket_id from private.tracking_sessions s
  where s.token_hash = private.hash_secret(coalesce(p_token, '')) and s.expires_at > now()
$$;

-- Status summary (the original Track Application feature). No comments, documents or personal data.
create or replace function public.track_request(p_ref text, p_phone text)
returns table (ref text, service text, status text, next_action text, tone text, created_at timestamptz, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rate_limit('track:ip:' || private.client_ip(), 30, interval '15 minutes');
  perform private.check_rate_limit('track:ref:' || upper(btrim(coalesce(p_ref, ''))), 10, interval '15 minutes');
  return query
    select t.ref, t.service_name, t.status, s.customer_next_action, s.tone, t.created_at, t.updated_at
    from public.tickets t join public.ticket_statuses s on s.code = t.status
    where t.ref = upper(btrim(p_ref)) and t.customer_phone = private.normalise_phone(p_phone);
end $$;

-- Always answers the same way, so it cannot be used to discover which references exist.
create or replace function public.request_tracking_code(p_ref text, p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ticket uuid; v_code text;
begin
  perform private.check_rate_limit('otp:ip:' || private.client_ip(), 10, interval '15 minutes');
  perform private.check_rate_limit('otp:ref:' || upper(btrim(coalesce(p_ref, ''))), 3, interval '15 minutes');
  select t.id into v_ticket from public.tickets t
  where t.ref = upper(btrim(p_ref)) and t.customer_phone = private.normalise_phone(p_phone);
  if v_ticket is not null then
    v_code := private.random_code();
    update private.tracking_otps set consumed_at = now() where ticket_id = v_ticket and consumed_at is null;
    insert into private.tracking_otps (ticket_id, code_hash, expires_at) values (v_ticket, private.hash_secret(v_code), now() + interval '10 minutes');
    -- Codes are sent by SMS only (to the phone that submitted the request), never shown on screen.
    insert into public.notifications (ticket_id, channel, recipient, template, payload)
    select t.id, 'sms', t.customer_phone, 'tracking_code', jsonb_build_object('ref', t.ref, 'code', v_code, 'lang', t.language)
    from public.tickets t where t.id = v_ticket;
  end if;
  return jsonb_build_object('sent', true, 'expires_in_minutes', 10);
end $$;

create or replace function public.verify_tracking_code(p_ref text, p_phone text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_otp private.tracking_otps; v_token text;
begin
  perform private.check_rate_limit('verify:ip:' || private.client_ip(), 20, interval '15 minutes');
  select o.* into v_otp from private.tracking_otps o join public.tickets t on t.id = o.ticket_id
  where t.ref = upper(btrim(p_ref)) and t.customer_phone = private.normalise_phone(p_phone)
    and o.consumed_at is null and o.expires_at > now()
  order by o.created_at desc limit 1 for update of o;
  if v_otp.id is null then raise exception 'INVALID_CODE' using errcode = '22023'; end if;
  if v_otp.attempts >= 5 then
    update private.tracking_otps set consumed_at = now() where id = v_otp.id;
    raise exception 'INVALID_CODE' using errcode = '22023';
  end if;
  if v_otp.code_hash <> private.hash_secret(regexp_replace(coalesce(p_code, ''), '\D', '', 'g')) then
    update private.tracking_otps set attempts = attempts + 1 where id = v_otp.id;
    return jsonb_build_object('ok', false, 'attempts_left', 4 - v_otp.attempts);
  end if;
  update private.tracking_otps set consumed_at = now() where id = v_otp.id;
  delete from private.tracking_sessions where expires_at < now();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.tracking_sessions (token_hash, ticket_id, expires_at) values (private.hash_secret(v_token), v_otp.ticket_id, now() + interval '30 minutes');
  return jsonb_build_object('ok', true, 'token', v_token, 'expires_in_minutes', 30);
end $$;

create or replace function public.get_tracked_ticket(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_ticket uuid := private.tracking_ticket(p_token);
begin
  if v_ticket is null then raise exception 'SESSION_EXPIRED' using errcode = '42501'; end if;
  return private.ticket_customer_view(v_ticket);
end $$;

create or replace function public.tracked_add_message(p_token text, p_body text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_ticket uuid := private.tracking_ticket(p_token);
begin
  if v_ticket is null then raise exception 'SESSION_EXPIRED' using errcode = '42501'; end if;
  return private.post_message(v_ticket, p_body, 'customer', 'Customer');
end $$;

-- ---------------------------------------------------------------------------
-- Phone verification for registered customers, and claiming guest requests.
-- ---------------------------------------------------------------------------
create or replace function public.start_phone_verification(p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_phone text := private.normalise_phone(p_phone); v_code text;
begin
  if auth.uid() is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_phone !~ '^[0-9]{9,15}$' or (v_phone like '254%' and v_phone !~ '^254[17][0-9]{8}$') then raise exception 'INVALID_PHONE' using errcode = '22023'; end if;
  perform private.check_rate_limit('phoneverify:' || auth.uid(), 3, interval '15 minutes');
  v_code := private.random_code();
  insert into private.phone_otps (profile_id, phone, code_hash, expires_at) values (auth.uid(), v_phone, private.hash_secret(v_code), now() + interval '10 minutes')
  on conflict (profile_id) do update set phone = excluded.phone, code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at;
  insert into public.notifications (profile_id, channel, recipient, template, payload)
  values (auth.uid(), 'sms', v_phone, 'phone_verification', jsonb_build_object('code', v_code));
  return jsonb_build_object('sent', true);
end $$;

create or replace function public.confirm_phone_verification(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v private.phone_otps;
begin
  select * into v from private.phone_otps where profile_id = auth.uid() for update;
  if v.profile_id is null or v.expires_at < now() or v.attempts >= 5 then raise exception 'INVALID_CODE' using errcode = '22023'; end if;
  if v.code_hash <> private.hash_secret(regexp_replace(coalesce(p_code, ''), '\D', '', 'g')) then
    update private.phone_otps set attempts = attempts + 1 where profile_id = auth.uid();
    return false;
  end if;
  delete from private.phone_otps where profile_id = auth.uid();
  update public.profiles set phone = v.phone, phone_verified_at = now() where id = auth.uid();
  update public.customers set phone = v.phone where profile_id = auth.uid();
  return true;
end $$;

-- Links earlier guest requests made with the customer's VERIFIED phone number to their account.
create or replace function public.claim_guest_tickets() returns int
language plpgsql security definer set search_path = '' as $$
declare v_phone text; v_guest uuid; v_mine uuid; v_n int := 0;
begin
  select phone into v_phone from public.profiles where id = auth.uid() and phone_verified_at is not null and role = 'customer';
  if v_phone is null then raise exception 'PHONE_NOT_VERIFIED' using errcode = '42501'; end if;
  select id into v_guest from public.customers where phone = v_phone and profile_id is null;
  if v_guest is null then return 0; end if;
  select id into v_mine from public.customers where profile_id = auth.uid();
  if v_mine is null then
    update public.customers set profile_id = auth.uid() where id = v_guest;
    v_mine := v_guest;
  end if;
  update public.tickets set profile_id = auth.uid(), customer_id = v_mine where customer_id = v_guest or (customer_phone = v_phone and profile_id is null);
  get diagnostics v_n = row_count;
  update public.documents set customer_id = v_mine where customer_id = v_guest;
  update public.payments set customer_id = v_mine where customer_id = v_guest;
  return v_n;
end $$;

create or replace function public.update_notification_preferences(p_sms boolean, p_email boolean, p_whatsapp boolean) returns void
language sql security definer set search_path = '' as $$
  insert into public.notification_preferences (profile_id, sms, email, whatsapp) values (auth.uid(), p_sms, p_email, p_whatsapp)
  on conflict (profile_id) do update set sms = excluded.sms, email = excluded.email, whatsapp = excluded.whatsapp, updated_at = now()
$$;

-- New sign-ups get a profile and default notification preferences.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();
-- Backfill for users that existed before this migration.
insert into public.profiles (id, role, email) select u.id, 'customer', u.email from auth.users u on conflict (id) do nothing;
insert into public.notification_preferences (profile_id) select id from public.profiles on conflict do nothing;
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;

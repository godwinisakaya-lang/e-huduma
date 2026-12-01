-- 0006 Secure documents (private storage) and M-Pesa payments, receipts and refunds.

-- ---------------------------------------------------------------------------
-- Documents. Files live in the PRIVATE storage bucket "ticket-documents".
-- Browsers never get bucket access: uploads and short-lived signed downloads go
-- through the ticket-documents Edge Function, which calls the functions below.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ticket-documents', 'ticket-documents', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid references public.tickets on delete cascade,
  customer_id uuid references public.customers on delete cascade,
  kind text not null check (kind in ('customer_upload','deliverable','receipt','vault')),
  uploader_type text not null check (uploader_type in ('customer','staff','system')),
  uploaded_by uuid,
  storage_path text not null check (storage_path ~ '^[a-z0-9/_.-]+$' and char_length(storage_path) between 10 and 300),
  original_name text not null check (char_length(original_name) between 1 and 200),
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png')),
  size_bytes int not null check (size_bytes between 1 and 26214400),
  sha256 text check (sha256 ~ '^[a-f0-9]{64}$'),
  status text not null default 'clean' check (status in ('pending_scan','clean','infected','deleted')),
  customer_visible boolean not null default true,
  label text check (char_length(label) <= 120),
  source_document_id uuid references public.documents on delete set null,
  retention_until timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists documents_ticket_idx on public.documents(ticket_id) where deleted_at is null;
create index if not exists documents_customer_idx on public.documents(customer_id) where deleted_at is null;

-- Registered customers' reusable document vault. Reuse requires explicit consent each time.
create table if not exists public.customer_documents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles on delete cascade,
  document_id uuid not null references public.documents on delete cascade,
  label text not null check (char_length(label) between 2 and 120),
  created_at timestamptz not null default now(),
  unique (profile_id, document_id)
);

create table if not exists public.document_access_logs (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents on delete cascade,
  actor_id uuid,
  actor_type text not null check (actor_type in ('customer','staff','system','guest')),
  action text not null check (action in ('upload','download','delete','attach','scan')),
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists document_access_doc_idx on public.document_access_logs(document_id, created_at);
drop trigger if exists document_access_append_only on public.document_access_logs;
create trigger document_access_append_only before update or delete on public.document_access_logs
  for each row when (pg_trigger_depth() = 0) execute function private.forbid_change();

alter table public.documents enable row level security;
alter table public.customer_documents enable row level security;
alter table public.document_access_logs enable row level security;

drop policy if exists documents_read on public.documents;
create policy documents_read on public.documents for select to authenticated using (
  deleted_at is null and (
    (ticket_id is not null and public.staff_can_view_ticket(ticket_id))
    or (customer_visible and ticket_id is not null and public.customer_owns_ticket(ticket_id))
    or exists (select 1 from public.customers c where c.id = documents.customer_id and c.profile_id = auth.uid())));
drop policy if exists vault_read on public.customer_documents;
create policy vault_read on public.customer_documents for select to authenticated using (profile_id = auth.uid());
drop policy if exists vault_delete on public.customer_documents;
create policy vault_delete on public.customer_documents for delete to authenticated using (profile_id = auth.uid());
drop policy if exists doc_logs_read on public.document_access_logs;
create policy doc_logs_read on public.document_access_logs for select to authenticated using (public.has_permission('audit.view'));
revoke insert, update, delete, truncate on public.documents, public.document_access_logs from anon, authenticated;
revoke insert, update on public.customer_documents from anon, authenticated;

-- Called by the Edge Function WITH THE CALLER'S credentials (JWT or tracking token).
-- Returns who the caller is for this ticket, or raises FORBIDDEN. Never returns storage paths for uploads.
create or replace function public.authorize_ticket_upload(p_ref text, p_tracking_token text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ticket public.tickets; v_open boolean; v_actor text;
begin
  perform private.check_rate_limit('upload:' || coalesce(auth.uid()::text, private.client_ip()), 40, interval '1 hour');
  select t.* into v_ticket from public.tickets t where t.ref = upper(btrim(p_ref));
  if v_ticket.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if public.staff_can_act_on_ticket(v_ticket.id) then v_actor := 'staff';
  elsif public.customer_owns_ticket(v_ticket.id) then v_actor := 'customer';
  elsif p_tracking_token is not null and private.tracking_ticket(p_tracking_token) = v_ticket.id then v_actor := 'guest';
  else raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select is_open into v_open from public.ticket_statuses where code = v_ticket.status;
  if not v_open and v_actor <> 'staff' then raise exception 'TICKET_CLOSED' using errcode = '22023'; end if;
  return jsonb_build_object('ticket_id', v_ticket.id, 'customer_id', v_ticket.customer_id, 'actor', v_actor,
                            'actor_id', auth.uid(), 'ref', v_ticket.ref);
end $$;

create or replace function public.authorize_document_download(p_document uuid, p_tracking_token text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_doc public.documents; v_actor text;
begin
  perform private.check_rate_limit('download:' || coalesce(auth.uid()::text, private.client_ip()), 120, interval '1 hour');
  select * into v_doc from public.documents where id = p_document and deleted_at is null;
  if v_doc.id is null or v_doc.status <> 'clean' then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_doc.ticket_id is not null and public.staff_can_view_ticket(v_doc.ticket_id) then v_actor := 'staff';
  elsif v_doc.customer_visible and v_doc.ticket_id is not null and public.customer_owns_ticket(v_doc.ticket_id) then v_actor := 'customer';
  elsif exists (select 1 from public.customers c where c.id = v_doc.customer_id and c.profile_id = auth.uid()) then v_actor := 'customer';
  elsif v_doc.customer_visible and p_tracking_token is not null and private.tracking_ticket(p_tracking_token) = v_doc.ticket_id then v_actor := 'guest';
  else raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  insert into public.document_access_logs (document_id, actor_id, actor_type, action, ip)
  values (v_doc.id, auth.uid(), v_actor, 'download', private.client_ip());
  return jsonb_build_object('storage_path', v_doc.storage_path, 'name', v_doc.original_name, 'mime_type', v_doc.mime_type);
end $$;

-- SERVICE ROLE ONLY: records a file after the Edge Function validated and stored it.
create or replace function public.svc_register_document(p_ticket uuid, p_customer uuid, p_kind text, p_actor_type text, p_actor uuid,
  p_path text, p_name text, p_mime text, p_size int, p_sha256 text, p_customer_visible boolean, p_label text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_status text; v_label text;
begin
  insert into public.documents (ticket_id, customer_id, kind, uploader_type, uploaded_by, storage_path, original_name, mime_type,
                                size_bytes, sha256, customer_visible, label)
  values (p_ticket, p_customer, p_kind, case when p_actor_type = 'guest' then 'customer' else p_actor_type end, p_actor,
          p_path, p_name, p_mime, p_size, p_sha256, p_customer_visible, p_label)
  returning id into v_id;
  insert into public.document_access_logs (document_id, actor_id, actor_type, action, ip) values (v_id, p_actor, p_actor_type, 'upload', private.client_ip());
  if p_ticket is not null then
    select status into v_status from public.tickets where id = p_ticket;
    v_label := case when p_actor_type = 'staff' then coalesce((select display_name from public.agents where profile_id = p_actor), 'EHUDUMA team') else 'Customer' end;
    insert into public.ticket_status_history (ticket_id, event_type, actor_id, actor_type, actor_label, public_comment, document_id)
    values (p_ticket, 'document', p_actor, case when p_actor_type = 'staff' then 'staff' else 'customer' end, v_label,
            case when p_customer_visible then
              case when p_kind = 'deliverable' then 'Completed document available: ' else 'Document uploaded: ' end || p_name end,
            v_id);
    update public.tickets set updated_at = now() where id = p_ticket;
  end if;
  return v_id;
end $$;

create or replace function public.svc_mark_document_scan(p_document uuid, p_clean boolean) returns void
language sql security definer set search_path = '' as $$
  update public.documents set status = case when p_clean then 'clean' else 'infected' end where id = p_document;
  insert into public.document_access_logs (document_id, actor_type, action) values (p_document, 'system', 'scan');
$$;

-- Vault: save a ticket document for reuse (owner only), and attach a vault document to a ticket with consent.
create or replace function public.save_to_vault(p_document uuid, p_label text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.documents d join public.customers c on c.id = d.customer_id
                 where d.id = p_document and d.kind = 'customer_upload' and c.profile_id = auth.uid() and d.deleted_at is null) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  insert into public.customer_documents (profile_id, document_id, label) values (auth.uid(), p_document, left(btrim(p_label), 120))
  on conflict (profile_id, document_id) do update set label = excluded.label returning id into v_id;
  return v_id;
end $$;

create or replace function public.attach_vault_document(p_vault uuid, p_ticket uuid, p_consent boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_src public.documents; v_id uuid;
begin
  if p_consent is not true then raise exception 'CONSENT_REQUIRED' using errcode = '22023'; end if;
  if not public.customer_owns_ticket(p_ticket) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select d.* into v_src from public.customer_documents v join public.documents d on d.id = v.document_id
  where v.id = p_vault and v.profile_id = auth.uid() and d.deleted_at is null;
  if v_src.id is null then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  insert into public.documents (ticket_id, customer_id, kind, uploader_type, uploaded_by, storage_path, original_name, mime_type,
                                size_bytes, sha256, status, customer_visible, source_document_id)
  select p_ticket, t.customer_id, 'customer_upload', 'customer', auth.uid(), v_src.storage_path, v_src.original_name,
         v_src.mime_type, v_src.size_bytes, v_src.sha256, v_src.status, true, v_src.id
  from public.tickets t where t.id = p_ticket returning id into v_id;
  insert into public.document_access_logs (document_id, actor_id, actor_type, action) values (v_id, auth.uid(), 'customer', 'attach');
  insert into public.ticket_status_history (ticket_id, event_type, actor_id, actor_type, actor_label, public_comment, document_id)
  values (p_ticket, 'document', auth.uid(), 'customer', 'Customer', 'Document attached from vault: ' || v_src.original_name, v_id);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Payments. Only EHUDUMA's own assistance fee is collected here.
-- Official government fees are NEVER collected through this mechanism.
-- ---------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets on delete restrict,
  customer_id uuid not null references public.customers on delete restrict,
  charge_type text not null default 'ehuduma_assistance' check (charge_type = 'ehuduma_assistance'),
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'KES' check (currency = 'KES'),
  method text not null default 'mpesa' check (method in ('mpesa')),
  status text not null default 'pending' check (status in ('pending','paid','failed','cancelled','partially_refunded','refunded')),
  payer_phone text check (payer_phone ~ '^254[17][0-9]{8}$'),
  mpesa_receipt text unique,
  receipt_number text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payments_ticket_idx on public.payments(ticket_id);
create index if not exists payments_status_idx on public.payments(status, created_at desc);
-- A ticket can never have two successful payments for its fee.
create unique index if not exists payments_one_paid_per_ticket on public.payments(ticket_id) where status in ('paid','partially_refunded');
drop trigger if exists payments_touch on public.payments;
create trigger payments_touch before update on public.payments for each row execute function private.touch_updated_at();

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments on delete restrict,
  provider text not null default 'mpesa_daraja',
  merchant_request_id text,
  checkout_request_id text unique,
  phone text,
  amount numeric(12,2),
  status text not null default 'initiated' check (status in ('initiated','success','failed','cancelled','timeout','amount_mismatch')),
  result_code int,
  result_desc text,
  mpesa_receipt text,
  transaction_date timestamptz,
  verified_via_query boolean not null default false,
  raw_request jsonb,
  raw_callback jsonb,
  callback_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_tx_payment_idx on public.payment_transactions(payment_id);
drop trigger if exists payment_tx_touch on public.payment_transactions;
create trigger payment_tx_touch before update on public.payment_transactions for each row execute function private.touch_updated_at();

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments on delete restrict,
  ticket_id uuid not null references public.tickets on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  reason text not null check (char_length(reason) between 5 and 1000),
  status text not null default 'requested' check (status in ('requested','approved','processed','rejected')),
  requested_by uuid not null,
  approved_by uuid,
  processed_by uuid,
  external_reference text check (char_length(external_reference) <= 60),
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists private.receipt_counters (year int primary key, last_value bigint not null default 0);

alter table public.payments enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.refunds enable row level security;

drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated
  using (public.has_permission('payments.view') or public.customer_owns_ticket(ticket_id) or public.staff_can_view_ticket(ticket_id));
drop policy if exists payment_tx_read on public.payment_transactions;
create policy payment_tx_read on public.payment_transactions for select to authenticated using (public.has_permission('payments.view'));
drop policy if exists refunds_read on public.refunds;
create policy refunds_read on public.refunds for select to authenticated
  using (public.has_permission('payments.view') or public.has_permission('payments.refund_request') or public.customer_owns_ticket(ticket_id));
revoke insert, update, delete, truncate on public.payments, public.payment_transactions, public.refunds from anon, authenticated;

-- SERVICE ROLE ONLY. Prepares (or reuses) the pending payment for a ticket. The amount always comes
-- from the database, never from the browser.
create or replace function public.svc_prepare_payment(p_ticket_ref text, p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_t public.tickets; v_p public.payments; v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
begin
  if v_phone ~ '^0[17][0-9]{8}$' then v_phone := '254' || substr(v_phone, 2); end if;
  if v_phone !~ '^254[17][0-9]{8}$' then raise exception 'INVALID_MPESA_PHONE' using errcode = '22023'; end if;
  select * into v_t from public.tickets where ref = upper(btrim(p_ticket_ref)) for update;
  if v_t.id is null then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_t.status <> 'Awaiting Payment' or v_t.payment_status not in ('unpaid','pending') or coalesce(v_t.assistance_fee, 0) <= 0 then
    raise exception 'PAYMENT_NOT_DUE' using errcode = '22023';
  end if;
  perform private.check_rate_limit('stk:' || v_t.id, 5, interval '15 minutes');
  select * into v_p from public.payments where ticket_id = v_t.id and status = 'pending' order by created_at desc limit 1;
  if v_p.id is null or v_p.amount <> v_t.assistance_fee then
    update public.payments set status = 'cancelled' where ticket_id = v_t.id and status = 'pending';
    insert into public.payments (ticket_id, customer_id, amount, payer_phone)
    values (v_t.id, v_t.customer_id, v_t.assistance_fee, v_phone) returning * into v_p;
  else
    update public.payments set payer_phone = v_phone where id = v_p.id;
  end if;
  update public.tickets set payment_status = 'pending' where id = v_t.id;
  return jsonb_build_object('payment_id', v_p.id, 'amount', v_p.amount, 'ticket_ref', v_t.ref, 'phone', v_phone);
end $$;

create or replace function public.svc_record_stk_request(p_payment uuid, p_merchant text, p_checkout text, p_phone text,
                                                         p_amount numeric, p_raw jsonb, p_ok boolean, p_desc text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.payment_transactions (payment_id, merchant_request_id, checkout_request_id, phone, amount, status, result_desc, raw_request)
  values (p_payment, p_merchant, p_checkout, p_phone, p_amount, case when p_ok then 'initiated' else 'failed' end, left(p_desc, 300), p_raw);
  if not p_ok then
    update public.tickets t set payment_status = 'unpaid' from public.payments p where p.id = p_payment and t.id = p.ticket_id and t.payment_status = 'pending';
  end if;
end $$;

-- SERVICE ROLE ONLY. Idempotent: duplicate callbacks are counted and ignored.
-- p_verified must be true (confirmed by the Daraja STK Push Query API) before money is accepted.
create or replace function public.svc_record_mpesa_result(p_checkout text, p_result_code int, p_result_desc text, p_receipt text,
  p_amount numeric, p_phone text, p_tx_date timestamptz, p_raw jsonb, p_verified boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare v_tx public.payment_transactions; v_p public.payments; v_t public.tickets; v_year int; v_n bigint; v_receipt text;
        v_rate numeric; v_status text;
begin
  select * into v_tx from public.payment_transactions where checkout_request_id = p_checkout for update;
  if v_tx.id is null then return 'unknown_checkout'; end if;
  update public.payment_transactions set callback_count = callback_count + 1, raw_callback = coalesce(raw_callback, p_raw) where id = v_tx.id;
  if v_tx.status <> 'initiated' then return 'duplicate'; end if;

  select * into v_p from public.payments where id = v_tx.payment_id for update;
  select * into v_t from public.tickets where id = v_p.ticket_id for update;

  if p_result_code <> 0 then
    v_status := case when p_result_code = 1032 then 'cancelled' when p_result_code = 1037 then 'timeout' else 'failed' end;
    update public.payment_transactions set status = v_status, result_code = p_result_code, result_desc = left(p_result_desc, 300) where id = v_tx.id;
    if v_p.status = 'pending' then
      update public.payments set status = 'failed' where id = v_p.id;
      update public.tickets set payment_status = 'unpaid' where id = v_t.id and payment_status = 'pending';
    end if;
    insert into public.ticket_status_history (ticket_id, event_type, actor_type, actor_label, public_comment, metadata)
    values (v_t.id, 'payment', 'system', 'EHUDUMA system', 'M-Pesa payment was not completed. You can try again.',
            jsonb_build_object('result_code', p_result_code));
    return v_status;
  end if;

  if not coalesce(p_verified, false) then
    raise exception 'UNVERIFIED_PAYMENT' using errcode = '22023';
  end if;
  if p_amount is null or p_amount < v_p.amount then
    update public.payment_transactions set status = 'amount_mismatch', result_code = p_result_code, mpesa_receipt = p_receipt,
           amount = p_amount, result_desc = 'Amount below the fee due' where id = v_tx.id;
    return 'amount_mismatch';
  end if;
  if exists (select 1 from public.payments where mpesa_receipt = p_receipt) then
    update public.payment_transactions set status = 'success', result_code = 0, mpesa_receipt = p_receipt where id = v_tx.id;
    return 'duplicate_receipt';
  end if;

  v_year := extract(year from (now() at time zone 'Africa/Nairobi'))::int;
  insert into private.receipt_counters as c (year, last_value) values (v_year, 1)
  on conflict (year) do update set last_value = c.last_value + 1 returning last_value into v_n;
  v_receipt := 'EHD-RCPT-' || v_year || '-' || lpad(v_n::text, 6, '0');

  update public.payment_transactions set status = 'success', result_code = 0, result_desc = left(p_result_desc, 300),
         mpesa_receipt = p_receipt, amount = p_amount, transaction_date = p_tx_date, verified_via_query = true where id = v_tx.id;
  update public.payments set status = 'paid', mpesa_receipt = p_receipt, receipt_number = v_receipt, paid_at = now(),
         payer_phone = coalesce(nullif(p_phone, ''), payer_phone) where id = v_p.id;
  update public.tickets set payment_status = 'paid' where id = v_t.id;
  insert into public.ticket_status_history (ticket_id, event_type, actor_type, actor_label, public_comment, metadata)
  values (v_t.id, 'payment', 'system', 'EHUDUMA system',
          'Payment of KSh ' || to_char(p_amount, 'FM999,999,990.00') || ' received. Receipt ' || v_receipt || coalesce(' (M-Pesa ' || p_receipt || ')', '') || '.',
          jsonb_build_object('payment_id', v_p.id, 'receipt', v_receipt));
  if v_t.status = 'Awaiting Payment' then
    perform private.apply_status(v_t.id, 'Payment Confirmed', 'system', null, null, null, true);
  end if;

  -- Agent referral commission (foundation; rate set in system settings).
  v_rate := coalesce((public.setting('referrals.commission_percent') #>> '{}')::numeric, 0);
  if v_rate > 0 then
    insert into public.agent_commissions (agent_id, ticket_id, payment_id, rate_percent, amount)
    select r.agent_id, v_t.id, v_p.id, v_rate, round(p_amount * v_rate / 100, 2)
    from public.referrals r where r.ticket_id = v_t.id
    on conflict do nothing;
  end if;
  return 'paid';
end $$;

-- Refunds: requested by finance/supervisor, processed by finance/admin with the external (M-Pesa reversal / B2C) reference.
create or replace function public.request_refund(p_payment uuid, p_amount numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_p public.payments; v_id uuid; v_refunded numeric;
begin
  if not public.has_permission('payments.refund_request') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into v_p from public.payments where id = p_payment;
  if v_p.status not in ('paid','partially_refunded') then raise exception 'NOT_REFUNDABLE' using errcode = '22023'; end if;
  select coalesce(sum(amount), 0) into v_refunded from public.refunds where payment_id = p_payment and status in ('requested','approved','processed');
  if p_amount <= 0 or p_amount + v_refunded > v_p.amount then raise exception 'INVALID_AMOUNT' using errcode = '22023'; end if;
  insert into public.refunds (payment_id, ticket_id, amount, reason, requested_by)
  values (p_payment, v_p.ticket_id, p_amount, btrim(p_reason), auth.uid()) returning id into v_id;
  insert into public.ticket_status_history (ticket_id, event_type, actor_id, actor_type, actor_label, internal_note, metadata)
  values (v_p.ticket_id, 'refund', auth.uid(), 'staff', private.actor_label(), 'Refund requested: ' || btrim(p_reason), jsonb_build_object('refund_id', v_id, 'amount', p_amount));
  return v_id;
end $$;

create or replace function public.process_refund(p_refund uuid, p_approve boolean, p_external_reference text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_r public.refunds; v_p public.payments; v_total numeric; v_t_status text;
begin
  if not public.has_permission('payments.refund_process') then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select * into v_r from public.refunds where id = p_refund for update;
  if v_r.status <> 'requested' then raise exception 'ALREADY_DECIDED' using errcode = '22023'; end if;
  if v_r.requested_by = auth.uid() then raise exception 'FOUR_EYES' using errcode = '42501', hint = 'A different person must process this refund.'; end if;
  if not p_approve then
    update public.refunds set status = 'rejected', approved_by = auth.uid(), processed_at = now() where id = p_refund;
    return;
  end if;
  if char_length(btrim(coalesce(p_external_reference, ''))) < 4 then raise exception 'REFERENCE_REQUIRED' using errcode = '22023'; end if;
  update public.refunds set status = 'processed', approved_by = auth.uid(), processed_by = auth.uid(), processed_at = now(),
         external_reference = btrim(p_external_reference) where id = p_refund;
  select * into v_p from public.payments where id = v_r.payment_id for update;
  select coalesce(sum(amount), 0) into v_total from public.refunds where payment_id = v_p.id and status = 'processed';
  update public.payments set status = case when v_total >= v_p.amount then 'refunded' else 'partially_refunded' end where id = v_p.id;
  update public.tickets set payment_status = case when v_total >= v_p.amount then 'refunded' else 'partially_refunded' end
  where id = v_r.ticket_id returning status into v_t_status;
  insert into public.ticket_status_history (ticket_id, event_type, actor_id, actor_type, actor_label, public_comment, metadata)
  values (v_r.ticket_id, 'refund', auth.uid(), 'staff', private.actor_label(),
          'Refund of KSh ' || to_char(v_r.amount, 'FM999,999,990.00') || ' processed.', jsonb_build_object('refund_id', v_r.id));
  if v_total >= v_p.amount and exists (select 1 from public.ticket_status_transitions where from_status = v_t_status and to_status = 'Refunded') then
    perform private.apply_status(v_r.ticket_id, 'Refunded', 'staff', 'Your payment has been refunded.', null, null, true);
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array['payments','refunds','documents'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row()', t || '_audit', t);
  end loop;
end $$;

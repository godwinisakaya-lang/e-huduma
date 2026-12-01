# Architecture

```
Browser (React SPA, PWA)
  ├── public pages ──────────────► Supabase PostgREST (anon key, RLS)  ── catalogue, settings, testimonials
  ├── request / track ───────────► RPC: submit_service_request, track_request, request/verify_tracking_code …
  ├── /account /agent /admin ────► Supabase Auth (JWT, TOTP MFA for staff) + RLS + permission-checked RPCs
  └── uploads, payments, AI ─────► Edge Functions ──► service role (only after the caller is authorised in SQL)
                                        ├── ticket-documents ──► private Storage bucket "ticket-documents"
                                        ├── mpesa-stk-push ────► Safaricom Daraja
Safaricom ──► mpesa-callback ──► STK Query verification ──► svc_record_mpesa_result (idempotent)
Scheduler ──► notifications-dispatch (every minute) ──► Africa's Talking SMS / Resend email / WhatsApp Cloud API
Scheduler ──► mpesa-reconcile (every 5 minutes) ──► STK Query for payments without a verified callback
```

Principles: all authorisation lives in PostgreSQL (RLS + `SECURITY DEFINER` functions with `search_path = ''`); the browser can never write tickets, payments, history or documents directly; Edge Functions hold every secret and call the database first *as the caller* to check access, then use the service role only for the privileged step.

## Data model (40 tables)

| Area | Tables |
|---|---|
| Identity & access | `profiles`, `roles`, `permissions`, `role_permissions`, `agents`, `agent_departments`, `departments` |
| Customers & organisations | `customers` (guests + registered), `organizations`, `organization_members`, `subscriptions` |
| Catalogue | `service_categories`, `services`, `service_requirements`, `service_form_fields` |
| Ticketing | `tickets`, `ticket_counters`, `ticket_statuses`, `ticket_status_transitions`, `ticket_status_history` (append-only), `ticket_assignments`, `ticket_messages`, `ticket_internal_notes` (append-only) |
| Documents | `documents`, `customer_documents` (vault), `document_access_logs` (append-only) |
| Payments | `payments`, `payment_transactions`, `refunds` |
| Notifications | `notifications` (queue + in-app), `notification_logs`, `notification_preferences` |
| Engagement | `reviews`, `complaints`, `data_requests`, `referrals`, `agent_commissions` |
| Platform | `system_settings`, `audit_logs` (append-only), `requests` (legacy archive) |
| Private schema (not exposed) | `rate_limit_hits`, `tracking_otps`, `tracking_sessions`, `phone_otps`, `receipt_counters` |

Views: `ticket_list` (staff list, `security_invoker`), `service_requests` (alias), `public_testimonials`.

## Ticket references

`EHD-<year>-<6 digits>` generated inside the insert transaction from `ticket_counters` (one row per year, `INSERT … ON CONFLICT DO UPDATE … RETURNING`), so references are unique, sequential and never reused; `tickets.ref` is also `UNIQUE`. Verified with 40 concurrent connections. Year is taken in Africa/Nairobi time. Legacy references (`EHD-2026-1234`) are kept as they were.

## Status workflow

Statuses and allowed transitions are data (`ticket_status_transitions`), enforced by `private.apply_status`. Some transitions need a permission:

| Transition | Who |
|---|---|
| → Payment Confirmed, → Refunded | Payment system only (`system.payments`, never granted to a role) |
| → Rejected, → Cancelled, Completed → Escalated, Rejected → Under Review | `tickets.close_sensitive` (supervisor, admin) |
| Customer cancels | Owner, only while Submitted / Awaiting Payment |
| Everything else in the table | Staff who can act on the ticket |

Who can act: the assigned agent (`tickets.update_assigned`), department supervisors (`tickets.update_department`), admins (`tickets.manage_all`). Agents see their department queue (`tickets.view_department`) and can pick up unassigned tickets there (`tickets.self_assign`). Finance can view all tickets but not act on them.

Every change appends to `ticket_status_history` (status, actor, time, public comment, internal note, document) and notifications are queued from a single trigger on that table.

## Roles

| Role | Summary |
|---|---|
| customer | Own tickets, documents, payments, reviews, complaints, data requests |
| agent | Department queue, assigned tickets, quotes, messages, deliverables |
| supervisor | Agent + assign/reassign, priority, reject/cancel, department-wide updates, reports, complaints, review moderation, refund requests |
| finance | All tickets (read), payments, refund requests and processing (four-eyes), reports |
| admin | Everything except the reserved payment-system permission |

Staff permissions only apply in an MFA (aal2) session while `security.require_staff_mfa` is true (default).

## Request flow

1. `submit_service_request(p)` validates every field (incl. the service's configured form fields), rate-limits by IP and phone, refuses text that looks like a password/PIN/OTP, creates or reuses the customer, routes to the service's (or category's) department, sets the fee from the service, optionally auto-assigns, writes history, queues confirmation SMS/email, and returns the reference plus a 30-minute tracking session so the customer can upload documents and pay immediately.
2. Tracking: `track_request(ref, phone)` returns a status summary only. `request_tracking_code` always answers "sent" (no enumeration) and sends a 6-digit SMS code; `verify_tracking_code` (5 attempts, single use, 10-minute expiry) returns a 30-minute session token for the full customer view, messages, uploads, payment and review.
3. Payment: `mpesa-stk-push` checks ownership, reads the amount from the database (`svc_prepare_payment`), sends STK Push; the callback is accepted only after STK Push Query confirms it; duplicates are ignored; underpayments are not accepted; a receipt number `EHD-RCPT-<year>-<n>` is issued and the ticket moves to Payment Confirmed.

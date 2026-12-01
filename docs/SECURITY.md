# Security and data protection

EHUDUMA may hold ID and passport copies, tax and financial records. These are the controls in place and the procedures operators must follow. This is an engineering description, **not** a legal compliance assessment; have the platform assessed against the Data Protection Act, 2019 (and register with the ODPC as a data controller/processor) before launch.

## Controls implemented

| Control | Implementation |
|---|---|
| Row Level Security | Enabled on every table. Anonymous users can read only the public catalogue, public settings, statuses and opted-in testimonials. No API role can INSERT/UPDATE/DELETE tickets, history, payments, documents or notifications directly. |
| Server-side authorisation | All writes go through `SECURITY DEFINER` functions with `SET search_path = ''`, fully-qualified names, explicit permission/ownership checks. `EXECUTE` is revoked from `PUBLIC/anon/authenticated` on every function and granted back one by one (migration 0009); default privileges revoked for future functions. |
| RBAC | `roles` / `permissions` / `role_permissions`; agents limited to assigned tickets and their departments. |
| MFA for privileged accounts | Staff permissions are withheld unless the session is `aal2` (TOTP) while `security.require_staff_mfa` is true. The staff login enforces enrolment. |
| Demo access removed | The client-side passcode and `sessionStorage` admin flag were deleted. Production cannot accept a demo passcode because none exists. |
| No silent local storage | The localStorage request fallback was removed. |
| Tracking protection | Ref + phone for a status summary; OTP for details. Rate limits: 30 lookups/15 min per IP, 10 per reference; 10 OTP requests/15 min per IP, 3 per reference; 5 attempts per code; codes single-use, 10-minute expiry, stored as SHA-256 hashes; sessions are random 256-bit tokens stored hashed, 30-minute expiry. Identical responses whether or not a ticket exists. |
| Abuse limits | Submissions: 20/hour per IP, 8/hour per phone. Messages: 30/10 min per ticket and sender. Uploads: 40/hour; downloads 120/hour. Assistant: 30/hour per IP. Supabase Auth rate limits set in `supabase/config.toml`. |
| Input validation | Lengths and formats enforced by CHECK constraints and in functions; select options validated against configuration; unknown form keys dropped; React escapes all output (no `innerHTML`); CSV exports neutralise formula injection. |
| Secrets refused | Server and browser refuse text that looks like a password, PIN, M-Pesa PIN or OTP; the assistant redacts such text before it leaves the server. |
| Documents | Private bucket; browsers never get bucket access. Uploads through `ticket-documents`: magic-byte type sniffing (PDF/JPEG/PNG only), declared-type match, size limit, PDFs with JavaScript/launch actions rejected, optional malware scan, random storage keys (no user input in paths), SHA-256 recorded. Downloads: permission check in SQL, then a 60-second signed URL. Every upload/download/attach is logged. |
| Payments | Secrets only in Edge Function env. Amount always from the database. Callback URL carries a secret token (constant-time compare). Success accepted only after STK Push Query confirms it; idempotent on `CheckoutRequestID`; one paid payment per ticket (unique index); underpayment rejected; receipt numbers server-generated. Staff cannot mark tickets paid. Refunds need a second person (four-eyes). |
| Audit | `audit_logs` (generic trigger on sensitive tables + IP), `ticket_status_history`, `ticket_internal_notes`, `document_access_logs` are append-only, enforced by triggers even for the service role. |
| Transport & headers | HTTPS only (HSTS), CSP restricting scripts to self and connections to the Supabase project, `X-Frame-Options: DENY`, `nosniff`, strict referrer, permissions policy (`deploy/nginx.conf`). |
| Encryption at rest | Provided by Supabase/AWS (AES-256 for database and storage). No additional column-level encryption is applied; ID numbers are not collected as separate fields. |
| PWA | Service worker never caches API/auth/storage responses or portal pages. |

## Data-subject rights workflow

- **Access / portability**: customers download everything held about them from *Account → Profile & privacy* (`export_my_data`). Requests by other means are logged in `data_requests`.
- **Correction**: customers edit their name; other corrections via a data request handled in *Admin → Reviews & complaints*.
- **Deletion**: customer submits a deletion request → staff verify identity → delete storage objects for the customer's documents (bucket `ticket-documents`), then delete the auth user (cascades the profile), anonymise `customers` (name → "Deleted customer", email null), keep payment/receipt records for the statutory retention period, and record the outcome in the request. Document this procedure in your records of processing.
- **Retention**: `documents.retention_days` setting (default 365 after closure). A scheduled purge job is listed as remaining work in `FEATURE-STATUS.md`.

## Operational procedures

- Rotate `MPESA_CALLBACK_TOKEN`, `CRON_SECRET` and provider keys at least yearly and when staff leave.
- Never share the service-role key; it is only for Edge Functions.
- Enable Supabase Point-in-Time Recovery (Pro plan) and test a restore quarterly. Storage objects are not covered by database PITR: replicate the bucket (e.g. scheduled copy to S3 with versioning).
- Review *Admin → Audit log* and failed notifications weekly; investigate repeated `RATE_LIMITED` events in Supabase logs.
- Suspicious-activity detection is basic (rate limits and logs). Add alerting (Supabase log drains → your SIEM) before scale-up.
- Keep `security.require_staff_mfa` = true in production.

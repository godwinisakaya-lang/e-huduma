# Environment variables

## Frontend (`.env`, public, compiled into the browser bundle)

| Variable | Required | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | yes | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | yes | Supabase anon (public) key. Safe to expose: RLS and function permissions protect data. |
| `VITE_SITE_URL` | recommended | Canonical URL for SEO tags |
| `SITE_URL` | for builds | Used by `scripts/generate-sitemap.ts` to write `public/sitemap.xml` and `robots.txt` |

Nothing secret may ever be prefixed `VITE_`. The old `VITE_DEMO_ADMIN_PASSCODE` was removed.

## Edge Functions (Supabase secrets, `supabase secrets set`)

| Variable | Used by | Purpose |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | all | Provided automatically by Supabase |
| `SITE_URL` | dispatch, admin-staff | Links in notifications; invite redirect |
| `ALLOWED_ORIGINS` | browser-facing functions | Comma-separated CORS allow-list |
| `CRON_SECRET` | notifications-dispatch, mpesa-reconcile | Shared secret sent by pg_cron in `x-cron-secret` |
| `MPESA_ENV` | M-Pesa | `sandbox` or `production` |
| `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET` | M-Pesa | Daraja app credentials |
| `MPESA_SHORTCODE`, `MPESA_PASSKEY` | M-Pesa | Lipa Na M-Pesa Online shortcode and passkey |
| `MPESA_TRANSACTION_TYPE`, `MPESA_TILL_NUMBER` | M-Pesa | `paybill` (default) or `till` with the till number |
| `MPESA_CALLBACK_TOKEN` | M-Pesa | Random secret appended to the callback URL |
| `AT_USERNAME`, `AT_API_KEY`, `AT_SENDER_ID` | SMS | Africa's Talking (`sandbox` username for tests) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email | Resend API key and verified sender |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_LANG` | WhatsApp | Meta WhatsApp Cloud API |
| `ANTHROPIC_API_KEY`, `ASSISTANT_MODEL` | assistant | AI assistant (default model `claude-haiku-5-5`) |
| `MALWARE_SCAN_URL`, `MALWARE_SCAN_TOKEN` | ticket-documents | Optional scanner returning `{"infected": boolean}` |

## Database settings (*Admin → Settings*, table `system_settings`)

| Key | Default | Notes |
|---|---|---|
| `payments.mpesa_enabled` | false | Switch on after Daraja is configured |
| `notifications.whatsapp_enabled` | false | Switch on after template approval |
| `security.require_staff_mfa` | true | Keep true in production |
| `tickets.auto_assign` | false | Least-loaded agent in the department |
| `tickets.response_sla_hours` | 24 | Drives "expected response" and overdue flags |
| `tickets.prefix` | EHD | Ticket reference prefix |
| `referrals.commission_percent` | 0 | Agent referral commission |
| `documents.max_upload_mb` | 10 | Capped at 25 by the function and 10 by the bucket (raise both together) |
| `documents.retention_days` | 365 | Retention policy reference |
| `contact.*`, `business.*` | current values | Public contact details |
| `bootstrap.admin_email` | dvhansen.org@gmail.com | Becomes admin after confirming the email, only while no admin exists |

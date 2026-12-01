# Deployment

## 1. Back up first (existing production)

```bash
supabase db dump --linked -f backup-before-upgrade.sql          # schema
supabase db dump --linked --data-only -f backup-data.sql          # data
```

The migrations are non-destructive: `requests`, `services` and `profiles` are kept and extended; old requests are copied into `tickets` with their original references; legacy `staff` users become `agent`. Rows with an invalid phone or reference are left in `requests` and reported as a NOTICE.

## 2. Database

```bash
supabase link --project-ref YOUR-PROJECT
supabase db push            # applies supabase/migrations/2026120100000{1..9}_*.sql in order
```

The migrations were tested on top of the original `schema.sql` with data, and re-applied a second time (idempotent).

First administrator: sign up at `/account` with **dvhansen.org@gmail.com** and click the confirmation link. That account becomes administrator automatically (only while no other administrator exists; the address is the `bootstrap.admin_email` setting). Then sign in at `/admin` and enrol MFA. Create staff from *Admin → Agents & staff* (email invitations).

Supabase dashboard settings:
- **Auth → URL configuration**: Site URL = your domain; redirect URLs `/account`, `/account/reset`, `/agent`.
- **Auth → Email**: confirmations ON; configure a custom SMTP sender for production volumes.
- **Auth → MFA**: TOTP enabled.
- **Storage**: the private bucket `ticket-documents` is created by migration 0006. Do not make it public.
- **Database → Backups**: enable Point-in-Time Recovery.

## 3. Edge Functions

```bash
cp supabase/functions/.env.example supabase/functions/.env   # fill in (never commit)
supabase secrets set --env-file supabase/functions/.env
supabase functions deploy ticket-documents mpesa-stk-push assistant admin-staff
supabase functions deploy mpesa-callback notifications-dispatch mpesa-reconcile documents-retention sitemap --no-verify-jwt
```

`mpesa-callback`, `notifications-dispatch` and `mpesa-reconcile` check their own secrets (`MPESA_CALLBACK_TOKEN`, `CRON_SECRET`).

## 4. Schedules (pg_cron + pg_net)

Run once in the SQL editor (store the secret in Vault rather than in the job text):

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('<CRON_SECRET>', 'cron_secret');

select cron.schedule('ehuduma-notifications', '* * * * *', $$
  select net.http_post(
    url := 'https://YOUR-PROJECT.supabase.co/functions/v1/notifications-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb) $$);

select cron.schedule('ehuduma-mpesa-reconcile', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://YOUR-PROJECT.supabase.co/functions/v1/mpesa-reconcile',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb) $$);

select cron.schedule('ehuduma-documents-retention', '41 2 * * *', $$
  select net.http_post(
    url := 'https://YOUR-PROJECT.supabase.co/functions/v1/documents-retention',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb) $$);

-- Housekeeping: rate-limit rows and expired tracking sessions
select cron.schedule('ehuduma-cleanup', '17 3 * * *', $$
  delete from private.rate_limit_hits where hit_at < now() - interval '2 days';
  delete from private.tracking_sessions where expires_at < now();
  delete from private.tracking_otps where created_at < now() - interval '2 days' $$);
```

## 5. Turn integrations on

| Integration | Steps |
|---|---|
| M-Pesa | Test on Daraja sandbox (`MPESA_ENV=sandbox`, shortcode 174379 + sandbox passkey). For production, complete Safaricom Go-Live for your paybill/till, set `MPESA_ENV=production` and the live keys, then set `payments.mpesa_enabled` to `true` in *Admin → Settings*. |
| SMS | Africa's Talking account, API key, approved sender ID. Use username `sandbox` for testing. |
| Email | Resend account with a verified sending domain; set `EMAIL_FROM`. |
| WhatsApp | Meta Business verification, WhatsApp Business Platform number, approved template `ehuduma_ticket_update` (body with 3 parameters: name, ticket number, message). Then set `notifications.whatsapp_enabled` to `true`. |
| AI assistant | `ANTHROPIC_API_KEY`; optional `ASSISTANT_MODEL`. |
| Malware scanning | Optional `MALWARE_SCAN_URL` (e.g. a ClamAV REST container). |

## 6. Frontend hosting

Build-time variables are public: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SITE_URL` (and `SITE_URL` for the sitemap).

**Any static host** (Netlify, Vercel, Cloudflare Pages): `npm run build`, publish `dist/`, rewrite all paths to `/index.html`, and copy the security headers from `deploy/nginx.conf`.

**Docker**:

```bash
docker build -t ehuduma-web --build-arg VITE_SUPABASE_URL=... --build-arg VITE_SUPABASE_ANON_KEY=... --build-arg VITE_SITE_URL=https://ehuduma.co.ke .
docker run -p 8080:8080 --read-only --tmpfs /tmp ehuduma-web
```

**AWS** (recommended path to scale):
- *Simple*: S3 (private) + CloudFront with Origin Access Control, a CloudFront Function or custom error response rewriting to `/index.html`, and a Response Headers Policy matching `deploy/nginx.conf`. ACM certificate in us-east-1.
- *Container*: push the image to ECR and run on ECS Fargate behind an ALB (2+ tasks across AZs), or App Runner.
- Backend: Supabase Cloud (choose a region near Kenya, e.g. eu-west / af-south when available) or self-hosted Supabase on AWS (RDS PostgreSQL + the Supabase services on ECS). The schema uses only standard PostgreSQL features plus `pgcrypto`, `pg_cron` and `pg_net`.

## 6b. Sitemap and realtime

- Point `/sitemap.xml` at `https://YOUR-PROJECT.supabase.co/functions/v1/sitemap` (Netlify/Vercel rewrite, CloudFront behaviour, or nginx `location = /sitemap.xml { proxy_pass …; }`) so services added by admins appear automatically. The build-time sitemap remains as a fallback.
- Realtime is enabled by migration 0010 (tables added to the `supabase_realtime` publication). Nothing else to configure.

## 7. After deploy

- Generate the sitemap with your real domain (`SITE_URL=https://… npm run build`) and submit it in Google Search Console.
- Submit a test request, track it, verify by SMS, upload a file, pay KSh 1 on sandbox, complete the ticket, rate it, and check the admin history.
- Replace the Gmail contact address in *Admin → Settings* (`contact.email`).

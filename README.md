# EHUDUMA

Ni Huduma Place Uko. A digital assistance platform for Kenya: government, business, education, immigration, diaspora and digital services, with ticketing, customer accounts, agent and admin portals, M-Pesa payments, secure documents and notifications.

Vite + React + TypeScript on the frontend; Supabase (PostgreSQL, Auth, Storage, Edge Functions) on the backend.

## Quick start (local)

```bash
npm install
npx supabase start                 # local Postgres, Auth, Storage (needs Docker)
npx supabase db reset              # applies supabase/migrations in order
cp .env.example .env               # fill VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY from `supabase status`
npm run dev                        # http://localhost:5173
```

First administrator: sign up at `/account` with **dvhansen.org@gmail.com** and confirm the email (locally the email appears in Inbucket at http://localhost:54324). That account becomes administrator automatically while no other administrator exists.

Sign in at `/admin`; you will be asked to enrol an authenticator app (staff MFA is required). Invite agents from **Admin → Agents & staff**.

There is no offline "demo mode". If the Supabase variables are missing, the site still shows the public catalogue but says online requests are unavailable instead of pretending to save data in the browser.

## What is where

| Path | What it is |
|---|---|
| `/` `/services` `/category/:id` `/services/:slug` `/guides/:slug` `/about` | Public site (unchanged design) with live catalogue |
| `/request`, `/account-recovery` | Request forms (dynamic per-service questions, optional uploads) |
| `/track` | Ticket tracking: status with ticket number + phone; full details after an SMS code |
| `/account` | Customer portal: dashboard, tickets, messages, uploads, payments, receipts, documents vault, organisation accounts, profile, data rights |
| `/agents/apply` | Public application to join the agent network |
| `/agent` | Agent workspace: my tickets, department queue, ticket handling |
| `/admin` | Administrator: overview, tickets, customers, staff, departments, services, payments, reports, reviews/complaints, settings, audit log |
| `supabase/migrations/` | Versioned SQL migrations (schema, RLS, functions, seed of the original catalogue, legacy data migration) |
| `supabase/functions/` | Edge Functions: `mpesa-stk-push`, `mpesa-callback`, `mpesa-reconcile`, `notifications-dispatch`, `ticket-documents`, `assistant`, `admin-staff` |
| `supabase/tests/` | Database test suite (runs every migration on the original schema, then 108 workflow/security assertions) |
| `docs/` | Audit, design rules, security, deployment, environment, feature status, test results |

## Scripts

| Command | Does |
|---|---|
| `npm run dev` / `npm run build` | Develop / type-check, write sitemap, build `dist/` |
| `npm run test:unit` | Unit tests for Edge Function helpers (Daraja, file checks, templates, assistant) |
| `npm run test:db` | Database suite against a local PostgreSQL (`PGHOST`, `PGPORT`, `PGUSER` env) |
| `npm run seed:catalogue` | Regenerates the catalogue seed migration from `src/data/catalogue.ts` |

## Documentation

- `docs/AUDIT.md` – what the original code did, and the security problems found
- `docs/DESIGN-PRESERVATION.md` – the protected visual identity and the rules for new UI
- `docs/ARCHITECTURE.md` – data model, ticket workflow, roles, request flow
- `docs/SECURITY.md` – controls, data protection workflows, operational procedures
- `docs/DEPLOYMENT.md` – Supabase, Edge Functions, schedules, hosting (Docker / AWS)
- `docs/ENVIRONMENT.md` – every environment variable and secret
- `docs/FEATURE-STATUS.md` – what is done, what needs credentials or approvals, what is still to build
- `docs/TESTING.md` – what was tested and the results

## Languages

English and Kiswahili. The switch is in the green bar at the top (also `?lang=sw`). Interface text lives in `src/i18n/sw.json`, keyed by the English text; anything missing falls back to English. Notifications use the language the customer chose when submitting. Staff portals are English.

## Design notes (preserved)

Kenya flag palette (green #006600, red #BB0000, black #0A0A0A, white) lives in `src/styles.css`. The Home page keeps its hero (video on the right, stacked under the text on phones), animated background (`BackgroundArt.tsx`), the two-column scroll showcase (`Showcase.tsx`), agency logos, the BUSY section, hover colour cycling and the floating support button. New sections and portals reuse the same cards, pills, buttons and colours; see `docs/DESIGN-PRESERVATION.md`.

## Rules this project follows

No invented government fees, requirements or processing times. EHUDUMA's fee is always shown separately from official fees, and only EHUDUMA's fee is collected. Never collect passwords, PINs or OTPs. EHUDUMA is privately operated and not an official government site.

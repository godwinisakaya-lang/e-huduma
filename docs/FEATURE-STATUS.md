# Feature status

Legend for verification:
**DB-tested** = logic exercised by the SQL test suite on a real PostgreSQL 16 database (108 assertions).
**UI-rendered** = page rendered in Chromium with data produced by those same database functions, no runtime errors.
**Not yet live-tested** = not yet run against a live Supabase project (Auth/PostgREST/Storage/Edge runtime were not available in the build environment). Do this first on a staging project (`docs/DEPLOYMENT.md` §7).

## 1. Fully implemented

| Feature | Verification |
|---|---|
| Server-side unique ticket references `EHD-YYYY-NNNNNN` | DB-tested incl. 40 concurrent submissions |
| Ticket record (all required fields), 14-status workflow, transition rules, sensitive-status permissions | DB-tested |
| Append-only activity history, internal notes, assignments, messages | DB-tested |
| Guest request submission with validation, rate limits, secret detection, department routing, optional auto-assignment | DB-tested, UI-rendered |
| Dynamic catalogue (categories, services with all requested attributes, requirements, form fields), original 19 categories / 206 services migrated, admin-added services kept | DB-tested, UI-rendered |
| Configurable service form engine (per service or per category) | DB-tested, UI-rendered |
| Tracking: status by ref + phone; full view after OTP; anti-enumeration; rate limits; 45-second secure polling | DB-tested, UI-rendered |
| Customer portal: dashboard, tickets, messages, uploads, payments + printable receipts, documents + vault, profile, phone verification, claiming guest requests, notification preferences, complaints, data export, data-protection requests, cancel | DB-tested, UI-rendered |
| Agent portal: dashboard, my tickets, department queue, self-assignment, accept, status updates, customer comments, internal notes, request info, deliverable upload, escalate, fees | DB-tested, UI-rendered |
| Admin portal: overview, paginated/filterable tickets + CSV export, ticket history, customers + restrictions, staff invites/roles/departments/activation/performance, departments, services & categories & forms & requirements, payments/transactions/refunds, reports (daily, demand, revenue by service/department, agent performance, completion, satisfaction), reviews/complaints/data requests, settings, failed-notification retry, audit log | DB-tested, UI-rendered |
| RBAC (customer, agent, supervisor, finance, admin), RLS on all 40 tables, function privilege lockdown | DB-tested |
| Staff MFA (TOTP) enforcement | DB-tested (aal1 vs aal2); enrolment UI not yet live-tested |
| Verified reviews, moderation without editing, opt-in public testimonials | DB-tested, UI-rendered |
| Audit logging (generic triggers + IP) | DB-tested |
| Refund workflow with four-eyes control | DB-tested |
| Legacy migration of `requests`, `profiles` roles, custom `services` | Tested on the original schema with fixture data |
| Demo passcode and localStorage fallback removed | Code review |
| SEO: per-page title/description/canonical/OG/robots, JSON-LD (organisation, service, breadcrumbs), sitemap + robots generation | Script run; UI-rendered |
| PWA kept; service worker v2 never caches API or portal pages | Code review |
| Docker image + nginx with security headers; CI workflow | Not built here (no Docker daemon) |

## 2. Implemented, awaiting external credentials

| Feature | Needs |
|---|---|
| M-Pesa STK Push, callback verification via STK Query, reconciliation job, receipts | Daraja consumer key/secret, shortcode, passkey (sandbox first). DB side DB-tested; Daraja calls unit-tested for payload/parsing but not called live. |
| SMS notifications and OTP delivery (tracking codes, phone verification) | Africa's Talking username + API key (+ sender ID). **Without SMS, OTP tracking and phone verification cannot complete.** |
| Email notifications | Resend API key + verified domain |
| AI assistant (English/Kiswahili, grounded in the live catalogue) | Anthropic API key |
| Staff email invitations | Supabase Auth SMTP configured for production |
| Malware scanning of uploads | Optional scanner endpoint (files are still type-sniffed and PDF-checked without it) |

## 3. Requires third-party approval

| Item | Authority |
|---|---|
| Production M-Pesa payments | Safaricom Daraja Go-Live for the business paybill/till |
| WhatsApp notifications | Meta Business verification, WhatsApp Business Platform number, template `ehuduma_ticket_update` approval |
| SMS sender ID "EHUDUMA" | Africa's Talking / mobile network approval |
| Data protection compliance | ODPC registration and a compliance assessment (DPIA recommended for ID/passport processing) |
| Collecting official government fees | Not implemented on purpose; would need an explicit, authorised arrangement with each authority |

## 4. Still under development (foundation only, or not built)

| Item | What exists | What is missing |
|---|---|---|
| Business / organisation accounts | Tables, RLS (strict org separation), org-admin ticket visibility, `organization_id` on requests | Org dashboard UI, member management UI, bulk requests, consolidated invoices, subscription billing |
| Nationwide agent network | County, sub-county, coverage, verification status, referral codes, referral capture, automatic commission records, admin county editing | Public agent registration and verification flow, commission approval/payout UI, county-based routing |
| Category-wide form fields editor | Database support; seeded for Account Recovery, Visa, Diaspora, KRA, NTSA | Admin UI (edit in Supabase table editor meanwhile) |
| Document retention purge / automated secure deletion | Setting + documented procedure | Scheduled purge job |
| Refund payout | Manual M-Pesa reversal/B2C, recorded with reference | Daraja B2C/Reversal API automation (separate Safaricom approval) |
| Realtime updates | Polling every 45 s | Supabase Realtime channels |
| Dynamic sitemap | Build-time sitemap of bundled catalogue | Edge Function sitemap including admin-added services |
| Service profitability | Revenue by service | Cost inputs |
| Kiswahili interface | Assistant is bilingual | Site translation |
| Suspicious-activity alerting | Rate limits, audit logs | Alerts / SIEM integration |
| Optional MFA for customers | Supabase supports it | UI |
| Automated browser E2E against a live stack | Render smoke tests with fixture data | Playwright suite against staging |

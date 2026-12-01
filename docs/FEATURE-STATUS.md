# Feature status

Legend for verification:
**DB-tested** = logic exercised by the SQL test suite on a real PostgreSQL 16 database (142 assertions).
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
| First administrator bootstrap: `dvhansen.org@gmail.com` becomes admin once its email is confirmed, only while no admin exists | DB-tested |
| Kiswahili: full customer-facing interface (language switch in the top bar, remembered per browser and per account) and Kiswahili SMS/email/WhatsApp notifications | All 800+ customer strings translated; UI-rendered in both languages; notification templates unit-tested. **Have a native speaker review `src/i18n/sw.json` before launch.** |
| Organisation accounts: registration (approved by EHUDUMA), members, org-admin dashboard, bulk requests (up to 50 per batch), consolidated monthly statement, packages | DB-tested, UI-rendered |
| Agent network: public application form `/agents/apply`, review/shortlist/approve-and-invite, automatic referral codes, county-aware auto-assignment, commission approval and payout recording, agent "My referrals" page | DB-tested, UI-rendered |
| Category-wide form questions editor | UI-rendered (uses tested form engine) |
| Document retention: daily job deletes files of tickets closed longer than `documents.retention_days`, keeping customer-vault copies | DB-tested (selection + marking); storage deletion not yet live-tested |
| Live updates via Supabase Realtime for signed-in customers and staff (polling kept for guests) | Not yet live-tested |
| Always-current sitemap from the database (`sitemap` function) | Unit-tested |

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

## 4. Still under development

| Item | What exists | What is missing |
|---|---|---|
| Refund payout automation | Manual M-Pesa reversal/B2C, recorded with reference; commissions likewise | Daraja B2C/Reversal API (separate Safaricom approval) |
| Service profitability | Revenue by service | Cost inputs |
| Suspicious-activity alerting | Rate limits, audit logs | Alerts / SIEM integration |
| Optional MFA for customers | Supabase supports it | UI |
| Staff portals in Kiswahili | Customer side fully bilingual | Staff/admin screens remain English by design |
| SEO guide pages in Kiswahili | 13 English guides | Kiswahili versions of the guides |
| Organisation invoicing via M-Pesa | Monthly statement | Paying a statement in one M-Pesa transaction |
| Automated browser E2E against a live stack | Render smoke tests with real fixture data | Playwright suite against staging |

## 5. Business decisions recorded

- EHUDUMA fees: negotiable, agreed after review ("request a quote"), except the fixed KSh 500 account-recovery consultation fee.
- Payment timing: after agreement on the work; only the consultation fee is paid upfront.
- Official requirements: no verified document lists yet, so the site says requirements are confirmed by an agent. Add them per service in *Admin → Services* once verified.

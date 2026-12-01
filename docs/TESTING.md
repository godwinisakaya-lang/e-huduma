# Testing

## What was run (1 December 2026)

| Check | Tool | Result |
|---|---|---|
| All 9 migrations applied on top of the **original** `schema.sql` with fixture data, then applied a second time | PostgreSQL 16.15 (`supabase/tests/run.sh`) | Pass (idempotent) |
| Database workflow + security suite | `supabase/tests/11_workflow_security.sql`, `12_phase2.sql` | **141 / 141 assertions pass** (`docs/test-results/database.txt`) |
| Concurrent reference generation (40 parallel connections) | `supabase/tests/20_concurrency.sh` | Pass: 40 unique, gap-free references |
| Edge Function helpers (Daraja, file validation, notification templates, assistant safety) | `node:test` via tsx | **16 / 16 pass** (`docs/test-results/unit.txt`), including Kiswahili templates and the dynamic sitemap |
| TypeScript, frontend (strict, `noUnusedLocals`, ES2020 lib) | `tsc` 6.0 against hand-written type declarations for React, React Router and Supabase | 0 errors |
| TypeScript, Edge Functions | `tsc` with Deno declarations | 0 errors |
| Production bundle with code splitting | esbuild 0.28.2 | Builds; portals in separate chunks |
| Render smoke test: 11 public pages (desktop and 390 px mobile) + 21 portal pages fed with JSON produced by the tested database functions | Playwright / Chromium | 0 runtime errors; screenshots in `docs/screenshots/` |
| Kiswahili interface: 11 public and customer pages rendered in Kiswahili; all extracted customer strings have translations; system activity messages localised | Playwright / Chromium | 0 runtime errors |
| Phase 2 portals (organisation, agent referrals, admin organisations, agent applications, commissions, category questions) | Playwright with fixture data | 0 runtime errors |
| Design preservation: original vs upgraded homepage | Screenshot comparison at 1366 px and 390 px | Hero, video, background, cards unchanged (`homepage-*-before-after.jpg`) |

**Not run here, and must run before go-live:** `npm ci && npm run build` with the real dependencies (the build machine had no package registry access; the CI workflow in `.github/workflows/ci.yml` does this on every push), and an end-to-end pass on a staging Supabase project with sandbox Daraja and SMS (`docs/DEPLOYMENT.md` §7).

## Mandatory workflow (prompt §24) → evidence

| # | Workflow | Evidence (assertion in `database.txt`) |
|---|---|---|
| 1 | Visitor submits a request | "ticket reference format …", validation assertions |
| 2 | Unique ticket generated | "references are sequential and unique", concurrency test |
| 3 | Customer receives confirmation | "confirmation queued by SMS and email" (delivery itself needs SMS/email credentials) |
| 4 | Customer tracks the ticket | "status summary with reference + phone", OTP and token assertions |
| 5 | Agent assigned | "6. agent assigned (status Assigned)" |
| 6 | Agent updates the ticket | "In Progress" update with comment and internal note |
| 7 | Customer sees the update | "7. customer sees the public comment", "agent display name", "internal notes are never shown" |
| 8 | Agent requests documents | "8. outstanding requirements visible to the customer" |
| 9 | Customer uploads securely | "9. guest upload authorised …", cross-ticket upload refused, file-type rejection; magic-byte/PDF checks in unit tests |
| 10 | Agent completes the request | deliverable registered, status Completed |
| 11 | Final notification | "11. completion notification queued" |
| 12 | Customer downloads the deliverable | "12. customer authorised to download", "document access is logged" |
| 13 | Customer rates the service | review accepted once, testimonial with initials only |
| 14 | Admin reviews the complete history | "14. admin sees the full history", history tamper attempts refused |

| Also required | Evidence |
|---|---|
| Payment success | "verified payment accepted", "ticket moved to Payment Confirmed", "receipt number issued" |
| Payment failure | "payment failure recorded (cancelled)", "failed payment leaves ticket awaiting payment", "underpayment is not accepted" |
| Duplicate callbacks | "duplicate callback ignored", "duplicate callbacks counted", "exactly one paid payment"; unverified callbacks refused |
| Refund processing | four-eyes refusal, "refund processed and ticket Refunded", refund notification |
| Unauthorised access | anon cannot read/insert tickets or call service functions; customers blocked from admin/staff views |
| Customer data isolation | "customer row-level isolation on tickets", "customer sees only own customer record", cannot open another's ticket |
| Agent permission boundaries | other-department agent blind and blocked; unassigned ticket not editable; cannot assign others; cannot refund; cannot create services; no access without MFA |
| Admin permission boundaries | last admin cannot be demoted; role column not writable; agents cannot self-escalate |
| Invalid ticket numbers | unknown ticket gives identical OTP response; wrong phone returns nothing; invalid token refused |
| Repeated lookup attempts | rate limits on lookups and OTP requests; single-use codes |
| Mobile responsiveness | 390 px screenshots of home, tracking, recovery form |
| Database errors | error codes mapped to safe messages (`src/lib/errors.ts`); unknown errors never shown raw |
| Notification failures | retry with back-off, delivery logs, codes scrubbed after sending, admin retry |
| File upload restrictions | type sniffing, mismatch, size, empty, unsafe PDF (unit), DB constraint on MIME types |

## Running the tests yourself

```bash
npm run test:unit
PGHOST=localhost PGPORT=5432 PGUSER=postgres npm run test:db   # needs a disposable PostgreSQL 16 (creates/drops database ehuduma_test and roles)
```

## Phase 2 evidence (`12_phase2.sql`)

First-admin bootstrap (not before email confirmation; not while another admin exists; audit-logged) · ticket and notification language · organisation lifecycle (pending → approved), membership rules, last org-admin protection, 25-person bulk batch beyond the per-IP limit with bad rows reported, org-admin vs member visibility, statements restricted to org admins, agents blocked · public agent applications, duplicate refusal, review · county-aware auto-assignment · 10% referral commission on a verified payment, approve-before-pay, agents cannot approve · retention selection, purge marking, no re-selection.

# EHUDUMA codebase audit (Phase 1)

Audited: the uploaded `ehuduma` project (Vite 5 + React 18 + TypeScript + React Router 6 + Supabase JS 2), baseline commit `53f272b`.

## What exists and works

| Area | Implementation | Verdict |
|---|---|---|
| Public site | `Home`, `Services`, `CategoryPage`, `ServiceDetail`, `Landing` (13 SEO guides), `Info`, `AccountRecovery` | Works. Kept. |
| Design system | `src/styles.css` — Kenya flag palette as CSS variables, cards, pills, `.busy`, `.scard` showcase, animated background (`BackgroundArt`), flag bars, hover colour cycling, hero video frame | Protected (see `DESIGN-PRESERVATION.md`). |
| Hero | Text + search left, `/media/hero.mp4` in `.video-frame` right; stacks on phones | Untouched. |
| Catalogue | 19 categories, ~230 services hard-coded in `src/data/catalogue.ts`; admin can append "custom services" (`services` table) | Migrated into the database (no service lost); bundled copy kept as offline fallback. |
| Requests | `requests` table, guest insert, reference created **in the browser** | Replaced by the ticketing engine. Old rows migrated. |
| Tracking | `track_request(ref, phone)` SQL function | Hardened and extended with OTP verification. |
| Admin | `/admin` — load all requests, change status/comment, add a service, CSV export | Rebuilt as a multi-section admin portal. |
| Auth | Supabase email/password for staff; demo passcode when Supabase is not configured | Demo path removed. |
| PWA | `manifest.json`, `sw.js` (network-first cache), install button | Kept; cache version bumped, offline page handling improved. |
| SEO | `useSeo` sets title + description; `robots.txt` | Extended (canonical, OG, JSON-LD, sitemap). |
| Contact | `tel:`, WhatsApp deep links, floating support widget | Kept; AI assistant added to the same widget. |

## Security findings (all addressed in this upgrade)

1. **Demo admin passcode in the client bundle.** `VITE_DEMO_ADMIN_PASSCODE` (default `ehuduma-demo`) was compiled into the JavaScript and checked in the browser; access was a `sessionStorage` flag anyone can set. It applied to *any* build with missing Supabase variables, including production. → Removed entirely.
2. **Silent `localStorage` fallback.** With Supabase unset or misconfigured, customer requests were saved only in the visitor's browser while the UI said "Request received". → Removed; the app shows a clear "service not configured" error instead.
3. **Weak, client-generated ticket references.** `EHD-YYYY-` + `Math.random()` 4 digits: only 9,000 values per year, collisions cause failed inserts, and the space is trivially enumerable. → Server-side, transactional counter `EHD-2026-000001`, unique constraint.
4. **`track_request` and `is_staff` were `SECURITY DEFINER` without a fixed `search_path`** (search-path hijacking risk) and executable by `PUBLIC`. → Fixed `search_path = ''`, fully qualified names, explicit `REVOKE … FROM PUBLIC`.
5. **No brute-force protection on tracking.** Reference + phone could be guessed without limits. → Per-IP / per-reference / per-phone rate limits; full details only after SMS OTP; OTP attempt lockout.
6. **Over-permissive guest insert.** The `requests` insert policy let anonymous users set `ref`, `created_at`, `needs` and unbounded text. → Guests can no longer write tables directly; submission goes through `submit_service_request()` which validates and bounds every field.
7. **Staff update policy had no `WITH CHECK` and no audit trail;** comments were overwritten. → Ticket changes only through RPCs that enforce permitted transitions and append to `ticket_status_history`; generic audit triggers on sensitive tables.
8. **Admin dashboard loaded every request into the browser.** → Server-side pagination and filters.
9. **CSV export vulnerable to spreadsheet formula injection.** → Cells beginning with `= + - @` are neutralised.
10. **No document storage, payments, notifications, roles beyond staff/admin, or MFA** (as the original README stated). → Built (see `FEATURE-STATUS.md`).

## Other observations

- Custom service slugs could collide with built-in ones; services could not be edited or removed. → Unique slugs, edit/archive.
- No profile row was created on sign-up. → `handle_new_user` trigger.
- No security headers. → `deploy/nginx.conf` sets CSP, HSTS, `X-Frame-Options`, etc.
- Contact email is a personal Gmail address. → The footer now reads phone and email from admin-editable system settings (other pages still use `src/lib/contact.ts`); replace the address before launch.

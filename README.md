# EHUDUMA

Ni Huduma Place Uko. Vite + React + TypeScript.

## Run it
```bash
npm install
npm run dev
```
Open http://localhost:5173. With no `.env` the app runs in **demo mode**: requests and services are stored in your browser, and `/admin` uses the passcode `ehuduma-demo`.

## Connect the real database (Supabase)
1. Create a Supabase project and run `supabase/schema.sql` in the SQL editor.
2. Copy `.env.example` to `.env` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Create your staff user in Supabase Auth, then insert a `profiles` row with role `admin` (see the end of the SQL file).
4. Restart `npm run dev`. `/admin` now uses Supabase sign-in.

## Build and deploy
`npm run build` outputs `dist/`. Host it on Netlify, Vercel or Cloudflare Pages with a rewrite of all paths to `/index.html`, over HTTPS (needed for the PWA install).

## Design notes
Kenya flag palette (green #006600, red #BB0000, black #0A0A0A, white) lives in `src/styles.css`. The Home page has a two-column scroll showcase (`src/components/Showcase.tsx`): the left column drifts down and the right drifts up while scrolling; hover, tap or keyboard focus on a card opens its details (text in `src/data/details.ts`). Hovering any heading or text cycles red, green and black (red, green and white on black areas); a tap does the same on touch screens. Reduced-motion users get a static layout.

## Revamp notes
Hero has the video on the right (stacked under the text on phones). “Talk to an Agent” (tel:+254748495299 with a WhatsApp alternative) is in the header, hero, BUSY section, category pages and the floating widget. The animated background lives in `src/components/BackgroundArt.tsx` and the end of `src/styles.css`. TSC has its own category page at `/category/tsc` (every category has one).

## New categories
AGPO, Visa Applications, Diaspora Affairs and Email & Account Recovery are in `src/data/catalogue.ts` and `details.ts`. `/account-recovery` is the dedicated recovery form (never collects passwords or codes). `/guides/:slug` holds 13 SEO landing pages (`src/data/landing.ts`). Visa and diaspora pages have country selectors. Search understands phrases (`src/lib/search.ts`). Add a `sitemap.xml` with your real domain before launch.

## Not built yet
M-Pesa Daraja STK Push (needs a server or Supabase Edge Function holding the secrets), document uploads and private storage, email notifications, customer accounts and dashboard, staff roles beyond admin/staff, audit logs, rate limiting and spam protection. Do these before going live with real customer documents.

## Rules this project follows
No invented government fees, requirements or processing times. Government fees are shown as separate from EHUDUMA's assistance fee. Never collect passwords, PINs or OTPs. EHUDUMA is privately operated and not an official government site.

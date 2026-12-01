# Design preservation

The EHUDUMA identity is protected. This file records what was inspected before any UI change and the rules every new screen follows.

## Protected (not changed)

| Element | Where | Status |
|---|---|---|
| Palette `--green #006600`, `--red #BB0000`, `--black #0A0A0A`, `--white #fff` | `src/styles.css` `:root` | Unchanged. No new colours were introduced; new styles use these variables (plus the translucent tints already used in the file). |
| Typography: Sora headings, Inter body | `index.html`, `styles.css` | Unchanged |
| Logo | `src/components/Logo.tsx`, `public/icon*` | Unchanged |
| Hero: tagline, headline, lead, search, three CTAs, video on the right (`/media/hero.mp4`), stacked on phones | `src/pages/Home.tsx` hero block | Markup unchanged; verified by screenshot comparison (desktop 1366 px and mobile 390 px) |
| Animated background (blobs, strips, waves) | `BackgroundArt.tsx`, end of `styles.css` | Unchanged |
| Flag bars, notice bar, header, burger menu, services dropdown | `Layout.tsx` | Unchanged, except one nav link: "Sign in" / "My Account" / "Workspace" (replaces the old staff-only "Admin" link, so the bar keeps its width) |
| Popular request cards, scroll showcase, agency logos + disclaimer, BUSY section, footer, floating support button | components | Unchanged; the support menu gained one "Ask the EHUDUMA assistant" button |
| Hover/tap colour cycling, reduced-motion handling | `styles.css`, `Layout.tsx` | Unchanged |

## Added to the homepage (below the hero, in the existing style)

1. Ticket-tracking strip (black card with green edge, like the BUSY section) directly under the hero.
2. Popular services + recently added + suggested searches (standard `.card` grid and `.chip`s).
3. How EHUDUMA works (four numbered cards).
4. Trust and security (four cards + the existing disclaimer style).
5. Testimonials: only verified, opted-in reviews; the section is hidden until real reviews exist.

## Rules for new UI

- Use existing classes first: `.wrap`, `section.block`, `.card`, `.grid`, `.row`, `.btn` / `.btn.ghost` / `.btn.sm`, `.pill`, `.chip`, `.warn`, `.ok`, `.fee-box`, `.stat`, `table`.
- New classes (appended in one block at the end of `styles.css`) only combine existing variables: status tones (`.tone-*`), timeline, message bubbles, tabs, toolbar, pager, assistant panel.
- Status colours map to the flag: green = progress/done, red = action needed, black = stopped/neutral.
- Portals are lazy-loaded so the public site's first load is not affected.
- Brand colours are not exposed in admin settings; "branding settings" are limited to business name, contacts and hours.

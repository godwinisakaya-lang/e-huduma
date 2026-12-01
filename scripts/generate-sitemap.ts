/**
 * Writes public/sitemap.xml and public/robots.txt for the public pages.
 * Usage: SITE_URL=https://ehuduma.co.ke npx tsx scripts/generate-sitemap.ts
 * Runs automatically before `npm run build`. Services added later by admins are included at the next build;
 * for an always-current list, serve the sitemap from an Edge Function instead (see docs/DEPLOYMENT.md).
 */
import { writeFileSync } from "node:fs";
import { CATEGORIES, baseServices } from "../src/data/catalogue";
import { LANDINGS } from "../src/data/landing";

const site = (process.env.SITE_URL || process.env.VITE_SITE_URL || "").replace(/\/$/, "");
if (!site) { console.warn("SITE_URL not set: skipping sitemap generation."); process.exit(0); }
const today = new Date().toISOString().slice(0, 10);
const urls: [string, string][] = [
  ["/", "1.0"], ["/services", "0.9"], ["/request", "0.8"], ["/track", "0.7"], ["/about", "0.5"], ["/account-recovery", "0.7"],
  ...CATEGORIES.map((c) => [`/category/${c.id}`, "0.8"] as [string, string]),
  ...LANDINGS.map((l) => [`/guides/${l.slug}`, "0.7"] as [string, string]),
  ...[...new Set(baseServices().map((s) => s.slug))].map((s) => [`/services/${s}`, "0.6"] as [string, string]),
];
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
  .map(([u, p]) => `  <url><loc>${site}${u}</loc><lastmod>${today}</lastmod><priority>${p}</priority></url>`).join("\n")}\n</urlset>\n`;
writeFileSync(new URL("../public/sitemap.xml", import.meta.url), xml);
writeFileSync(new URL("../public/robots.txt", import.meta.url),
  `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /agent\nDisallow: /account\n\nSitemap: ${site}/sitemap.xml\n`);
console.log(`sitemap.xml: ${urls.length} URLs for ${site}`);

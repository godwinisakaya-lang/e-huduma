// Pure sitemap builder (unit tested).
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function buildSitemap(site: string, cats: { id: string; updated_at?: string }[], services: { slug: string; updated_at?: string }[]): string {
  const base = site.replace(/\/$/, "");
  const day = (d?: string) => (d ? d.slice(0, 10) : new Date().toISOString().slice(0, 10));
  const u = (path: string, pr: string, mod?: string) => `  <url><loc>${esc(base + path)}</loc><lastmod>${day(mod)}</lastmod><priority>${pr}</priority></url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
    u("/", "1.0"), u("/services", "0.9"), u("/request", "0.8"), u("/track", "0.7"), u("/about", "0.5"), u("/account-recovery", "0.7"), u("/agents/apply", "0.5"),
    ...cats.map((c) => u(`/category/${encodeURIComponent(c.id)}`, "0.8", c.updated_at)),
    ...services.map((s) => u(`/services/${encodeURIComponent(s.slug)}`, "0.6", s.updated_at)),
  ].join("\n")}\n</urlset>\n`;
}

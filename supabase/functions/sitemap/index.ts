// Always-current sitemap.xml built from the live catalogue (includes services added by admins).
// Point your host's /sitemap.xml at this function (see docs/DEPLOYMENT.md).
import { adminClient, env } from "../_shared/http.ts";
import { buildSitemap } from "../_shared/sitemap.ts";

let cache: { at: number; xml: string } | null = null;
Deno.serve(async () => {
  if (!cache || Date.now() - cache.at > 60 * 60 * 1000) {
    const admin = adminClient();
    const [c, s] = await Promise.all([
      admin.from("service_categories").select("id,updated_at").eq("active", true),
      admin.from("services").select("slug,updated_at").eq("active", true).is("archived_at", null),
    ]);
    cache = { at: Date.now(), xml: buildSitemap(env("SITE_URL"), c.data ?? [], s.data ?? []) };
  }
  return new Response(cache.xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
});

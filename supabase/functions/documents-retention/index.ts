// Scheduled (daily): deletes stored files of tickets closed longer than documents.retention_days,
// except files a registered customer kept in their document vault. Protected by CRON_SECRET.
import { adminClient, env } from "../_shared/http.ts";
import { safeEqual } from "../_shared/daraja.ts";

Deno.serve(async (req) => {
  if (!safeEqual(req.headers.get("x-cron-secret") ?? "", env("CRON_SECRET"))) return new Response("Forbidden", { status: 403 });
  const admin = adminClient();
  const { data, error } = await admin.rpc("svc_documents_for_purge", { p_limit: 200 });
  if (error) return new Response(error.message, { status: 500 });
  const rows = (data ?? []) as { id: string; storage_path: string }[];
  let purged = 0, failed = 0;
  for (const r of rows) {
    const del = await admin.storage.from("ticket-documents").remove([r.storage_path]);
    // A missing object is fine (already gone); any other storage error leaves the record for the next run.
    if (del.error && !/not.?found/i.test(del.error.message)) { failed++; continue; }
    const m = await admin.rpc("svc_mark_document_purged", { p_document: r.id });
    if (m.error) failed++; else purged++;
  }
  return new Response(JSON.stringify({ due: rows.length, purged, failed }), { headers: { "Content-Type": "application/json" } });
});

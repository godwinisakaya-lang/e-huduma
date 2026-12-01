// Secure documents.
//   POST multipart/form-data { ref, file, token?, kind?, customer_visible?, save_to_vault? }  -> upload
//   GET  ?document=<uuid>&token=<tracking token?>                                            -> 60-second signed URL
// Files go to the PRIVATE "ticket-documents" bucket. The caller's identity is checked in the database first.
import { adminClient, callerClient, fail, json, preflight } from "../_shared/http.ts";
import { checkFile, safeDisplayName, sha256Hex, storagePath } from "../_shared/files.ts";

const BUCKET = "ticket-documents";

async function scan(bytes: Uint8Array): Promise<"clean" | "infected" | "unavailable"> {
  // Optional: point MALWARE_SCAN_URL at a scanner (e.g. a ClamAV REST service) that answers {"infected": boolean}.
  const url = Deno.env.get("MALWARE_SCAN_URL");
  if (!url) return "unavailable";
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/octet-stream",
    ...(Deno.env.get("MALWARE_SCAN_TOKEN") ? { Authorization: `Bearer ${Deno.env.get("MALWARE_SCAN_TOKEN")}` } : {}) }, body: bytes.slice().buffer });
  if (!r.ok) throw new Error("SCAN_FAILED");
  return (await r.json()).infected ? "infected" : "clean";
}

Deno.serve(async (req) => {
  const pre = preflight(req); if (pre) return pre;
  const caller = callerClient(req);
  const admin = adminClient();
  try {
    if (req.method === "GET") {
      const u = new URL(req.url);
      const doc = u.searchParams.get("document") ?? "";
      const token = req.headers.get("x-tracking-token") || u.searchParams.get("token") || null;
      if (!/^[0-9a-f-]{36}$/.test(doc)) return json(req, { error: "INVALID_REQUEST" }, 400);
      const auth = await caller.rpc("authorize_document_download", { p_document: doc, p_tracking_token: token });
      if (auth.error) return fail(req, auth.error);
      const d = auth.data as { storage_path: string; name: string };
      const signed = await admin.storage.from(BUCKET).createSignedUrl(d.storage_path, 60, { download: d.name });
      if (signed.error) return json(req, { error: "NOT_AVAILABLE" }, 404);
      return json(req, { url: signed.data.signedUrl, expires_in: 60 });
    }
    if (req.method !== "POST") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);

    const form = await req.formData();
    const ref = String(form.get("ref") ?? "");
    const token = (form.get("token") as string) || req.headers.get("x-tracking-token") || null;
    const file = form.get("file");
    if (!ref || !(file instanceof File)) return json(req, { error: "INVALID_REQUEST" }, 400);

    const auth = await caller.rpc("authorize_ticket_upload", { p_ref: ref, p_tracking_token: token });
    if (auth.error) return fail(req, auth.error);
    const who = auth.data as { ticket_id: string; customer_id: string; actor: "staff" | "customer" | "guest"; actor_id: string | null };

    const { data: maxMb } = await admin.from("system_settings").select("value").eq("key", "documents.max_upload_mb").single();
    const max = Math.min(Number(maxMb?.value ?? 10), 25) * 1024 * 1024;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = checkFile(bytes, file.type, max);
    if (!check.ok) return json(req, { error: check.error }, 400);
    if ((await scan(bytes)) === "infected") return json(req, { error: "MALWARE_DETECTED" }, 400);

    const kind = who.actor === "staff" && form.get("kind") === "deliverable" ? "deliverable" : "customer_upload";
    const visible = who.actor !== "staff" || form.get("customer_visible") !== "false";
    const path = storagePath(who.ticket_id, check.mime);
    const up = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: check.mime, upsert: false });
    if (up.error) return json(req, { error: "UPLOAD_FAILED" }, 500);

    const reg = await admin.rpc("svc_register_document", {
      p_ticket: who.ticket_id, p_customer: who.customer_id, p_kind: kind, p_actor_type: who.actor, p_actor: who.actor_id,
      p_path: path, p_name: safeDisplayName(file.name, check.mime), p_mime: check.mime, p_size: bytes.length,
      p_sha256: await sha256Hex(bytes), p_customer_visible: visible, p_label: (form.get("label") as string)?.slice(0, 120) || null,
    });
    if (reg.error) { await admin.storage.from(BUCKET).remove([path]); return fail(req, reg.error); }

    // Registered customers may keep a copy in their vault (explicit opt-in per upload).
    if (who.actor === "customer" && form.get("save_to_vault") === "true") {
      await caller.rpc("save_to_vault", { p_document: reg.data, p_label: (form.get("label") as string) || file.name });
    }
    return json(req, { ok: true, document_id: reg.data });
  } catch (e) { return fail(req, e); }
});

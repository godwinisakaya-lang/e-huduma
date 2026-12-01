// POST { messages: [{role, content}] } -> { reply }
// English/Kiswahili assistant grounded in the live service catalogue. Uses the Anthropic Messages API.
// Rate limited per IP. Conversations are not stored.
import { adminClient, env, fail, json, preflight } from "../_shared/http.ts";
import { buildKnowledge, containsSecret, sanitiseHistory, systemPrompt } from "../_shared/assistant.ts";

let cache: { at: number; kb: string } | null = null;

async function knowledge(): Promise<string> {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return cache.kb;
  const admin = adminClient();
  const [cats, svcs, settings] = await Promise.all([
    admin.from("service_categories").select("id,name,blurb").eq("active", true).order("sort_order"),
    admin.from("services").select("slug,name,category_id,ehuduma_fee,ehuduma_fee_note,official_fee,official_fee_note,handling_time,requirements_summary,availability,description")
      .eq("active", true).is("archived_at", null).order("sort_order"),
    admin.from("system_settings").select("key,value").in("key", ["contact.phone_display", "contact.whatsapp", "business.operating_hours"]),
  ]);
  const s = Object.fromEntries((settings.data ?? []).map((x: any) => [x.key, x.value]));
  const kb = buildKnowledge(cats.data ?? [], svcs.data ?? [], [], {
    phone: s["contact.phone_display"] ?? "", whatsapp: s["contact.whatsapp"] ?? "", hours: s["business.operating_hours"] ?? "",
  });
  cache = { at: Date.now(), kb };
  return kb;
}

Deno.serve(async (req) => {
  const pre = preflight(req); if (pre) return pre;
  if (req.method !== "POST") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
    const rl = await adminClient().rpc("svc_rate_limit", { p_key: `assistant:${ip}`, p_max: 30, p_window_seconds: 3600 });
    if (rl.error) return fail(req, rl.error);

    const body = await req.json().catch(() => ({}));
    const messages = sanitiseHistory(body.messages);
    if (!messages.length || messages[messages.length - 1].role !== "user") return json(req, { error: "INVALID_REQUEST" }, 400);
    const last = (body.messages as any[])?.at(-1)?.content ?? "";
    const warn = typeof last === "string" && containsSecret(last);

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: Deno.env.get("ASSISTANT_MODEL") || "claude-haiku-5-5",
        max_tokens: 600,
        system: systemPrompt(await knowledge()),
        messages,
      }),
    });
    if (!r.ok) { console.error("assistant upstream", r.status); return json(req, { error: "ASSISTANT_UNAVAILABLE" }, 503); }
    const out = await r.json();
    const reply = (out.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n").trim();
    return json(req, {
      reply: (warn ? "For your safety, I removed what looked like a password or code from your message. Never share it with anyone, and change it if you already have.\n\n" : "") + reply,
    });
  } catch (e) { return fail(req, e); }
});

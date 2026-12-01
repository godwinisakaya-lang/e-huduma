// Scheduled (every minute): sends queued notifications by SMS (Africa's Talking), email (Resend) and
// WhatsApp (Meta WhatsApp Business Cloud API, approved templates only). Failures retry with back-off.
// Protected by CRON_SECRET.
import { adminClient, env } from "../_shared/http.ts";
import { safeEqual } from "../_shared/daraja.ts";
import { render, smsText } from "../_shared/templates.ts";

type Result = { ok: boolean; provider: string; response?: unknown; error?: string; id?: string; skipped?: boolean };

async function sendSms(to: string, text: string): Promise<Result> {
  const user = Deno.env.get("AT_USERNAME"), key = Deno.env.get("AT_API_KEY");
  if (!user || !key) return { ok: false, provider: "africastalking", error: "SMS provider not configured (AT_USERNAME, AT_API_KEY)" };
  const host = user === "sandbox" ? "https://api.sandbox.africastalking.com" : "https://api.africastalking.com";
  const form = new URLSearchParams({ username: user, to: "+" + to, message: text });
  const sender = Deno.env.get("AT_SENDER_ID"); if (sender) form.set("from", sender);
  const r = await fetch(`${host}/version1/messaging`, {
    method: "POST", headers: { apiKey: key, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" }, body: form,
  });
  const body = await r.json().catch(() => ({}));
  const rec = body?.SMSMessageData?.Recipients?.[0];
  const ok = r.ok && rec && (rec.status === "Success" || rec.statusCode === 101 || rec.statusCode === 100);
  return { ok: !!ok, provider: "africastalking", response: { status: rec?.status, cost: rec?.cost }, id: rec?.messageId, error: ok ? undefined : (rec?.status ?? `HTTP ${r.status}`) };
}

async function sendEmail(to: string, subject: string, text: string): Promise<Result> {
  const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("EMAIL_FROM");
  if (!key || !from) return { ok: false, provider: "resend", error: "Email provider not configured (RESEND_API_KEY, EMAIL_FROM)" };
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok, provider: "resend", id: body?.id, response: r.ok ? { id: body?.id } : body, error: r.ok ? undefined : (body?.message ?? `HTTP ${r.status}`) };
}

async function sendWhatsApp(to: string, template: string, params: string[], lang: string): Promise<Result> {
  const token = Deno.env.get("WHATSAPP_TOKEN"), phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneId) return { ok: false, provider: "whatsapp_cloud", error: "WhatsApp not configured (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID)" };
  if (!template) return { ok: true, skipped: true, provider: "whatsapp_cloud", error: "No approved template for this message" };
  const r = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template",
      template: { name: template, language: { code: lang === "sw" ? "sw" : (Deno.env.get("WHATSAPP_TEMPLATE_LANG") ?? "en") },
                  components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] } }),
  });
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok, provider: "whatsapp_cloud", id: body?.messages?.[0]?.id, response: r.ok ? { id: body?.messages?.[0]?.id } : body?.error, error: r.ok ? undefined : (body?.error?.message ?? `HTTP ${r.status}`) };
}

Deno.serve(async (req) => {
  if (!safeEqual(req.headers.get("x-cron-secret") ?? "", env("CRON_SECRET"))) return new Response("Forbidden", { status: 403 });
  const admin = adminClient();
  const site = env("SITE_URL");
  const { data: batch, error } = await admin.rpc("svc_claim_notifications", { p_limit: 25 });
  if (error) return new Response(error.message, { status: 500 });
  const summary = { sent: 0, failed: 0, skipped: 0 };
  for (const n of (batch ?? []) as any[]) {
    let res: Result;
    try {
      const msg = render(n.template, n.payload ?? {}, site);
      if (n.channel === "sms") res = await sendSms(n.recipient, smsText(msg));
      else if (n.channel === "email") res = await sendEmail(n.recipient, msg.subject, msg.text);
      else if (n.channel === "whatsapp") res = await sendWhatsApp(n.recipient, msg.whatsappTemplate, msg.whatsappParams, String(n.payload?.lang ?? "en"));
      else res = { ok: true, skipped: true, provider: "none" };
    } catch (e) { res = { ok: false, provider: n.channel, error: (e as Error).message }; }
    await admin.rpc("svc_complete_notification", {
      p_id: n.id, p_ok: res.ok, p_provider: res.provider, p_response: res.response ?? null, p_error: res.error ?? null,
      p_provider_id: res.id ?? null, p_skipped: !!res.skipped,
    });
    if (res.skipped) summary.skipped++; else if (res.ok) summary.sent++; else summary.failed++;
  }
  return new Response(JSON.stringify(summary), { headers: { "Content-Type": "application/json" } });
});

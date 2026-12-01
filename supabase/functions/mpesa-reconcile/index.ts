// Scheduled (every 5 minutes): confirms STK payments whose callback never arrived or could not be verified,
// using the Daraja STK Push Query API. Protected by CRON_SECRET.
import { adminClient, env } from "../_shared/http.ts";
import { basicAuth, darajaBase, darajaTimestamp, safeEqual, stkPassword, type DarajaEnv } from "../_shared/daraja.ts";

Deno.serve(async (req) => {
  if (!safeEqual(req.headers.get("x-cron-secret") ?? "", env("CRON_SECRET"))) return new Response("Forbidden", { status: 403 });
  const admin = adminClient();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const before = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  const { data: pending, error } = await admin.from("payment_transactions")
    .select("checkout_request_id, amount, phone").eq("status", "initiated").gte("created_at", since).lte("created_at", before).limit(50);
  if (error) return new Response(error.message, { status: 500 });

  const base = darajaBase((env("MPESA_ENV", false) || "sandbox") as DarajaEnv);
  const t = await fetch(`${base}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: basicAuth(env("MPESA_CONSUMER_KEY"), env("MPESA_CONSUMER_SECRET")) },
  });
  if (!t.ok) return new Response("auth failed", { status: 502 });
  const { access_token } = await t.json();
  const results: Record<string, string> = {};
  for (const tx of pending ?? []) {
    const ts = darajaTimestamp();
    const r = await fetch(`${base}/mpesa/stkpushquery/v1/query`, {
      method: "POST", headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ BusinessShortCode: env("MPESA_SHORTCODE"), Password: stkPassword(env("MPESA_SHORTCODE"), env("MPESA_PASSKEY"), ts),
                             Timestamp: ts, CheckoutRequestID: tx.checkout_request_id }),
    });
    const b = await r.json().catch(() => ({}));
    if (b.ResultCode === undefined) { results[tx.checkout_request_id] = "still_processing"; continue; }
    const code = Number(b.ResultCode);
    const { data } = await admin.rpc("svc_record_mpesa_result", {
      p_checkout: tx.checkout_request_id, p_result_code: code, p_result_desc: String(b.ResultDesc ?? ""),
      p_receipt: null, p_amount: tx.amount, p_phone: tx.phone, p_tx_date: null, p_raw: { stkQuery: b }, p_verified: code === 0,
    });
    results[tx.checkout_request_id] = String(data);
  }
  return new Response(JSON.stringify({ checked: (pending ?? []).length, results }), { headers: { "Content-Type": "application/json" } });
});

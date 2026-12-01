// Daraja STK callback receiver. Deploy with --no-verify-jwt (Safaricom does not send a Supabase JWT).
// Security: (1) secret token in the callback URL, (2) every success is re-checked with the STK Push Query API
// before money is accepted, (3) the database function is idempotent (duplicate callbacks are ignored).
import { adminClient, env } from "../_shared/http.ts";
import { basicAuth, darajaBase, darajaTimestamp, parseStkCallback, safeEqual, stkPassword, type DarajaEnv } from "../_shared/daraja.ts";

const ack = () => new Response(JSON.stringify({ ResultCode: 0, ResultDesc: "Accepted" }), { headers: { "Content-Type": "application/json" } });

async function confirmWithQuery(checkoutRequestId: string): Promise<boolean> {
  const base = darajaBase((env("MPESA_ENV", false) || "sandbox") as DarajaEnv);
  const t = await fetch(`${base}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: basicAuth(env("MPESA_CONSUMER_KEY"), env("MPESA_CONSUMER_SECRET")) },
  });
  if (!t.ok) return false;
  const { access_token } = await t.json();
  const ts = darajaTimestamp();
  const r = await fetch(`${base}/mpesa/stkpushquery/v1/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ BusinessShortCode: env("MPESA_SHORTCODE"), Password: stkPassword(env("MPESA_SHORTCODE"), env("MPESA_PASSKEY"), ts),
                           Timestamp: ts, CheckoutRequestID: checkoutRequestId }),
  });
  if (!r.ok) return false;
  const b = await r.json();
  return String(b.ResultCode) === "0";
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const token = new URL(req.url).searchParams.get("token") ?? "";
  if (!safeEqual(token, env("MPESA_CALLBACK_TOKEN"))) return new Response("Forbidden", { status: 403 });

  let cb;
  try { cb = parseStkCallback(await req.json()); } catch { return ack(); }   // malformed: acknowledge, ignore

  const admin = adminClient();
  let verified = false;
  if (cb.resultCode === 0) {
    // Retry the query a few times: Daraja can briefly report "still processing".
    for (let i = 0; i < 3 && !verified; i++) {
      try { verified = await confirmWithQuery(cb.checkoutRequestId); } catch { /* retry */ }
      if (!verified) await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
    if (!verified) {
      // Leave the transaction 'initiated' so reconciliation (mpesa-reconcile) can confirm it later.
      console.error("payment not yet verifiable", cb.checkoutRequestId);
      return ack();
    }
  }
  const { error } = await admin.rpc("svc_record_mpesa_result", {
    p_checkout: cb.checkoutRequestId, p_result_code: cb.resultCode, p_result_desc: cb.resultDesc, p_receipt: cb.receipt,
    p_amount: cb.amount, p_phone: cb.phone, p_tx_date: cb.transactionDate, p_raw: { stkCallback: { ...cb } }, p_verified: verified,
  });
  if (error) console.error("record failed", error.message);
  return ack();
});

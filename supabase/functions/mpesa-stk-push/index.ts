// POST { ref, phone, token? }  -> starts an M-Pesa STK Push for the EHUDUMA assistance fee on a ticket.
// The caller must own the ticket (signed-in customer) or hold a valid tracking session token (guest).
// The amount is read from the database; the browser cannot choose it.
import { adminClient, callerClient, env, fail, json, preflight } from "../_shared/http.ts";
import { basicAuth, buildStkPayload, darajaBase, darajaTimestamp, toMsisdn, type DarajaEnv } from "../_shared/daraja.ts";

async function oauthToken(base: string) {
  const r = await fetch(`${base}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: basicAuth(env("MPESA_CONSUMER_KEY"), env("MPESA_CONSUMER_SECRET")) },
  });
  if (!r.ok) throw new Error("MPESA_AUTH_FAILED");
  return (await r.json()).access_token as string;
}

Deno.serve(async (req) => {
  const pre = preflight(req); if (pre) return pre;
  if (req.method !== "POST") return json(req, { error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const { ref, phone, token } = await req.json();
    if (typeof ref !== "string" || typeof phone !== "string") return json(req, { error: "INVALID_REQUEST" }, 400);
    const msisdn = toMsisdn(phone);
    if (!msisdn) return json(req, { error: "INVALID_MPESA_PHONE" }, 400);

    const admin = adminClient();
    const { data: enabled } = await admin.from("system_settings").select("value").eq("key", "payments.mpesa_enabled").single();
    if (enabled?.value !== true) return json(req, { error: "PAYMENTS_DISABLED" }, 503);

    // Ownership check with the caller's own identity.
    const caller = callerClient(req);
    const view = token
      ? await caller.rpc("get_tracked_ticket", { p_token: token })
      : await caller.rpc("get_my_ticket", { p_ref: ref });
    if (view.error || !view.data || (view.data as any).ref !== ref.toUpperCase()) return json(req, { error: "FORBIDDEN" }, 403);

    const prep = await admin.rpc("svc_prepare_payment", { p_ticket_ref: ref, p_phone: msisdn });
    if (prep.error) return fail(req, prep.error);
    const p = prep.data as { payment_id: string; amount: number; ticket_ref: string };

    const base = darajaBase((env("MPESA_ENV", false) || "sandbox") as DarajaEnv);
    const payload = buildStkPayload(
      { shortcode: env("MPESA_SHORTCODE"), passkey: env("MPESA_PASSKEY"),
        callbackUrl: `${env("SUPABASE_URL")}/functions/v1/mpesa-callback?token=${encodeURIComponent(env("MPESA_CALLBACK_TOKEN"))}`,
        type: (env("MPESA_TRANSACTION_TYPE", false) || "paybill") as "paybill" | "till", tillNumber: env("MPESA_TILL_NUMBER", false) },
      { amount: Number(p.amount), msisdn, ticketRef: p.ticket_ref, timestamp: darajaTimestamp() });

    const access = await oauthToken(base);
    const r = await fetch(`${base}/mpesa/stkpush/v1/processrequest`, {
      method: "POST", headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const body = await r.json().catch(() => ({}));
    const ok = r.ok && String(body.ResponseCode) === "0";
    const { Password: _omit, ...logged } = payload;   // never store the password
    await admin.rpc("svc_record_stk_request", {
      p_payment: p.payment_id, p_merchant: body.MerchantRequestID ?? null, p_checkout: body.CheckoutRequestID ?? null,
      p_phone: msisdn, p_amount: p.amount, p_raw: { request: logged, response: body }, p_ok: ok,
      p_desc: body.ResponseDescription ?? body.errorMessage ?? `HTTP ${r.status}`,
    });
    if (!ok) return json(req, { error: "STK_REJECTED", message: "M-Pesa could not start the payment. Please try again." }, 502);
    return json(req, { ok: true, checkout_request_id: body.CheckoutRequestID, amount: p.amount,
                       message: body.CustomerMessage ?? "Check your phone and enter your M-Pesa PIN to pay." });
  } catch (e) { return fail(req, e); }
});

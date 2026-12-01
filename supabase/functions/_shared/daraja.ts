// Pure helpers for Safaricom Daraja (M-Pesa Express / STK Push). No I/O here, so they are unit tested.

export type DarajaEnv = "sandbox" | "production";
export const darajaBase = (env: DarajaEnv) =>
  env === "production" ? "https://api.safaricom.co.ke" : "https://sandbox.safaricom.co.ke";

/** Daraja timestamps are YYYYMMDDHHmmss in East Africa Time (UTC+3, no daylight saving). */
export function darajaTimestamp(now: Date = new Date()): string {
  const eat = new Date(now.getTime() + 3 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${eat.getUTCFullYear()}${p(eat.getUTCMonth() + 1)}${p(eat.getUTCDate())}${p(eat.getUTCHours())}${p(eat.getUTCMinutes())}${p(eat.getUTCSeconds())}`;
}

const b64 = (s: string) => btoa(s);
export const stkPassword = (shortcode: string, passkey: string, timestamp: string) => b64(shortcode + passkey + timestamp);
export const basicAuth = (key: string, secret: string) => "Basic " + b64(`${key}:${secret}`);

/** Kenyan numbers only: 07XXXXXXXX, 01XXXXXXXX, +2547..., 2541... -> 2547XXXXXXXX */
export function toMsisdn(phone: string): string | null {
  const d = phone.replace(/\D/g, "");
  const n = /^0[17]\d{8}$/.test(d) ? "254" + d.slice(1) : d;
  return /^254[17]\d{8}$/.test(n) ? n : null;
}

/** AccountReference is limited to 12 characters: EHD-2026-000123 -> EHD26000123 */
export function accountReference(ticketRef: string): string {
  const m = /^([A-Z]{2,6})-(\d{4})-(\d+)$/.exec(ticketRef);
  if (!m) return ticketRef.replace(/[^A-Z0-9]/gi, "").slice(0, 12);
  return (m[1] + m[2].slice(2) + m[3]).slice(0, 12);
}

export interface StkConfig {
  shortcode: string; passkey: string; callbackUrl: string;
  type: "paybill" | "till"; tillNumber?: string;
}
export function buildStkPayload(cfg: StkConfig, args: { amount: number; msisdn: string; ticketRef: string; timestamp: string }) {
  if (!Number.isFinite(args.amount) || args.amount < 1) throw new Error("INVALID_AMOUNT");
  return {
    BusinessShortCode: cfg.shortcode,
    Password: stkPassword(cfg.shortcode, cfg.passkey, args.timestamp),
    Timestamp: args.timestamp,
    TransactionType: cfg.type === "till" ? "CustomerBuyGoodsOnline" : "CustomerPayBillOnline",
    Amount: Math.ceil(args.amount),               // M-Pesa only accepts whole shillings
    PartyA: args.msisdn,
    PartyB: cfg.type === "till" ? (cfg.tillNumber || cfg.shortcode) : cfg.shortcode,
    PhoneNumber: args.msisdn,
    CallBackURL: cfg.callbackUrl,
    AccountReference: accountReference(args.ticketRef),
    TransactionDesc: "EHUDUMA fee",               // max 13 characters
  };
}

export interface ParsedCallback {
  merchantRequestId: string; checkoutRequestId: string; resultCode: number; resultDesc: string;
  amount: number | null; receipt: string | null; phone: string | null; transactionDate: string | null;
}

/** Parses Daraja's STK callback body. Throws on anything that is not the documented shape. */
export function parseStkCallback(body: unknown): ParsedCallback {
  const cb = (body as any)?.Body?.stkCallback;
  if (!cb || typeof cb.CheckoutRequestID !== "string" || cb.ResultCode === undefined) throw new Error("INVALID_CALLBACK");
  const items: { Name: string; Value?: unknown }[] = Array.isArray(cb.CallbackMetadata?.Item) ? cb.CallbackMetadata.Item : [];
  const get = (n: string) => items.find((i) => i.Name === n)?.Value;
  const rawDate = get("TransactionDate");
  let transactionDate: string | null = null;
  if (rawDate !== undefined && /^\d{14}$/.test(String(rawDate))) {
    const s = String(rawDate);
    // Daraja reports EAT local time.
    transactionDate = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}+03:00`;
  }
  const amount = get("Amount");
  const receipt = get("MpesaReceiptNumber");
  const phone = get("PhoneNumber");
  return {
    merchantRequestId: String(cb.MerchantRequestID ?? ""),
    checkoutRequestId: cb.CheckoutRequestID,
    resultCode: Number(cb.ResultCode),
    resultDesc: String(cb.ResultDesc ?? "").slice(0, 300),
    amount: amount === undefined ? null : Number(amount),
    receipt: receipt === undefined ? null : String(receipt).replace(/[^A-Z0-9]/gi, "").slice(0, 20),
    phone: phone === undefined ? null : String(phone).replace(/\D/g, ""),
    transactionDate,
  };
}

/** Constant-time string comparison for callback tokens. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

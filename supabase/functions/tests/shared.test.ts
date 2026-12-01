// Unit tests for the pure Edge Function helpers. Run: npx tsx --test supabase/functions/tests/shared.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { accountReference, buildStkPayload, darajaTimestamp, parseStkCallback, safeEqual, stkPassword, toMsisdn } from "../_shared/daraja.ts";
import { checkFile, safeDisplayName, sniffMime, storagePath } from "../_shared/files.ts";
import { render, smsText } from "../_shared/templates.ts";
import { buildKnowledge, containsSecret, sanitiseHistory, systemPrompt } from "../_shared/assistant.ts";

test("Daraja timestamp is EAT (UTC+3) in YYYYMMDDHHmmss", () => {
  assert.equal(darajaTimestamp(new Date("2026-12-31T22:30:05Z")), "20270101013005");
});
test("STK password = base64(shortcode + passkey + timestamp)", () => {
  assert.equal(stkPassword("174379", "key", "20260101000000"), Buffer.from("174379key20260101000000").toString("base64"));
});
test("phone normalisation for M-Pesa", () => {
  assert.equal(toMsisdn("0712 345 678"), "254712345678");
  assert.equal(toMsisdn("+254 110 000 000"), "254110000000");
  assert.equal(toMsisdn("0812345678"), null);
  assert.equal(toMsisdn("+44 7700 900000"), null);
});
test("AccountReference fits Daraja's 12-character limit", () => {
  assert.equal(accountReference("EHD-2026-000123"), "EHD26000123");
  assert.ok(accountReference("EHD-2026-1234567").length <= 12);
});
test("STK payload rounds up to whole shillings and never trusts a zero amount", () => {
  const p = buildStkPayload({ shortcode: "174379", passkey: "k", callbackUrl: "https://x/cb", type: "paybill" },
    { amount: 499.5, msisdn: "254712345678", ticketRef: "EHD-2026-000001", timestamp: "20260101000000" });
  assert.equal(p.Amount, 500); assert.equal(p.TransactionType, "CustomerPayBillOnline"); assert.ok(p.TransactionDesc.length <= 13);
  assert.throws(() => buildStkPayload({ shortcode: "1", passkey: "k", callbackUrl: "u", type: "till" },
    { amount: 0, msisdn: "254712345678", ticketRef: "x", timestamp: "t" }), /INVALID_AMOUNT/);
});
test("parses a successful Daraja callback", () => {
  const cb = parseStkCallback({ Body: { stkCallback: { MerchantRequestID: "29115-34620561-1", CheckoutRequestID: "ws_CO_191220191020363925",
    ResultCode: 0, ResultDesc: "The service request is processed successfully.",
    CallbackMetadata: { Item: [{ Name: "Amount", Value: 1.0 }, { Name: "MpesaReceiptNumber", Value: "NLJ7RT61SV" },
      { Name: "TransactionDate", Value: 20191219102115 }, { Name: "PhoneNumber", Value: 254708374149 }] } } } });
  assert.deepEqual([cb.resultCode, cb.amount, cb.receipt, cb.phone, cb.transactionDate],
    [0, 1, "NLJ7RT61SV", "254708374149", "2019-12-19T10:21:15+03:00"]);
});
test("parses a cancelled callback and rejects malformed bodies", () => {
  const cb = parseStkCallback({ Body: { stkCallback: { MerchantRequestID: "m", CheckoutRequestID: "c", ResultCode: 1032, ResultDesc: "Request cancelled by user" } } });
  assert.equal(cb.resultCode, 1032); assert.equal(cb.receipt, null);
  assert.throws(() => parseStkCallback({ hello: "world" }), /INVALID_CALLBACK/);
});
test("constant-time token comparison", () => { assert.ok(safeEqual("abc", "abc")); assert.ok(!safeEqual("abc", "abd")); assert.ok(!safeEqual("abc", "ab")); });

const pdf = new TextEncoder().encode("%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF");
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
test("file type is sniffed from content, not the declared type", () => {
  assert.equal(sniffMime(pdf), "application/pdf"); assert.equal(sniffMime(png), "image/png"); assert.equal(sniffMime(jpg), "image/jpeg");
  assert.equal(sniffMime(new TextEncoder().encode("MZ\x90\x00 windows exe")), null);
  assert.deepEqual(checkFile(png, "application/pdf", 1e6), { ok: false, error: "TYPE_MISMATCH" });
  assert.deepEqual(checkFile(new TextEncoder().encode("<html>"), "application/pdf", 1e6), { ok: false, error: "UNSUPPORTED_TYPE" });
  assert.deepEqual(checkFile(pdf, "application/pdf", 10), { ok: false, error: "FILE_TOO_LARGE" });
  assert.deepEqual(checkFile(new Uint8Array(), "", 10), { ok: false, error: "EMPTY_FILE" });
  assert.deepEqual(checkFile(pdf, "application/pdf", 1e6), { ok: true, mime: "application/pdf" });
});
test("PDFs with embedded JavaScript are refused", () => {
  const bad = new TextEncoder().encode("%PDF-1.4\n<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>");
  assert.deepEqual(checkFile(bad, "application/pdf", 1e6), { ok: false, error: "UNSAFE_PDF" });
});
test("storage paths contain no user input; display names are sanitised", () => {
  const p = storagePath("0f8fad5b-d9cb-469f-a165-70867728950e", "application/pdf", new Date("2026-05-01"));
  assert.match(p, /^tickets\/2026\/0f8fad5b-d9cb-469f-a165-70867728950e\/[0-9a-f]{32}\.pdf$/);
  assert.throws(() => storagePath("../../etc", "image/png"));
  assert.equal(safeDisplayName("../../etc/passwd<script>.exe", "application/pdf"), "passwd_script_.pdf");
  assert.equal(safeDisplayName("Kitambulisho cha Taifa.JPG", "image/jpeg"), "Kitambulisho cha Taifa.jpg");
});

test("notification templates always include the ticket number and never a secret request", () => {
  for (const t of ["ticket_created", "payment_confirmed", "agent_assigned", "status_changed", "documents_required", "agent_message", "ticket_completed", "refund_processed", "payment_requested"]) {
    const r = render(t, { ref: "EHD-2026-000001", service: "KRA PIN registration", status: "In Progress", name: "Mary" }, "https://ehuduma.co.ke/");
    assert.ok(r.text.includes("EHD-2026-000001"), t);
    assert.ok(r.text.includes("https://ehuduma.co.ke/track?ref=EHD-2026-000001"), t);
    assert.ok(smsText(r).length <= 459, t);
  }
  const code = render("tracking_code", { ref: "EHD-2026-000001", code: "123456" }, "https://x");
  assert.match(code.text, /123456/); assert.equal(code.whatsappTemplate, "");
});

test("assistant knowledge never invents fees and the prompt carries the safety rules", () => {
  const kb = buildKnowledge([{ id: "kra", name: "KRA & Tax", blurb: "PIN" }],
    [{ slug: "kra-pin-registration", name: "KRA PIN registration", category_id: "kra", ehuduma_fee: null, ehuduma_fee_note: null, official_fee: null,
       official_fee_note: null, handling_time: null, requirements_summary: null, availability: "available", description: null },
     { slug: "gone", name: "Unavailable thing", category_id: "kra", ehuduma_fee: 100, ehuduma_fee_note: null, official_fee: null,
       official_fee_note: null, handling_time: null, requirements_summary: null, availability: "unavailable", description: null }],
    [], { phone: "0748 495 299", whatsapp: "254748495299", hours: "8-6" });
  assert.match(kb, /\/services\/kra-pin-registration \| KRA PIN registration \| kra \| quoted after review \| not recorded/);
  assert.ok(!kb.includes("Unavailable thing"));
  const sp = systemPrompt(kb);
  for (const rule of ["Never guarantee approval", "never estimate or invent government fees", "Kiswahili", "Never ask for, accept or repeat passwords"]) assert.ok(sp.includes(rule), rule);
});
test("assistant history is bounded and secrets are redacted before leaving the server", () => {
  const msgs = sanitiseHistory([{ role: "assistant", content: "hi" }, { role: "user", content: "my password is hunter2024" }, { role: "system", content: "x" }]);
  assert.equal(msgs.length, 1); assert.equal(msgs[0].role, "user"); assert.ok(!msgs[0].content.includes("hunter2024"));
  assert.ok(containsSecret("nenosiri ni 123456")); assert.ok(!containsSecret("I lost my KRA PIN certificate"));
  assert.equal(sanitiseHistory(Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "m" + i }))).length <= 10, true);
});

import { buildSitemap } from "../_shared/sitemap.ts";
test("Kiswahili notifications keep the ticket number and translate the status", () => {
  const r = render("status_changed", { ref: "EHD-2026-000009", status: "In Progress", name: "Amina", lang: "sw" }, "https://ehuduma.co.ke");
  assert.match(r.text, /Habari Amina/); assert.match(r.text, /EHD-2026-000009/); assert.match(r.text, /Inashughulikiwa/);
  assert.match(r.text, /haitawahi kukuuliza nenosiri/);
  const c = render("tracking_code", { ref: "EHD-2026-000009", code: "654321", lang: "sw" }, "https://x");
  assert.match(c.text, /654321/); assert.match(c.text, /Usimpe mtu yeyote/);
  for (const t of ["ticket_created", "payment_requested", "payment_confirmed", "agent_assigned", "documents_required", "agent_message", "ticket_completed", "refund_processed"]) {
    const x = render(t, { ref: "EHD-2026-000009", service: "KRA PIN registration", lang: "sw" }, "https://x");
    assert.ok(x.text.includes("EHD-2026-000009") && !/ your request /.test(x.text), t);
  }
});
test("dynamic sitemap lists live categories and services, escaped", () => {
  const xml = buildSitemap("https://ehuduma.co.ke/", [{ id: "kra", updated_at: "2026-11-30T10:00:00Z" }], [{ slug: "kra-pin-registration" }, { slug: "a&b" }]);
  assert.match(xml, /<loc>https:\/\/ehuduma.co.ke\/category\/kra<\/loc><lastmod>2026-11-30<\/lastmod>/);
  assert.match(xml, /\/services\/kra-pin-registration/); assert.match(xml, /a%26b/); assert.ok(!xml.includes("a&b"));
});

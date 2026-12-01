import { useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { api, kes, when, type ReviewInput } from "../../lib/api";
import { ApiError } from "../../lib/db";
import type { CustomerTicket, Status, TicketDocument, TicketMessage, TimelineEntry, Tone } from "../../lib/types";
import { tr } from "../../lib/i18n";

const TONE_OF: Record<string, Tone> = {
  "Submitted": "neutral", "Awaiting Payment": "action", "Awaiting Customer Information": "action", "Completed": "done",
  "Rejected": "stopped", "Cancelled": "stopped", "Refunded": "stopped",
};
export const toneOf = (s: string): Tone => TONE_OF[s] ?? "progress";

/** Translates the system-generated activity comments (they contain names, amounts or file names). */
const SYSTEM: [RegExp, string, string[]][] = [
  [/^Agent (.+) is handling your request\.$/, "Agent {name} is handling your request.", ["name"]],
  [/^Document uploaded: (.+)$/, "Document uploaded: {name}", ["name"]],
  [/^Completed document available: (.+)$/, "Completed document available: {name}", ["name"]],
  [/^Document attached from vault: (.+)$/, "Document attached from vault: {name}", ["name"]],
  [/^Payment of KSh ([\d,.]+) received\. Receipt (.+)\.$/, "Payment of KSh {amount} received. Receipt {receipt}.", ["amount", "receipt"]],
  [/^Refund of KSh ([\d,.]+) processed\.$/, "Refund of KSh {amount} processed.", ["amount"]],
];
export function localiseComment(text: string): string {
  for (const [re, key, names] of SYSTEM) {
    const m = re.exec(text);
    if (m) return tr(key, Object.fromEntries(names.map((n, i) => [n, m[i + 1]])));
  }
  const fee = /^EHUDUMA assistance fee: KSh ([\d,.]+)(?:\. (.*?))?\. Official government fees, if any, are separate\.$/.exec(text);
  if (fee) return [tr("EHUDUMA assistance fee: KSh {amount}.", { amount: fee[1] }), fee[2] ? fee[2] + "." : "", tr("Official government fees, if any, are separate.")].filter(Boolean).join(" ");
  return tr(text);
}

export function StatusBadge({ status, tone }: { status: Status | string; tone?: Tone }) {
  return <span className={`pill tone-${tone ?? toneOf(status)}`}>{tr(status)}</span>;
}

const PATH: Status[] = ["Submitted", "Under Review", "Assigned", "In Progress", "Completed"];
const RANK: Record<string, number> = {
  "Submitted": 0, "Awaiting Payment": 0, "Payment Confirmed": 1, "Under Review": 1, "Awaiting Customer Information": 1, "Escalated": 1,
  "Assigned": 2, "In Progress": 3, "Submitted to Relevant Authority": 3, "Awaiting External Authority": 3, "Completed": 4,
};
/** Simple five-step progress bar; closed-without-completion statuses show no bar. */
export function ProgressBar({ status }: { status: Status }) {
  const r = RANK[status];
  if (r === undefined) return null;
  return (
    <div className="steps-bar" role="img" aria-label={`Progress: step ${r + 1} of ${PATH.length}`}>
      {PATH.map((p, i) => <span key={p} className={i < r ? "on" : i === r ? (status === "Completed" ? "on" : "now") : ""} />)}
    </div>
  );
}

export function Timeline({ items }: { items: TimelineEntry[] }) {
  if (!items.length) return <p className="muted">{tr("No updates yet.")}</p>;
  return (
    <ol className="timeline">
      {[...items].reverse().map((t, i) => (
        <li key={i} className={t.to && toneOf(t.to) === "action" ? "action" : ""}>
          <b>{tr(t.type === "status_change" || t.type === "created" || t.type === "migrated" ? t.to ?? "" : t.type === "payment" ? "Payment" : t.type === "document" ? "Document" : t.type === "refund" ? "Refund" : "Update")}</b>
          {t.comment && <div>{localiseComment(t.comment)}</div>}
          <small>{when(t.at)} · {tr(t.by)}</small>
        </li>
      ))}
    </ol>
  );
}

export function Field({ id, label, children, error, hint }: { id: string; label: string; children: ReactNode; error?: string; hint?: string }) {
  return <div><label htmlFor={id}>{label}</label>{children}{hint && <div className="muted">{hint}</div>}{error && <div className="err" role="alert">{error}</div>}</div>;
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
  return <p className="err" role="alert" style={{ fontSize: 14 }}>{msg}</p>;
}

export function Documents({ docs, onDownload }: { docs: TicketDocument[]; onDownload: (id: string) => void }) {
  if (!docs.length) return <p className="muted">{tr("No documents yet.")}</p>;
  return (
    <div className="svc-list">
      {docs.map((d) => (
        <div className="svc-row" key={d.id}>
          <span>{d.kind === "deliverable" ? "✅ " : "📄 "}{d.name} <small className="muted">({Math.ceil(d.size / 1024)} {tr("KB ·")} {when(d.at, false)})</small></span>
          <button className="btn sm ghost" onClick={() => onDownload(d.id)} disabled={d.status !== "clean"}>{tr("Download")}</button>
        </div>
      ))}
    </div>
  );
}

export function UploadBox({ onUpload, note }: { onUpload: (f: File) => Promise<void>; note?: string }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null); const [ok, setOk] = useState("");
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setErr(null); setOk("");
    if (f.size > 10 * 1024 * 1024) { setErr(new ApiError("FILE_TOO_LARGE")); return; }
    setBusy(true);
    try { await onUpload(f); setOk(`${f.name} uploaded securely.`); } catch (x) { setErr(x); }
    setBusy(false);
  }
  return (
    <div>
      <label htmlFor="up" className="btn sm ghost" style={{ display: "inline-block", margin: 0 }}>{busy ? tr("Uploading…") : tr("Upload a document")}</label>
      <input id="up" type="file" accept="application/pdf,image/jpeg,image/png" className="sr-only" onChange={pick} disabled={busy} />
      <p className="muted">{note ?? "PDF, JPG or PNG, up to 10 MB. Files are stored privately and only your agent can open them."}</p>
      {ok && <p style={{ color: "var(--green)", fontSize: 14 }}>{ok}</p>}
      <ErrorNote error={err} />
    </div>
  );
}

export function Thread({ messages, onSend, mineIs = "customer" }: { messages: TicketMessage[]; onSend?: (b: string) => Promise<void>; mineIs?: "customer" | "staff" }) {
  const [body, setBody] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null);
  async function send(e: FormEvent) {
    e.preventDefault(); if (!onSend || !body.trim()) return;
    setBusy(true); setErr(null);
    try { await onSend(body.trim()); setBody(""); } catch (x) { setErr(x); }
    setBusy(false);
  }
  return (
    <div>
      <div className="thread" aria-live="polite">
        {messages.length === 0 && <p className="muted">{tr("No messages yet.")}</p>}
        {messages.map((m) => (
          <div key={m.id} className={"bubble" + (m.from === mineIs ? " mine" : m.from === "staff" ? " staff" : "")}>
            <small>{tr(m.by)} · {when(m.at)}</small>{m.body}
          </div>
        ))}
      </div>
      {onSend && (
        <form onSubmit={send}>
          <label htmlFor="msg" className="sr-only">{tr("Message")}</label>
          <textarea id="msg" rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} placeholder={tr("Write a message. Never include passwords, PINs or codes.")} />
          <ErrorNote error={err} />
          <div style={{ marginTop: 8 }}><button className="btn sm" disabled={busy || !body.trim()}>{busy ? tr("Sending…") : tr("Send message")}</button></div>
        </form>
      )}
    </div>
  );
}

export function PayBox({ t, token, onPaid }: { t: CustomerTicket; token?: string | null; onPaid: () => void }) {
  const [phone, setPhone] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null); const [msg, setMsg] = useState("");
  async function pay(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null); setMsg("");
    try {
      const r = await api.pay(t.ref, phone, token);
      setMsg(r.message + " This page updates once M-Pesa confirms the payment.");
      // Poll for confirmation for up to two minutes.
      for (let i = 0; i < 12; i++) { await new Promise((ok) => setTimeout(ok, 10000)); onPaid(); }
    } catch (x) { setErr(x); }
    setBusy(false);
  }
  return (
    <form className="fee-box" onSubmit={pay}>
      <h3>{tr("Pay the EHUDUMA assistance fee:")} {kes(t.assistance_fee)}</h3>
      {t.fee_note && <p>{t.fee_note}</p>}
      <p>{tr("This is EHUDUMA's own fee. Official government fees, if any, are separate and are paid to the relevant authority. You will get an M-Pesa prompt on your phone: enter your PIN on your phone only. Never share it.")}</p>
      <label htmlFor="mp">{tr("M-Pesa phone number")}</label>
      <input id="mp" inputMode="tel" autoComplete="tel" placeholder="0712 345 678" value={phone} onChange={(e) => setPhone(e.target.value)} />
      <ErrorNote error={err} />{msg && <p style={{ color: "var(--green)" }}>{msg}</p>}
      <div style={{ marginTop: 12 }}><button className="btn" disabled={busy || phone.replace(/\D/g, "").length < 9}>{busy ? tr("Waiting for M-Pesa…") : tr("Pay with M-Pesa")}</button></div>
    </form>
  );
}

function Stars({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div><span style={{ fontWeight: 600, fontSize: 14, marginRight: 8 }}>{label}</span>
      <span className="stars" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} role="radio" aria-checked={value === n} aria-label={`${n} of 5`} className={n <= value ? "on" : ""} onClick={() => onChange(n)}>★</button>)}
      </span></div>
  );
}
export function ReviewBox({ onSubmit }: { onSubmit: (r: ReviewInput) => Promise<void> }) {
  const [r, setR] = useState<ReviewInput>({ overall: 0, professionalism: 0, communication: 0, satisfaction: 0, comment: "", allow_public: false });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<unknown>(null); const [done, setDone] = useState(false);
  if (done) return <div className="ok"><b>{tr("Thank you for rating EHUDUMA.")}</b> {tr("Your feedback helps us improve.")}</div>;
  const ready = r.overall && r.professionalism && r.communication && r.satisfaction;
  async function go(e: FormEvent) { e.preventDefault(); setBusy(true); setErr(null); try { await onSubmit(r); setDone(true); } catch (x) { setErr(x); } setBusy(false); }
  return (
    <form className="card" onSubmit={go}>
      <h3>{tr("Rate this service")}</h3>
      <Stars label="Overall" value={r.overall} onChange={(n) => setR({ ...r, overall: n })} />
      <Stars label="Agent professionalism" value={r.professionalism} onChange={(n) => setR({ ...r, professionalism: n })} />
      <Stars label="Communication" value={r.communication} onChange={(n) => setR({ ...r, communication: n })} />
      <Stars label="Service satisfaction" value={r.satisfaction} onChange={(n) => setR({ ...r, satisfaction: n })} />
      <label htmlFor="rv">{tr("Comments (optional)")}</label>
      <textarea id="rv" rows={3} maxLength={2000} value={r.comment} onChange={(e) => setR({ ...r, comment: e.target.value })} />
      <label style={{ display: "flex", gap: 8, fontWeight: 400 }}><input type="checkbox" style={{ width: "auto" }} checked={r.allow_public} onChange={(e) => setR({ ...r, allow_public: e.target.checked })} />{tr("EHUDUMA may show my comment on the website with my first name and initial.")}</label>
      <ErrorNote error={err} />
      <div style={{ marginTop: 12 }}><button className="btn" disabled={!ready || busy}>{tr("Submit rating")}</button></div>
    </form>
  );
}

/** Customer-facing ticket view, used by both the tracking page (token) and the customer account. */
export function CustomerTicketView({ t, token, reload, sendMessage, submitReview, upload }: {
  t: CustomerTicket; token?: string | null; reload: () => void;
  sendMessage: (b: string) => Promise<void>; submitReview: (r: ReviewInput) => Promise<void>; upload: (f: File) => Promise<void>;
}) {
  const [dlErr, setDlErr] = useState<unknown>(null);
  return (
    <div className="stack">
      <div className="card">
        <div className="portal-head"><h2 style={{ margin: 0 }}>{t.ref}</h2><StatusBadge status={t.status} tone={t.tone} /></div>
        <p style={{ margin: "4px 0" }}><b>{t.service}</b> · {tr(t.category)}</p>
        <ProgressBar status={t.status} />
        <p><b>{tr("Next:")}</b> {tr(t.next_action)}</p>
        <dl className="kv">
          <dt>{tr("Submitted")}</dt><dd>{when(t.created_at)}</dd>
          <dt>{tr("Last update")}</dt><dd>{when(t.updated_at)}</dd>
          {t.is_open && t.expected_response_at && <><dt>{tr("Expected EHUDUMA response")}</dt><dd>{tr("by")} {when(t.expected_response_at)}</dd></>}
          <dt>{tr("Department")}</dt><dd>{tr(t.department ?? "Being routed")}</dd>
          <dt>{tr("Your agent")}</dt><dd>{t.agent ?? tr("Not yet assigned")}</dd>
          {t.assistance_fee != null && <><dt>{tr("EHUDUMA fee")}</dt><dd>{kes(t.assistance_fee)} ({tr(t.payment_status.replace("_", " "))})</dd></>}
        </dl>
        {t.latest_comment && <p className="mt"><b>{tr("Latest update from EHUDUMA:")}</b> {t.latest_comment}</p>}
        {t.outstanding_requirements && <div className="warn mt"><b>{tr("We need from you:")}</b> {t.outstanding_requirements}</div>}
        <p className="muted">{tr("EHUDUMA's handling time is separate from processing by the relevant authority, which we do not control.")}</p>
      </div>
      {t.can_pay && <PayBox t={t} token={token} onPaid={reload} />}
      <div className="cols-2">
        <div className="card"><h3>{tr("Progress")}</h3><Timeline items={t.timeline} /></div>
        <div className="stack">
          <div className="card"><h3>{tr("Documents")}</h3>
            <Documents docs={t.documents} onDownload={(id) => { setDlErr(null); api.download(id, token).catch(setDlErr); }} />
            <ErrorNote error={dlErr} />
            {t.can_upload && <div className="mt"><UploadBox onUpload={upload} /></div>}
          </div>
          <div className="card"><h3>{tr("Messages")}</h3><Thread messages={t.messages} onSend={t.is_open || t.status === "Completed" ? sendMessage : undefined} /></div>
        </div>
      </div>
      {t.can_review && <ReviewBox onSubmit={submitReview} />}
    </div>
  );
}

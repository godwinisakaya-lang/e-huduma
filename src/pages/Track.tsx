import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, when } from "../lib/api";
import { useSeo } from "../lib/useSeo";
import { PHONE_DISPLAY, TEL, whatsapp } from "../lib/contact";
import type { CustomerTicket, TrackSummary } from "../lib/types";
import { CustomerTicketView, ErrorNote, ProgressBar, StatusBadge } from "../components/ticket/TicketBits";
import { tr } from "../lib/i18n";

const TOKEN_KEY = "ehd-track";

export default function Track() {
  useSeo("Track My Request", "Check the status of your EHUDUMA request with your ticket number and phone number.");
  const [params] = useSearchParams();
  const [ref, setRef] = useState(params.get("ref") ?? ""); const [phone, setPhone] = useState("");
  const [sum, setSum] = useState<TrackSummary | null>(null); const [none, setNone] = useState(false);
  const [err, setErr] = useState<unknown>(null); const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<"find" | "code" | "full">("find");
  const [code, setCode] = useState(""); const [codeMsg, setCodeMsg] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [t, setT] = useState<CustomerTicket | null>(null);

  // A verified session survives a page refresh for its 30-minute lifetime (tab only).
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || "null") as { token: string; ref: string } | null;
      if (saved && (!params.get("ref") || saved.ref === params.get("ref"))) { setToken(saved.token); setRef(saved.ref); setStage("full"); }
    } catch { /* ignore */ }
  }, []);

  const reload = useCallback(async () => {
    if (!token) return;
    try { setT(await api.trackedTicket(token)); }
    catch { sessionStorage.removeItem(TOKEN_KEY); setToken(null); setT(null); setStage("find"); setErr(new Error("expired")); }
  }, [token]);
  useEffect(() => { reload(); }, [reload]);
  // Secure polling while the page is visible.
  useEffect(() => {
    if (!token) return;
    const id = window.setInterval(() => { if (document.visibilityState === "visible") reload(); }, 45000);
    return () => window.clearInterval(id);
  }, [token, reload]);

  async function find(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null); setSum(null); setNone(false);
    try { const r = await api.track(ref, phone); r ? setSum(r) : setNone(true); } catch (x) { setErr(x); }
    setBusy(false);
  }
  async function sendCode() {
    setBusy(true); setErr(null);
    try { await api.requestCode(ref, phone); setStage("code"); setCodeMsg(tr("If the details match, we have sent a 6-digit code by SMS to the phone number on the request. It expires in 10 minutes.")); }
    catch (x) { setErr(x); }
    setBusy(false);
  }
  async function verify(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const r = await api.verifyCode(ref, phone, code);
      if (r.ok && r.token) {
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: r.token, ref: ref.trim().toUpperCase() }));
        setToken(r.token); setStage("full"); setCode("");
      } else setCodeMsg(`That code is not correct. ${r.attempts_left ?? 0} attempt(s) left.`);
    } catch (x) { setErr(x); }
    setBusy(false);
  }
  function endSession() { sessionStorage.removeItem(TOKEN_KEY); setToken(null); setT(null); setStage("find"); setSum(null); }

  if (stage === "full" && token) return (
    <section className="block"><div className="wrap">
      <div className="portal-head"><h2 style={{ margin: 0 }}>{tr("Track My Request")}</h2>
        <div className="hero-cta"><button className="btn sm ghost" onClick={reload}>{tr("Refresh")}</button><button className="btn sm ghost" onClick={endSession}>{tr("End secure session")}</button></div></div>
      <p className="muted">{tr("Secure session active. It ends automatically after 30 minutes.")}</p>
      {t ? <CustomerTicketView t={t} token={token} reload={reload}
             sendMessage={async (b) => { await api.trackedMessage(token, b); await reload(); }}
             submitReview={async (r) => { await api.trackedReview(token, r); await reload(); }}
             upload={async (f) => { await api.upload(t.ref, f, { token }); await reload(); }} />
         : <p>{tr("Loading…")}</p>}
      <p className="mt">{tr("Need help?")} <a href={TEL}>{tr("Call")} {PHONE_DISPLAY}</a> {tr("or")} <a href={whatsapp(`Hello EHUDUMA, I need help with ${t?.ref ?? "my request"}.`)} target="_blank" rel="noopener noreferrer">{tr("chat on WhatsApp")}</a>.</p>
    </div></section>
  );

  return (
    <section className="block"><div className="wrap narrow">
      <h2>{tr("Track My Request")}</h2>
      <p className="sub">{tr("Enter your ticket number (for example EHD-2026-000123) and the phone number you used. Have an account?")} <Link to="/account">{tr("Sign in")}</Link> {tr("to see all your requests.")}</p>
      <form className="card" onSubmit={find}>
        <label htmlFor="ref">{tr("Ticket number")}</label><input id="ref" placeholder="EHD-2026-000123" value={ref} autoCapitalize="characters" onChange={(e) => { setRef(e.target.value); setSum(null); setStage("find"); }} />
        <label htmlFor="ph">{tr("Phone number")}</label><input id="ph" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setSum(null); setStage("find"); }} />
        <div style={{ marginTop: 16 }}><button className="btn" disabled={busy || !ref || !phone}>{busy && stage === "find" ? tr("Checking…") : tr("Check status")}</button></div>
      </form>
      <ErrorNote error={err} />
      {none && <p className="err" style={{ fontSize: 15 }}>{tr("No request matches that ticket number and phone number. Check both and try again.")}</p>}
      {sum && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="portal-head"><h3 style={{ margin: 0 }}>{sum.ref}</h3><StatusBadge status={sum.status} tone={sum.tone} /></div>
          <p>{sum.service}</p>
          <ProgressBar status={sum.status} />
          <p><b>{tr("Next:")}</b> {tr(sum.next_action)}</p>
          <p className="muted">{tr("Submitted")} {when(sum.created_at, false)} · {tr("Last update")} {when(sum.updated_at)}</p>
          {stage === "find" && <>
            <p>{tr("To see comments, documents and messages, or to pay and upload, verify with a one-time code sent to your phone.")}</p>
            <button className="btn" onClick={sendCode} disabled={busy}>{tr("Send me a code by SMS")}</button>
          </>}
          {stage === "code" && (
            <form onSubmit={verify}>
              <p style={{ color: "var(--green)" }}>{codeMsg}</p>
              <label htmlFor="otp">{tr("6-digit code")}</label>
              <input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} style={{ maxWidth: 200 }} />
              <div className="hero-cta" style={{ marginTop: 12 }}><button className="btn" disabled={busy || code.length !== 6}>{tr("Verify")}</button>
                <button type="button" className="btn ghost" onClick={sendCode} disabled={busy}>{tr("Send a new code")}</button></div>
              <p className="muted">{tr("EHUDUMA staff will never ask you for this code.")}</p>
            </form>
          )}
        </div>
      )}
    </div></section>
  );
}

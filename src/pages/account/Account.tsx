import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, NavLink, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { api, kes, when } from "../../lib/api";
import { rpc, supabase, toApiError } from "../../lib/db";
import { useSeo } from "../../lib/useSeo";
import type { CustomerTicket, Status, Tone } from "../../lib/types";
import { CustomerGate } from "../../components/portal/Gates";
import Organization from "./Organization";
import { useTicketRealtime } from "../../lib/realtime";
import { CustomerTicketView, ErrorNote, StatusBadge } from "../../components/ticket/TicketBits";
import { tr } from "../../lib/i18n";

interface Dash { total: number; active: number; completed: number; pending_payments: number; awaiting_documents: number; unread_notifications: number; recent_activity: { at: string; ref: string; text: string }[] }
interface Row { id: string; ref: string; service_name: string; status: Status; tone: Tone; created_at: string; updated_at: string; assistance_fee: number | null; payment_status: string }

function Nav() {
  const { signOut, access } = useAuth();
  const nav = useNavigate();
  return (
    <div className="portal-head">
      <h2 style={{ margin: 0 }}>{tr("Habari")}{access?.full_name ? `, ${access.full_name.split(" ")[0]}` : ""}</h2>
      <div className="tabs" style={{ border: 0, margin: 0, padding: 0 }}>
        <NavLink end className={({ isActive }) => "chip" + (isActive ? " on" : "")} to="/account">{tr("Dashboard")}</NavLink>
        <NavLink className={({ isActive }) => "chip" + (isActive ? " on" : "")} to="/account/payments">{tr("Payments")}</NavLink>
        <NavLink className={({ isActive }) => "chip" + (isActive ? " on" : "")} to="/account/documents">{tr("Documents")}</NavLink>
        <NavLink className={({ isActive }) => "chip" + (isActive ? " on" : "")} to="/account/organization">{tr("Organisation")}</NavLink>
        <NavLink className={({ isActive }) => "chip" + (isActive ? " on" : "")} to="/account/profile">{tr("Profile & privacy")}</NavLink>
        <Link className="btn sm" to="/request">{tr("New request")}</Link>
        <button className="btn sm ghost" onClick={async () => { await signOut(); nav("/"); }}>{tr("Sign out")}</button>
      </div>
    </div>
  );
}

function Dashboard() {
  const [d, setD] = useState<Dash | null>(null); const [rows, setRows] = useState<Row[]>([]); const [err, setErr] = useState<unknown>(null);
  const [notes, setNotes] = useState<{ id: string; template: string; payload: any; created_at: string; read_at: string | null }[]>([]);
  useEffect(() => {
    rpc<Dash>("customer_dashboard").then(setD).catch(setErr);
    supabase.from("ticket_list").select("id,ref,service_name,status,tone,created_at,updated_at,assistance_fee,payment_status").order("updated_at", { ascending: false }).limit(50)
      .then(({ data, error }) => (error ? setErr(toApiError(error)) : setRows((data ?? []) as Row[])));
    supabase.from("notifications").select("id,template,payload,created_at,read_at").eq("channel", "in_app").order("created_at", { ascending: false }).limit(8)
      .then(({ data }) => setNotes((data ?? []) as any));
  }, []);
  async function markRead() {
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("channel", "in_app").is("read_at", null);
    setNotes(notes.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })));
  }
  return (
    <div className="stack">
      <ErrorNote error={err} />
      {d && (
        <div className="grid">
          <div className="card"><div className="stat">{d.total}</div>{tr("Total requests")}</div>
          <div className="card"><div className="stat">{d.active}</div>{tr("Active")}</div>
          <div className="card"><div className="stat">{d.completed}</div>{tr("Completed")}</div>
          <div className="card"><div className="stat" style={{ color: d.pending_payments ? "var(--red)" : undefined }}>{d.pending_payments}</div>{tr("Pending payments")}</div>
          <div className="card"><div className="stat" style={{ color: d.awaiting_documents ? "var(--red)" : undefined }}>{d.awaiting_documents}</div>{tr("Need your documents")}</div>
        </div>
      )}
      <div className="card scroll">
        <h3>{tr("My requests")}</h3>
        {rows.length === 0 ? <p>{tr("No requests yet.")} <Link to="/request">{tr("Make your first request")}</Link>{tr(", or verify your phone in")} <Link to="/account/profile">{tr("Profile")}</Link> {tr("to link requests you made as a guest.")}</p> : (
          <table><thead><tr><th>{tr("Ticket")}</th><th>{tr("Service")}</th><th>{tr("Status")}</th><th>{tr("Updated")}</th><th /></tr></thead><tbody>
            {rows.map((r) => (
              <tr key={r.id}><td className="nowrap"><b>{r.ref}</b></td><td>{r.service_name}</td><td><StatusBadge status={r.status} tone={r.tone} /></td>
                <td className="nowrap">{when(r.updated_at, false)}</td><td><Link className="btn sm ghost" to={`/account/tickets/${r.ref}`}>{tr("Open")}</Link></td></tr>
            ))}
          </tbody></table>
        )}
      </div>
      <div className="cols-2">
        <div className="card"><h3>{tr("Recent activity")}</h3>
          {d?.recent_activity.length ? <ul>{d.recent_activity.map((a, i) => <li key={i}><b>{a.ref}</b>: {a.text} <small className="muted">{when(a.at)}</small></li>)}</ul> : <p className="muted">{tr("Nothing yet.")}</p>}
        </div>
        <div className="card"><div className="portal-head"><h3 style={{ margin: 0 }}>{tr("Notifications")}</h3>{notes.some((n) => !n.read_at) && <button className="chip" onClick={markRead}>{tr("Mark all read")}</button>}</div>
          {notes.length ? <ul>{notes.map((n) => <li key={n.id} style={{ fontWeight: n.read_at ? 400 : 600 }}>{n.payload?.ref}: {n.template.replace(/_/g, " ")} <small className="muted">{when(n.created_at)}</small></li>)}</ul> : <p className="muted">{tr("No notifications.")}</p>}
        </div>
      </div>
    </div>
  );
}

function TicketPage() {
  const { ref = "" } = useParams();
  const [t, setT] = useState<CustomerTicket | null | undefined>(undefined);
  const reload = useCallback(async () => { try { setT(await api.myTicket(ref)); } catch { setT(null); } }, [ref]);
  useEffect(() => { reload(); const id = window.setInterval(() => document.visibilityState === "visible" && reload(), 45000); return () => window.clearInterval(id); }, [reload]);
  useTicketRealtime(t?.id, reload);
  useSeo(ref, undefined, { noindex: true });
  if (t === undefined) return <p>{tr("Loading…")}</p>;
  if (t === null) return <div className="card"><h3>{tr("Request not found")}</h3><p>{tr("This request is not linked to your account.")}</p><Link to="/account">{tr("Back to dashboard")}</Link></div>;
  return (
    <>
      <p><Link to="/account">← {tr("All requests")}</Link></p>
      <CustomerTicketView t={t} reload={reload}
        sendMessage={async (b) => { await api.myMessage(t.id, b); await reload(); }}
        submitReview={async (r) => { await api.myReview(t.id, r); await reload(); }}
        upload={async (f) => { await api.upload(t.ref, f, { saveToVault: false }); await reload(); }} />
      {(t.status === "Submitted" || t.status === "Awaiting Payment") && (
        <p className="mt"><button className="btn sm ghost" onClick={async () => { if (confirm("Cancel this request?")) { await api.cancelMine(t.id, "Cancelled by customer from account"); reload(); } }}>{tr("Cancel this request")}</button></p>
      )}
      <Complaint ticketId={t.id} />
    </>
  );
}

function Complaint({ ticketId }: { ticketId?: string }) {
  const { session } = useAuth();
  const [open, setOpen] = useState(false); const [f, setF] = useState({ subject: "", body: "" }); const [msg, setMsg] = useState(""); const [err, setErr] = useState<unknown>(null);
  async function go(e: FormEvent) {
    e.preventDefault(); setErr(null);
    const { error } = await supabase.from("complaints").insert({ ticket_id: ticketId ?? null, profile_id: session!.user.id, subject: f.subject.trim(), body: f.body.trim() });
    if (error) setErr(toApiError(error)); else { setMsg(tr("Complaint submitted. A supervisor will respond.")); setOpen(false); }
  }
  if (msg) return <p className="ok mt">{msg}</p>;
  if (!open) return <p className="mt"><button className="chip" onClick={() => setOpen(true)}>{tr("Not happy? Submit a complaint")}</button></p>;
  return (
    <form className="card mt" onSubmit={go}>
      <h3>{tr("Submit a complaint")}</h3>
      <label htmlFor="cs">{tr("Subject")}</label><input id="cs" maxLength={160} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
      <label htmlFor="cb">{tr("Details")}</label><textarea id="cb" rows={4} maxLength={4000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
      <ErrorNote error={err} />
      <div className="mt"><button className="btn" disabled={f.subject.trim().length < 3 || f.body.trim().length < 10}>{tr("Submit")}</button></div>
    </form>
  );
}

function Payments() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { supabase.from("payments").select("id,amount,status,receipt_number,mpesa_receipt,paid_at,created_at,ticket_id,tickets(ref,service_name)").order("created_at", { ascending: false }).then(({ data }) => setRows(data ?? [])); }, []);
  function receipt(p: any) {
    const w = window.open("", "_blank", "width=600,height=700");
    if (!w) return;
    const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
    w.document.write(`<title>Receipt ${esc(p.receipt_number)}</title><body style="font-family:Inter,sans-serif;padding:32px;max-width:520px">
      <div style="height:10px;background:linear-gradient(#000 0 3px,#fff 3px 4px,#BB0000 4px 7px,#fff 7px 8px,#006600 8px 10px)"></div>
      <h2 style="color:#006600;font-family:Sora,sans-serif">EHUDUMA receipt</h2>
      <p><b>Receipt:</b> ${esc(p.receipt_number)}<br><b>M-Pesa reference:</b> ${esc(p.mpesa_receipt ?? "confirmed via M-Pesa query")}<br><b>Ticket:</b> ${esc(p.tickets?.ref)}<br><b>Service:</b> ${esc(p.tickets?.service_name)}<br><b>Date:</b> ${esc(when(p.paid_at))}</p>
      <p style="font-size:20px"><b>Amount: ${esc(kes(p.amount))}</b></p>
      <p style="font-size:13px;color:#4d4d4d">EHUDUMA assistance fee only. Official government fees are separate and paid to the relevant authority. Status: ${esc(p.status)}.</p>
      </body>`);
    w.document.close(); w.focus(); w.print();
  }
  return (
    <div className="card scroll"><h3>{tr("Payment history")}</h3>
      {rows.length === 0 ? <p className="muted">{tr("No payments yet.")}</p> : (
        <table><thead><tr><th>{tr("Ticket")}</th><th>{tr("Amount")}</th><th>{tr("Status")}</th><th>{tr("Date")}</th><th /></tr></thead><tbody>
          {rows.map((p) => <tr key={p.id}><td>{p.tickets?.ref}</td><td>{kes(p.amount)}</td><td><span className="pill">{p.status}</span></td><td>{when(p.paid_at ?? p.created_at)}</td>
            <td>{p.receipt_number && <button className="btn sm ghost" onClick={() => receipt(p)}>{tr("Receipt")}</button>}</td></tr>)}
        </tbody></table>
      )}
    </div>
  );
}

function Documents() {
  const [rows, setRows] = useState<any[]>([]); const [err, setErr] = useState<unknown>(null);
  const load = () => supabase.from("documents").select("id,original_name,kind,size_bytes,created_at,ticket_id,status,tickets(ref)").order("created_at", { ascending: false }).then(({ data }) => setRows(data ?? []));
  const [vault, setVault] = useState<any[]>([]);
  useEffect(() => { load(); supabase.from("customer_documents").select("id,label,document_id,created_at").then(({ data }) => setVault(data ?? [])); }, []);
  return (
    <div className="stack">
      <div className="card scroll"><h3>{tr("My documents")}</h3>
        <p className="muted">{tr("Documents you uploaded and completed documents from EHUDUMA. Save an upload to your vault to reuse it on a future request (you will be asked each time).")}</p>
        <ErrorNote error={err} />
        {rows.length === 0 ? <p className="muted">{tr("No documents yet.")}</p> : (
          <table><thead><tr><th>{tr("Document")}</th><th>{tr("Ticket")}</th><th>{tr("Type")}</th><th>{tr("Date")}</th><th /></tr></thead><tbody>
            {rows.map((d) => <tr key={d.id}><td>{d.original_name}</td><td>{d.tickets?.ref}</td><td>{d.kind === "deliverable" ? tr("Completed document") : tr("Upload")}</td><td>{when(d.created_at, false)}</td>
              <td className="nowrap"><button className="btn sm ghost" onClick={() => api.download(d.id).catch(setErr)}>{tr("Download")}</button>{" "}
                {d.kind === "customer_upload" && !vault.some((v) => v.document_id === d.id) && <button className="chip" onClick={async () => { try { await rpc("save_to_vault", { p_document: d.id, p_label: d.original_name }); const { data } = await supabase.from("customer_documents").select("id,label,document_id,created_at"); setVault(data ?? []); } catch (x) { setErr(x); } }}>{tr("Save to vault")}</button>}</td></tr>)}
          </tbody></table>
        )}
      </div>
      <div className="card"><h3>{tr("Document vault")}</h3>{vault.length ? <ul>{vault.map((v) => <li key={v.id}>{v.label} <small className="muted">{tr("saved")} {when(v.created_at, false)}</small></li>)}</ul> : <p className="muted">{tr("Your vault is empty.")}</p>}</div>
    </div>
  );
}

function Profile() {
  const { access, refresh, session } = useAuth();
  const [name, setName] = useState(access?.full_name ?? ""); const [msg, setMsg] = useState(""); const [err, setErr] = useState<unknown>(null);
  const [phone, setPhone] = useState(access?.phone ?? ""); const [code, setCode] = useState(""); const [codeSent, setCodeSent] = useState(false);
  const [prefs, setPrefs] = useState({ sms: true, email: true, whatsapp: false });
  const [dr, setDr] = useState({ type: "access", details: "" });
  useEffect(() => { supabase.from("notification_preferences").select("sms,email,whatsapp").maybeSingle().then(({ data }) => data && setPrefs(data as any)); }, []);
  const run = async (fn: () => Promise<unknown>, ok: string) => { setErr(null); setMsg(""); try { await fn(); setMsg(ok); } catch (x) { setErr(toApiError(x)); } };
  return (
    <div className="stack">
      {msg && <div className="ok">{msg}</div>}<ErrorNote error={err} />
      <div className="card"><h3>{tr("Personal information")}</h3>
        <dl className="kv"><dt>{tr("Email")}</dt><dd>{session?.user.email}</dd><dt>{tr("Phone")}</dt><dd>{access?.phone ? `+${access.phone} ${access.phone_verified ? "(verified)" : "(not verified)"}` : tr("Not added")}</dd></dl>
        <label htmlFor="fn">{tr("Full name")}</label><input id="fn" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        <div className="mt"><button className="btn sm" onClick={() => run(async () => { const { error } = await supabase.from("profiles").update({ full_name: name.trim() }).eq("id", session!.user.id); if (error) throw error; await refresh(); }, "Saved.")}>{tr("Save")}</button></div>
      </div>
      <div className="card"><h3>{tr("Verify your phone and link guest requests")}</h3>
        <p className="muted">{tr("Requests you made without an account are linked once you verify the same phone number by SMS.")}</p>
        <div className="row"><div><label htmlFor="vp">{tr("Phone number")}</label><input id="vp" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" /></div>
          {codeSent && <div><label htmlFor="vc">{tr("SMS code")}</label><input id="vc" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></div>}</div>
        <div className="hero-cta mt">
          <button className="btn sm" onClick={() => run(async () => { await rpc("start_phone_verification", { p_phone: phone }); setCodeSent(true); }, "Code sent by SMS.")}>{tr("Send code")}</button>
          {codeSent && <button className="btn sm" disabled={code.length !== 6} onClick={() => run(async () => { const ok = await rpc<boolean>("confirm_phone_verification", { p_code: code }); if (!ok) throw new Error("INVALID_CODE"); await refresh(); setCodeSent(false); }, "Phone verified.")}>{tr("Verify")}</button>}
          {access?.phone_verified && <button className="btn sm ghost" onClick={() => run(async () => { const n = await rpc<number>("claim_guest_tickets"); setMsg(`${n} request(s) linked to your account.`); }, "")}>{tr("Link my guest requests")}</button>}
        </div>
      </div>
      <div className="card"><h3>{tr("Notification preferences")}</h3>
        {(["sms", "email", "whatsapp"] as const).map((k) => <label key={k} style={{ display: "flex", gap: 8, fontWeight: 400 }}><input type="checkbox" style={{ width: "auto" }} checked={prefs[k]} onChange={(e) => setPrefs({ ...prefs, [k]: e.target.checked })} />{k === "sms" ? tr("SMS") : k === "email" ? tr("Email") : tr("WhatsApp (when available)")}</label>)}
        <div className="mt"><button className="btn sm" onClick={() => run(() => rpc("update_notification_preferences", { p_sms: prefs.sms, p_email: prefs.email, p_whatsapp: prefs.whatsapp }), "Preferences saved.")}>{tr("Save preferences")}</button></div>
      </div>
      <div className="card"><h3>{tr("Your data")}</h3>
        <p className="muted">{tr("Under Kenya's Data Protection Act, 2019 you can ask to access, correct, port or delete your personal data, or object to its use.")}</p>
        <button className="btn sm ghost" onClick={() => run(async () => {
          const data = await rpc<unknown>("export_my_data");
          const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
          a.download = "ehuduma-my-data.json"; a.click();
        }, "Your data export has downloaded.")}>{tr("Download my data (JSON)")}</button>
        <div className="row mt"><div><label htmlFor="drt">{tr("Request type")}</label><select id="drt" value={dr.type} onChange={(e) => setDr({ ...dr, type: e.target.value })}>
          <option value="access">{tr("Access my data")}</option><option value="correction">{tr("Correct my data")}</option><option value="deletion">{tr("Delete my account and data")}</option><option value="portability">{tr("Data portability")}</option><option value="objection">{tr("Object to processing")}</option></select></div></div>
        <label htmlFor="drd">{tr("Details")}</label><textarea id="drd" rows={3} maxLength={4000} value={dr.details} onChange={(e) => setDr({ ...dr, details: e.target.value })} />
        <div className="mt"><button className="btn sm" onClick={() => run(async () => { const { error } = await supabase.from("data_requests").insert({ profile_id: session!.user.id, request_type: dr.type, details: dr.details.trim() || null }); if (error) throw error; }, "Request received. We will respond within the period the law requires.")}>{tr("Submit data request")}</button></div>
        <p className="muted mt">{tr("Deletion requests are reviewed because some records (payments, tax-related submissions) must be kept for a legal retention period.")}</p>
      </div>
      <Complaint />
    </div>
  );
}

function ResetPassword() {
  const [pw, setPw] = useState(""); const [msg, setMsg] = useState("");
  return (
    <form className="card" onSubmit={async (e) => { e.preventDefault(); if (pw.length < 10) return setMsg(tr("Use at least 10 characters.")); const { error } = await supabase.auth.updateUser({ password: pw }); setMsg(error ? "Could not update the password. Request a new link." : "Password updated."); }}>
      <h3>{tr("Set a new password")}</h3><label htmlFor="np">{tr("New password")}</label><input id="np" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      {msg && <p>{msg}</p>}<div className="mt"><button className="btn">{tr("Update password")}</button></div>
    </form>
  );
}

export default function Account() {
  useSeo("My Account", "Your EHUDUMA requests, documents, payments and settings.", { noindex: true });
  return (
    <CustomerGate>
      <section className="block"><div className="wrap">
        <Nav />
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="tickets/:ref" element={<TicketPage />} />
          <Route path="payments" element={<Payments />} />
          <Route path="documents" element={<Documents />} />
          <Route path="profile" element={<Profile />} />
          <Route path="organization" element={<Organization />} />
          <Route path="reset" element={<ResetPassword />} />
        </Routes>
      </div></section>
    </CustomerGate>
  );
}

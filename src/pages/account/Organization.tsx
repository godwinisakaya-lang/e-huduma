import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { rpc, supabase } from "../../lib/db";
import { kes, when } from "../../lib/api";
import { COUNTIES } from "../../lib/contact";
import { tr } from "../../lib/i18n";
import { useCatalogue } from "../../lib/useCatalogue";
import { ErrorNote, StatusBadge } from "../../components/ticket/TicketBits";

interface Dash {
  organization: { id: string; name: string; org_type: string; status: string; county: string | null; registration_number: string | null };
  is_admin: boolean; members: { profile_id: string; name: string | null; email: string | null; role: string; department: string | null }[];
  total: number; active: number; completed: number; awaiting_payment: number;
  tickets: { id: string; ref: string; service: string; customer: string; status: string; fee: number | null; payment_status: string; created_at: string }[];
  subscription: { plan_name: string; monthly_fee: number; included_requests: number | null } | null;
}
const TYPES: [string, string][] = [["sme", "Small business (SME)"], ["company", "Company"], ["school", "School"], ["hospital", "Hospital / clinic"], ["ngo", "NGO / CBO"], ["sacco", "SACCO"], ["institution", "Institution"], ["other", "Other"]];

function CreateOrg({ onCreated }: { onCreated: () => void }) {
  const [f, setF] = useState({ name: "", org_type: "sme", registration_number: "", email: "", phone: "", county: "Nairobi" });
  const [err, setErr] = useState<unknown>(null);
  async function go(e: FormEvent) {
    e.preventDefault(); setErr(null);
    try { await rpc("create_organization", { p: f }); onCreated(); } catch (x) { setErr(x); }
  }
  return (
    <form className="card" onSubmit={go}>
      <h3>{tr("Register your organisation")}</h3>
      <p className="muted">{tr("For SMEs, companies, schools, hospitals, NGOs, SACCOs and institutions: submit requests for staff in bulk, see all your organisation's requests and get one monthly statement. EHUDUMA reviews new organisations before activation.")}</p>
      <div className="row">
        <div><label htmlFor="on">{tr("Organisation name")}</label><input id="on" maxLength={160} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><label htmlFor="ot">{tr("Type")}</label><select id="ot" value={f.org_type} onChange={(e) => setF({ ...f, org_type: e.target.value })}>{TYPES.map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}</select></div>
        <div><label htmlFor="or">{tr("Registration number (optional)")}</label><input id="or" maxLength={60} value={f.registration_number} onChange={(e) => setF({ ...f, registration_number: e.target.value })} /></div>
        <div><label htmlFor="oc">{tr("County")}</label><select id="oc" value={f.county} onChange={(e) => setF({ ...f, county: e.target.value })}>{COUNTIES.map((c) => <option key={c} value={c}>{tr(c)}</option>)}</select></div>
        <div><label htmlFor="oe">{tr("Organisation email")}</label><input id="oe" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div><label htmlFor="op">{tr("Organisation phone")}</label><input id="op" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
      </div>
      <ErrorNote error={err} />
      <div className="mt"><button className="btn" disabled={f.name.trim().length < 2}>{tr("Register organisation")}</button></div>
    </form>
  );
}

function Bulk({ orgId, onDone }: { orgId: string; onDone: () => void }) {
  const { categories, services } = useCatalogue();
  const [cat, setCat] = useState(""); const [svc, setSvc] = useState("");
  const [rows, setRows] = useState([{ name: "", phone: "", description: "" }]);
  const [consent, setConsent] = useState(false);
  const [res, setRes] = useState<{ row: number; ref?: string; error?: string }[] | null>(null); const [err, setErr] = useState<unknown>(null); const [busy, setBusy] = useState(false);
  const service = services.find((s) => s.categoryId === cat && s.name === svc);
  function paste(text: string) {
    // Accepts lines of: name, phone, description (comma or tab separated) pasted from a spreadsheet.
    const parsed = text.split(/\r?\n/).map((l) => l.split(/\t|,/)).filter((c) => c[0]?.trim())
      .map((c) => ({ name: c[0].trim(), phone: (c[1] ?? "").trim(), description: c.slice(2).join(", ").trim() }));
    if (parsed.length) setRows(parsed.slice(0, 50));
  }
  async function go() {
    setBusy(true); setErr(null); setRes(null);
    try {
      const items = rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name, phone: r.phone, description: r.description || `${svc || "Service request"} for ${r.name}`,
        category_id: cat || undefined, service_id: service?.id, preferred_contact: "Phone call" }));
      setRes(await rpc("submit_bulk_requests", { p_org: orgId, p_items: items, p_consent: consent }));
      onDone();
    } catch (x) { setErr(x); }
    setBusy(false);
  }
  return (
    <div className="card">
      <h3>{tr("Bulk requests for staff or members")}</h3>
      <p className="muted">{tr("Up to 50 people per batch. Each person gets their own ticket number by SMS. Paste rows from a spreadsheet as: name, phone, details.")}</p>
      <div className="row">
        <div><label htmlFor="bc">{tr("Service category")}</label><select id="bc" value={cat} onChange={(e) => { setCat(e.target.value); setSvc(""); }}><option value="">{tr("Not sure")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{tr(c.name)}</option>)}</select></div>
        <div><label htmlFor="bs">{tr("Specific service")}</label><select id="bs" value={svc} onChange={(e) => setSvc(e.target.value)}><option value="">{tr("Not sure")}</option>{services.filter((s) => s.categoryId === cat).map((s) => <option key={s.slug} value={s.name}>{s.name}</option>)}</select></div>
      </div>
      <label htmlFor="bp">{tr("Paste rows (optional)")}</label>
      <textarea id="bp" rows={3} placeholder={"Jane Wanjiru, 0712345678, TSC profile update\nPeter Otieno, 0722123456, KRA nil returns"} onChange={(e) => paste(e.target.value)} />
      <div className="scroll mt"><table><thead><tr><th>{tr("Full name")}</th><th>{tr("Phone number")}</th><th>{tr("Details")}</th><th /></tr></thead><tbody>
        {rows.map((r, i) => <tr key={i}>
          <td><input aria-label={tr("Full name")} value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></td>
          <td><input aria-label={tr("Phone number")} inputMode="tel" value={r.phone} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))} /></td>
          <td><input aria-label={tr("Details")} value={r.description} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} /></td>
          <td><button className="chip" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={tr("Remove")}>×</button></td></tr>)}
      </tbody></table></div>
      <button className="chip" disabled={rows.length >= 50} onClick={() => setRows([...rows, { name: "", phone: "", description: "" }])}>+ {tr("Add person")}</button>
      <label style={{ display: "flex", gap: 8, fontWeight: 400 }}><input type="checkbox" style={{ width: "auto" }} checked={consent} onChange={(e) => setConsent(e.target.checked)} />{tr("I confirm these people have agreed that EHUDUMA may use their details to handle these requests under the Data Protection Act, 2019.")}</label>
      <ErrorNote error={err} />
      {res && <div className="ok mt">{tr("{n} request(s) created.", { n: res.filter((r) => r.ref).length })} {res.filter((r) => r.error).map((r) => `${tr("Row")} ${r.row}: ${r.error}`).join("; ")}</div>}
      <div className="mt"><button className="btn" disabled={busy || !consent || !rows.some((r) => r.name.trim())} onClick={go}>{busy ? tr("Sending…") : tr("Submit batch")}</button></div>
    </div>
  );
}

function Statement({ orgId }: { orgId: string }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7)); const [err, setErr] = useState<unknown>(null);
  async function open() {
    setErr(null);
    try {
      const s = await rpc<any>("org_statement", { p_org: orgId, p_month: `${month}-01` });
      const w = window.open("", "_blank", "width=820,height=900"); if (!w) return;
      const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
      const lines = (s.lines as any[]).map((l) => `<tr><td>${esc(l.ref)}</td><td>${esc(when(l.date, false))}</td><td>${esc(l.employee)}</td><td>${esc(l.service)}</td><td>${esc(l.status)}</td><td style="text-align:right">${esc(l.fee == null ? "—" : kes(l.fee))}</td><td style="text-align:right">${esc(kes(l.paid))}</td></tr>`).join("");
      w.document.write(`<title>${esc(s.statement_number)}</title><body style="font-family:Inter,sans-serif;padding:28px">
        <div style="height:10px;background:linear-gradient(#000 0 3px,#fff 3px 4px,#BB0000 4px 7px,#fff 7px 8px,#006600 8px 10px)"></div>
        <h2 style="color:#006600;font-family:Sora,sans-serif">EHUDUMA ${esc(tr("monthly statement"))}</h2>
        <p><b>${esc(s.organization?.name)}</b>${s.organization?.registration_number ? " · " + esc(s.organization.registration_number) : ""}<br>${esc(tr("Statement"))}: ${esc(s.statement_number)} · ${esc(tr("Month"))}: ${esc(s.month)}</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px" border="1" cellpadding="6"><tr><th>${esc(tr("Ticket"))}</th><th>${esc(tr("Date"))}</th><th>${esc(tr("Person"))}</th><th>${esc(tr("Service"))}</th><th>${esc(tr("Status"))}</th><th>${esc(tr("EHUDUMA fee"))}</th><th>${esc(tr("Paid"))}</th></tr>${lines}</table>
        <p style="font-size:16px"><b>${esc(tr("Total EHUDUMA fees"))}: ${esc(kes(s.total_fees))}</b> · ${esc(tr("Paid"))}: ${esc(kes(s.total_paid))} · ${esc(tr("Balance"))}: ${esc(kes(Number(s.total_fees) - Number(s.total_paid)))}</p>
        ${s.subscription ? `<p>${esc(tr("Plan"))}: ${esc(s.subscription.plan)} (${esc(kes(s.subscription.monthly_fee))} ${esc(tr("per month"))})</p>` : ""}
        <p style="font-size:12px;color:#4d4d4d">${esc(tr("EHUDUMA assistance fees only. Official government fees are separate and paid to the relevant authority."))}</p></body>`);
      w.document.close(); w.focus(); w.print();
    } catch (x) { setErr(x); }
  }
  return (
    <div className="card"><h3>{tr("Monthly statement")}</h3>
      <div className="toolbar"><input aria-label={tr("Month")} type="month" value={month} onChange={(e) => setMonth(e.target.value)} /><button className="btn sm" onClick={open}>{tr("Open statement")}</button></div>
      <ErrorNote error={err} />
    </div>
  );
}

export default function Organization() {
  const [orgs, setOrgs] = useState<{ id: string; name: string; status: string }[] | null>(null);
  const [sel, setSel] = useState<string>(""); const [d, setD] = useState<Dash | null>(null);
  const [err, setErr] = useState<unknown>(null); const [m, setM] = useState({ email: "", role: "member", department: "" }); const [ok, setOk] = useState("");
  const loadOrgs = () => supabase.from("organizations").select("id,name,status").order("name").then(({ data }) => { setOrgs((data ?? []) as any); if (data?.length && !sel) setSel((data as any)[0].id); });
  const loadDash = () => sel && rpc<Dash>("org_dashboard", { p_org: sel }).then(setD).catch(setErr);
  useEffect(() => { loadOrgs(); }, []);
  useEffect(() => { loadDash(); }, [sel]);
  const act = async (fn: () => Promise<unknown>, msg: string) => { setErr(null); setOk(""); try { await fn(); setOk(msg); loadDash(); } catch (x) { setErr(x); } };
  if (orgs === null) return <p>{tr("Loading…")}</p>;
  if (!orgs.length) return <CreateOrg onCreated={loadOrgs} />;
  return (
    <div className="stack">
      {orgs.length > 1 && <div className="chips">{orgs.map((o) => <button key={o.id} className={"chip" + (o.id === sel ? " on" : "")} onClick={() => setSel(o.id)}>{o.name}</button>)}</div>}
      {ok && <div className="ok">{ok}</div>}<ErrorNote error={err} />
      {d && <>
        <div className="card">
          <div className="portal-head"><h3 style={{ margin: 0 }}>{d.organization.name}</h3><span className={"pill " + (d.organization.status === "active" ? "tone-done" : "tone-action")}>{tr(d.organization.status === "active" ? "Active" : d.organization.status === "pending" ? "Awaiting EHUDUMA approval" : "Suspended")}</span></div>
          {d.subscription && <p className="muted">{tr("Plan")}: {d.subscription.plan_name} · {kes(d.subscription.monthly_fee)} {tr("per month")}</p>}
          <div className="grid mt">
            <div className="card"><div className="stat">{d.total}</div>{tr("Total requests")}</div>
            <div className="card"><div className="stat">{d.active}</div>{tr("Active")}</div>
            <div className="card"><div className="stat">{d.completed}</div>{tr("Completed")}</div>
            <div className="card"><div className="stat">{d.awaiting_payment}</div>{tr("Pending payments")}</div>
          </div>
        </div>
        {d.is_admin && d.organization.status === "active" && <Bulk orgId={d.organization.id} onDone={loadDash} />}
        <div className="card scroll"><h3>{d.is_admin ? tr("Organisation requests") : tr("My organisation requests")}</h3>
          {d.tickets.length === 0 ? <p className="muted">{tr("No requests yet.")}</p> : <table><thead><tr><th>{tr("Ticket")}</th><th>{tr("Person")}</th><th>{tr("Service")}</th><th>{tr("Status")}</th><th>{tr("EHUDUMA fee")}</th><th>{tr("Date")}</th></tr></thead><tbody>
            {d.tickets.map((t) => <tr key={t.id}><td><Link to={`/account/tickets/${t.ref}`}><b>{t.ref}</b></Link></td><td>{t.customer}</td><td>{t.service}</td><td><StatusBadge status={t.status} /></td><td>{t.fee == null ? "—" : kes(t.fee)}</td><td>{when(t.created_at, false)}</td></tr>)}
          </tbody></table>}
        </div>
        {d.is_admin && <>
          <Statement orgId={d.organization.id} />
          <div className="card scroll"><h3>{tr("Members")}</h3>
            <table><tbody>{d.members.map((x) => <tr key={x.profile_id}><td><b>{x.name ?? x.email}</b><br /><small>{x.email}</small></td><td>{tr(x.role === "org_admin" ? "Organisation admin" : "Member")}</td><td>{x.department}</td>
              <td><button className="chip" onClick={() => act(() => rpc("remove_org_member", { p_org: d.organization.id, p_profile: x.profile_id }), tr("Member removed."))}>{tr("Remove")}</button></td></tr>)}</tbody></table>
            <p className="muted mt">{tr("Members first create their own EHUDUMA account, then you add them by email.")}</p>
            <div className="toolbar">
              <input aria-label={tr("Email")} type="email" placeholder={tr("Email")} value={m.email} onChange={(e) => setM({ ...m, email: e.target.value })} />
              <input aria-label={tr("Department")} placeholder={tr("Department")} value={m.department} onChange={(e) => setM({ ...m, department: e.target.value })} />
              <select aria-label={tr("Role")} value={m.role} onChange={(e) => setM({ ...m, role: e.target.value })}><option value="member">{tr("Member")}</option><option value="org_admin">{tr("Organisation admin")}</option></select>
              <button className="btn sm" disabled={!m.email} onClick={() => act(() => rpc("add_org_member", { p_org: d.organization.id, p_email: m.email, p_role: m.role, p_department: m.department || null }).then(() => setM({ ...m, email: "", department: "" })), tr("Member added."))}>{tr("Add member")}</button>
            </div>
          </div>
        </>}
      </>}
    </div>
  );
}

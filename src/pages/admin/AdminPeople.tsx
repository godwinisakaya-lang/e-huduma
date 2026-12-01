import { useEffect, useState, type FormEvent } from "react";
import { Link, Route, Routes, useParams } from "react-router-dom";
import { callFunction, rpc, supabase, toApiError } from "../../lib/db";
import { useAuth } from "../../lib/auth";
import { kes, when } from "../../lib/api";
import { COUNTIES } from "../../lib/contact";
import { ErrorNote, StatusBadge } from "../../components/ticket/TicketBits";
import { AgentApplications } from "./AdminNetwork";

const PAGE = 25;

function CustomerList() {
  const [rows, setRows] = useState<any[]>([]); const [count, setCount] = useState(0); const [page, setPage] = useState(0); const [q, setQ] = useState(""); const [term, setTerm] = useState("");
  useEffect(() => {
    let x = supabase.from("customers").select("id,full_name,phone,email,county,profile_id,is_restricted,created_at", { count: "exact" });
    const t = term.replace(/[%,()*]/g, "").trim();
    if (t) x = x.or(`full_name.ilike.%${t}%,phone.ilike.%${t.replace(/\D/g, "") || t}%,email.ilike.%${t}%`);
    x.order("created_at", { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1).then(({ data, count: c }) => { setRows(data ?? []); setCount(c ?? 0); });
  }, [page, term]);
  return (
    <div className="card scroll">
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); setPage(0); setTerm(q); }}><input aria-label="Search customers" placeholder="Name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn sm">Search</button></form>
      <table><thead><tr><th>Customer</th><th>Phone</th><th>Account</th><th>Since</th><th /></tr></thead><tbody>
        {rows.map((c) => <tr key={c.id}><td><b>{c.full_name}</b>{c.is_restricted && <> <span className="pill tone-action">restricted</span></>}<br /><small>{c.email}</small></td><td>+{c.phone}</td>
          <td>{c.profile_id ? "Registered" : "Guest"}</td><td>{when(c.created_at, false)}</td><td><Link className="btn sm ghost" to={`/admin/customers/${c.id}`}>Open</Link></td></tr>)}
      </tbody></table>
      <div className="pager"><span>{count} customers</span><button className="btn sm ghost" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button><button className="btn sm ghost" disabled={(page + 1) * PAGE >= count} onClick={() => setPage(page + 1)}>Next</button></div>
    </div>
  );
}

function CustomerProfile() {
  const { id = "" } = useParams(); const { can } = useAuth();
  const [c, setC] = useState<any>(null); const [tickets, setTickets] = useState<any[]>([]); const [pays, setPays] = useState<any[]>([]); const [err, setErr] = useState<unknown>(null);
  const load = () => {
    supabase.from("customers").select("*").eq("id", id).single().then(({ data }) => setC(data));
    supabase.from("tickets").select("id,ref,service_name,status,created_at").eq("customer_id", id).order("created_at", { ascending: false }).then(({ data }) => setTickets(data ?? []));
    supabase.from("payments").select("id,amount,status,receipt_number,paid_at").eq("customer_id", id).then(({ data }) => setPays(data ?? []));
  };
  useEffect(load, [id]);
  if (!c) return <p>Loading…</p>;
  async function restrict() {
    const reason = c.is_restricted ? null : prompt("Reason for restricting this customer (recorded in the audit log)");
    if (!c.is_restricted && !reason) return;
    const { error } = await supabase.from("customers").update({ is_restricted: !c.is_restricted, restriction_reason: reason }).eq("id", id);
    if (error) setErr(toApiError(error)); else load();
  }
  return (
    <div className="stack">
      <p><Link to="/admin/customers">← Customers</Link></p><ErrorNote error={err} />
      <div className="card"><h3>{c.full_name}</h3>
        <dl className="kv"><dt>Phone</dt><dd>+{c.phone}</dd><dt>Email</dt><dd>{c.email ?? "—"}</dd><dt>County</dt><dd>{c.county ?? "—"}</dd>
          <dt>Account</dt><dd>{c.profile_id ? "Registered (verified login)" : "Guest"}</dd><dt>Prefers</dt><dd>{c.preferred_contact ?? "—"}</dd>
          <dt>Restriction</dt><dd>{c.is_restricted ? `Restricted: ${c.restriction_reason}` : "None"}</dd></dl>
        {can("customers.manage") && <div className="mt"><button className="btn sm ghost" onClick={restrict}>{c.is_restricted ? "Lift restriction" : "Restrict customer"}</button></div>}
      </div>
      <div className="card scroll"><h3>Requests</h3><table><tbody>{tickets.map((t) => <tr key={t.id}><td><Link to={`/admin/tickets/${t.id}`}>{t.ref}</Link></td><td>{t.service_name}</td><td><StatusBadge status={t.status} /></td><td>{when(t.created_at)}</td></tr>)}</tbody></table></div>
      <div className="card"><h3>Payments</h3>{pays.length ? <ul>{pays.map((p) => <li key={p.id}>{kes(p.amount)} · {p.status} · {p.receipt_number ?? ""} {when(p.paid_at)}</li>)}</ul> : <p className="muted">None.</p>}</div>
    </div>
  );
}
export function AdminCustomers() { return <Routes><Route index element={<CustomerList />} /><Route path=":id" element={<CustomerProfile />} /></Routes>; }

export function AdminStaff() {
  const { access } = useAuth();
  const [staff, setStaff] = useState<any[]>([]); const [depts, setDepts] = useState<{ id: string; name: string }[]>([]);
  const [err, setErr] = useState<unknown>(null); const [ok, setOk] = useState("");
  const [inv, setInv] = useState({ email: "", full_name: "", display_name: "", role: "agent", employee_code: "", county: "", department_ids: [] as string[] });
  const [perf, setPerf] = useState<Record<string, any>>({});
  const load = async () => {
    const { data, error } = await supabase.from("agents").select("*, profiles(full_name,email,role,status), agent_departments(department_id)").order("display_name");
    if (error) setErr(toApiError(error)); setStaff(data ?? []);
  };
  useEffect(() => {
    load(); supabase.from("departments").select("id,name").order("name").then(({ data }) => setDepts(data ?? []));
    const to = new Date(); const from = new Date(Date.now() - 30 * 86400000);
    rpc<any>("report_summary", { p_from: from.toISOString().slice(0, 10), p_to: to.toISOString().slice(0, 10) })
      .then((r) => setPerf(Object.fromEntries((r.agents ?? []).map((a: any) => [a.agent, a])))).catch(() => {});
  }, []);
  async function invite(e: FormEvent) {
    e.preventDefault(); setErr(null); setOk("");
    try { await callFunction("admin-staff", { body: inv }); setOk(`Invitation sent to ${inv.email}. They set a password and enrol MFA on first sign-in.`); setInv({ ...inv, email: "", full_name: "", display_name: "", employee_code: "" }); load(); }
    catch (x) { setErr(x); }
  }
  const run = async (fn: () => PromiseLike<{ error: any } | unknown>, msg: string) => {
    setErr(null); setOk("");
    try { const r: any = await fn(); if (r?.error) throw r.error; setOk(msg); load(); } catch (x) { setErr(toApiError(x)); }
  };
  async function toggleDept(a: any, d: string) {
    const has = a.agent_departments.some((x: any) => x.department_id === d);
    await run(() => has ? supabase.from("agent_departments").delete().eq("agent_id", a.profile_id).eq("department_id", d)
                        : supabase.from("agent_departments").insert({ agent_id: a.profile_id, department_id: d }), "Departments updated.");
  }
  return (
    <div className="stack">
      {ok && <div className="ok">{ok}</div>}<ErrorNote error={err} />
      <div className="card scroll"><h3>Agents and staff</h3>
        <table><thead><tr><th>Name</th><th>Role</th><th>Departments</th><th>Coverage</th><th>Last 30 days</th><th>Status</th></tr></thead><tbody>
          {staff.map((a) => { const p = perf[a.display_name]; return (
            <tr key={a.profile_id}>
              <td><b>{a.display_name}</b><br /><small>{a.profiles?.email}</small><br /><small className="muted">{a.employee_code}{a.referral_code ? ` · ref ${a.referral_code}` : ""}</small></td>
              <td><select aria-label="Role" value={a.profiles?.role} disabled={a.profile_id === access?.user_id} onChange={(e) => run(() => rpc("set_user_role", { p_user: a.profile_id, p_role: e.target.value }), "Role changed.")}>
                {["agent", "supervisor", "finance", "admin", "customer"].map((r) => <option key={r}>{r}</option>)}</select></td>
              <td>{depts.map((d) => <label key={d.id} style={{ display: "flex", gap: 6, fontWeight: 400, margin: 0, fontSize: 13 }}><input type="checkbox" style={{ width: "auto" }} checked={a.agent_departments.some((x: any) => x.department_id === d.id)} onChange={() => toggleDept(a, d.id)} />{d.name}</label>)}</td>
              <td><select aria-label="County" value={a.county ?? ""} onChange={(e) => run(() => supabase.from("agents").update({ county: e.target.value || null }).eq("profile_id", a.profile_id), "County updated.")}><option value="">—</option>{COUNTIES.map((c) => <option key={c}>{c}</option>)}</select>
                <br /><small className="muted">{a.verification_status}</small></td>
              <td><small>{p ? `${p.assigned} assigned · ${p.completed} done${p.avg_hours ? ` · ${p.avg_hours}h avg` : ""}${p.rating ? ` · ★${p.rating}` : ""}` : "—"}</small></td>
              <td><button className="btn sm ghost" disabled={a.profile_id === access?.user_id} onClick={() => run(() => rpc("set_user_status", { p_user: a.profile_id, p_status: a.profiles?.status === "active" ? "suspended" : "active" }), "Status changed.")}>{a.profiles?.status === "active" ? "Deactivate" : "Activate"}</button></td>
            </tr>); })}
        </tbody></table>
        <p className="muted">Every change here is written to the audit log with your name.</p>
      </div>
      <AgentApplications onInvite={(a) => { setInv({ ...inv, email: a.email, full_name: a.full_name, display_name: a.full_name.split(" ")[0] + " " + (a.full_name.split(" ")[1]?.[0] ?? "") + ".", county: a.county, role: "agent" }); setTimeout(() => document.getElementById("ie")?.focus(), 50); }} />
      <form className="card" onSubmit={invite}>
        <h3>Invite a staff member</h3>
        <p className="muted">New agents get a referral code automatically (their initials plus digits) so they can share links like /request?ref=CODE.</p>
        <div className="row">
          <div><label htmlFor="ie">Email</label><input id="ie" type="email" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} /></div>
          <div><label htmlFor="if">Full name</label><input id="if" value={inv.full_name} onChange={(e) => setInv({ ...inv, full_name: e.target.value })} /></div>
          <div><label htmlFor="id">Display name shown to customers</label><input id="id" maxLength={60} value={inv.display_name} onChange={(e) => setInv({ ...inv, display_name: e.target.value })} placeholder="e.g. Kevin K." /></div>
          <div><label htmlFor="ir">Role</label><select id="ir" value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value })}><option value="agent">Agent</option><option value="supervisor">Supervisor</option><option value="finance">Finance</option><option value="admin">Administrator</option></select></div>
          <div><label htmlFor="ic">Employee code</label><input id="ic" value={inv.employee_code} onChange={(e) => setInv({ ...inv, employee_code: e.target.value.toUpperCase() })} /></div>
          <div><label htmlFor="icn">County</label><select id="icn" value={inv.county} onChange={(e) => setInv({ ...inv, county: e.target.value })}><option value="">—</option>{COUNTIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        </div>
        <label>Departments</label>
        <div className="chips">{depts.map((d) => <button type="button" key={d.id} className={"chip" + (inv.department_ids.includes(d.id) ? " on" : "")} onClick={() => setInv({ ...inv, department_ids: inv.department_ids.includes(d.id) ? inv.department_ids.filter((x) => x !== d.id) : [...inv.department_ids, d.id] })}>{d.name}</button>)}</div>
        <button className="btn" disabled={!inv.email || !(inv.display_name || inv.full_name)}>Send invitation</button>
      </form>
    </div>
  );
}

export function AdminDepartments() {
  const [rows, setRows] = useState<any[]>([]); const [edit, setEdit] = useState<any>(null); const [err, setErr] = useState<unknown>(null);
  const load = () => supabase.from("departments").select("*, agent_departments(agent_id)").order("name").then(({ data }) => setRows(data ?? []));
  useEffect(() => { load(); }, []);
  async function save() {
    const { agent_departments, ...row } = edit;
    const { error } = await supabase.from("departments").upsert(row);
    if (error) setErr(toApiError(error)); else { setEdit(null); load(); }
  }
  return (
    <div className="stack">
      <ErrorNote error={err} />
      <div className="card scroll"><div className="portal-head"><h3 style={{ margin: 0 }}>Departments</h3><button className="btn sm" onClick={() => setEdit({ code: "", name: "", description: "", active: true })}>New department</button></div>
        <table><thead><tr><th>Department</th><th>Agents</th><th>Status</th><th /></tr></thead><tbody>
          {rows.map((d) => <tr key={d.id}><td><b>{d.name}</b><br /><small className="muted">{d.description}</small></td><td>{d.agent_departments?.length ?? 0}</td>
            <td><span className={"pill " + (d.active ? "tone-done" : "tone-stopped")}>{d.active ? "Active" : "Disabled"}</span></td><td><button className="btn sm ghost" onClick={() => setEdit(d)}>Edit</button></td></tr>)}
        </tbody></table></div>
      {edit && <div className="card"><h3>{edit.id ? "Edit department" : "New department"}</h3>
        <div className="row"><div><label htmlFor="dn">Name</label><input id="dn" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value, code: edit.id ? edit.code : e.target.value.toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) })} /></div>
          <div><label htmlFor="da">Status</label><select id="da" value={edit.active ? "1" : "0"} onChange={(e) => setEdit({ ...edit, active: e.target.value === "1" })}><option value="1">Active</option><option value="0">Disabled</option></select></div></div>
        <label htmlFor="dd">Description</label><input id="dd" maxLength={500} value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
        <div className="hero-cta mt"><button className="btn" disabled={edit.name.trim().length < 2} onClick={save}>Save</button><button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button></div></div>}
    </div>
  );
}

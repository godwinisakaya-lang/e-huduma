import { useEffect, useState } from "react";
import { rpc, supabase, toApiError } from "../../lib/db";
import { kes, when } from "../../lib/api";
import { ErrorNote } from "../../components/ticket/TicketBits";

/** Organisation accounts: approve, suspend, and record subscription plans. */
export function AdminOrganizations() {
  const [rows, setRows] = useState<any[]>([]); const [err, setErr] = useState<unknown>(null); const [ok, setOk] = useState("");
  const [plan, setPlan] = useState<{ org: string; plan_name: string; monthly_fee: string; included_requests: string } | null>(null);
  const load = () => supabase.from("organizations").select("*, organization_members(profile_id, member_role), subscriptions(id, plan_name, monthly_fee, status, starts_on)")
    .order("created_at", { ascending: false }).then(({ data, error }) => { if (error) setErr(toApiError(error)); setRows(data ?? []); });
  useEffect(() => { load(); }, []);
  const act = async (fn: () => PromiseLike<any>, msg: string) => { setErr(null); setOk(""); try { const r = await fn(); if (r?.error) throw r.error; setOk(msg); load(); } catch (x) { setErr(toApiError(x)); } };
  return (
    <div className="stack">
      {ok && <div className="ok">{ok}</div>}<ErrorNote error={err} />
      <div className="card scroll"><h3>Organisations</h3>
        {rows.length === 0 ? <p className="muted">No organisations yet. Customers register them from Account → Organisation.</p> : (
          <table><thead><tr><th>Organisation</th><th>Type</th><th>Members</th><th>Plan</th><th>Status</th><th /></tr></thead><tbody>
            {rows.map((o) => <tr key={o.id}>
              <td><b>{o.name}</b><br /><small>{o.registration_number} {o.email} {o.phone ? "+" + o.phone : ""}</small><br /><small className="muted">{o.county} · {when(o.created_at, false)}</small></td>
              <td>{o.org_type}</td><td>{o.organization_members?.length ?? 0}</td>
              <td>{(o.subscriptions ?? []).filter((s: any) => ["trial", "active"].includes(s.status)).map((s: any) => <div key={s.id}>{s.plan_name} · {kes(s.monthly_fee)}/mo</div>)}</td>
              <td><span className={"pill " + (o.status === "active" ? "tone-done" : o.status === "pending" ? "tone-action" : "tone-stopped")}>{o.status}</span></td>
              <td className="nowrap">
                {o.status !== "active" && <button className="btn sm" onClick={() => act(() => rpc("set_organization_status", { p_org: o.id, p_status: "active" }), "Organisation activated.")}>Activate</button>}{" "}
                {o.status === "active" && <button className="btn sm ghost" onClick={() => act(() => rpc("set_organization_status", { p_org: o.id, p_status: "suspended" }), "Organisation suspended.")}>Suspend</button>}{" "}
                <button className="chip" onClick={() => setPlan({ org: o.id, plan_name: "", monthly_fee: "", included_requests: "" })}>Set plan</button>
              </td></tr>)}
          </tbody></table>
        )}
      </div>
      {plan && <div className="card"><h3>Monthly service package</h3>
        <div className="row">
          <div><label htmlFor="pn">Plan name</label><input id="pn" value={plan.plan_name} onChange={(e) => setPlan({ ...plan, plan_name: e.target.value })} /></div>
          <div><label htmlFor="pf">Monthly fee (KSh)</label><input id="pf" inputMode="decimal" value={plan.monthly_fee} onChange={(e) => setPlan({ ...plan, monthly_fee: e.target.value })} /></div>
          <div><label htmlFor="pi">Included requests (optional)</label><input id="pi" inputMode="numeric" value={plan.included_requests} onChange={(e) => setPlan({ ...plan, included_requests: e.target.value })} /></div>
        </div>
        <p className="muted">Packages are agreed with each organisation. The previous active package is ended when you save a new one.</p>
        <div className="hero-cta mt"><button className="btn" disabled={!plan.plan_name || !(Number(plan.monthly_fee) >= 0) || plan.monthly_fee === ""} onClick={() => act(async () => {
          await supabase.from("subscriptions").update({ status: "cancelled", ends_on: new Date().toISOString().slice(0, 10) }).eq("organization_id", plan.org).in("status", ["trial", "active"]);
          const r = await supabase.from("subscriptions").insert({ organization_id: plan.org, plan_name: plan.plan_name, monthly_fee: Number(plan.monthly_fee), included_requests: plan.included_requests ? Number(plan.included_requests) : null });
          setPlan(null); return r;
        }, "Package saved.")}>Save package</button><button className="btn ghost" onClick={() => setPlan(null)}>Cancel</button></div>
      </div>}
    </div>
  );
}

/** Applications to join the agent network. "Invite" pre-fills the staff invitation form. */
export function AgentApplications({ onInvite }: { onInvite: (a: { email: string; full_name: string; county: string }) => void }) {
  const [rows, setRows] = useState<any[]>([]); const [status, setStatus] = useState("pending"); const [err, setErr] = useState<unknown>(null);
  const load = () => supabase.from("agent_applications").select("*").eq("status", status).order("created_at", { ascending: false }).limit(100).then(({ data }) => setRows(data ?? []));
  useEffect(() => { load(); }, [status]);
  const review = async (id: string, s: string) => { const notes = s === "rejected" ? prompt("Reason (kept internally)") ?? "" : ""; try { await rpc("review_agent_application", { p_id: id, p_status: s, p_notes: notes }); load(); } catch (x) { setErr(x); } };
  return (
    <div className="card scroll">
      <div className="portal-head"><h3 style={{ margin: 0 }}>Agent applications</h3>
        <select aria-label="Application status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 200 }}>{["pending", "shortlisted", "approved", "rejected"].map((s) => <option key={s}>{s}</option>)}</select></div>
      <ErrorNote error={err} />
      {rows.length === 0 ? <p className="muted">None. The public form is at /agents/apply.</p> : (
        <table><thead><tr><th>Applicant</th><th>Area</th><th>Experience</th><th /></tr></thead><tbody>
          {rows.map((a) => <tr key={a.id}><td><b>{a.full_name}</b><br /><small>+{a.phone} · {a.email}</small><br /><small className="muted">{when(a.created_at)}</small></td>
            <td>{a.county}{a.sub_county ? ` / ${a.sub_county}` : ""}<br /><small>{a.coverage}</small>{a.has_cyber_premises && <><br /><span className="pill">has premises</span></>}</td>
            <td><small>{a.experience}</small>{a.review_notes && <><br /><small className="muted">Notes: {a.review_notes}</small></>}</td>
            <td className="nowrap">
              {a.status === "pending" && <button className="chip" onClick={() => review(a.id, "shortlisted")}>Shortlist</button>}{" "}
              {a.status !== "approved" && <button className="btn sm" onClick={async () => { await review(a.id, "approved"); onInvite({ email: a.email, full_name: a.full_name, county: a.county }); }}>Approve & invite</button>}{" "}
              {a.status !== "rejected" && a.status !== "approved" && <button className="chip" onClick={() => review(a.id, "rejected")}>Reject</button>}
            </td></tr>)}
        </tbody></table>
      )}
    </div>
  );
}

/** Referral commissions: approve, then record the payout reference. */
export function Commissions() {
  const [rows, setRows] = useState<any[]>([]); const [status, setStatus] = useState("pending"); const [sel, setSel] = useState<number[]>([]);
  const [err, setErr] = useState<unknown>(null); const [ok, setOk] = useState("");
  const load = () => supabase.from("agent_commissions").select("*, agents(display_name, referral_code), tickets(ref)").eq("status", status).order("created_at", { ascending: false }).limit(200)
    .then(({ data }) => { setRows(data ?? []); setSel([]); });
  useEffect(() => { load(); }, [status]);
  const run = async (s: string) => {
    const ref = s === "paid" ? prompt("M-Pesa B2C / bank payout reference") : null; if (s === "paid" && !ref) return;
    setErr(null); setOk("");
    try { const n = await rpc<number>("update_commissions", { p_ids: sel, p_status: s, p_reference: ref }); setOk(`${n} commission(s) updated.`); load(); } catch (x) { setErr(x); }
  };
  const total = rows.filter((r) => sel.includes(r.id)).reduce((a, r) => a + Number(r.amount), 0);
  return (
    <div className="card scroll">
      <div className="portal-head"><h3 style={{ margin: 0 }}>Agent referral commissions</h3>
        <select aria-label="Commission status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 200 }}>{["pending", "approved", "paid", "void"].map((s) => <option key={s}>{s}</option>)}</select></div>
      {ok && <div className="ok">{ok}</div>}<ErrorNote error={err} />
      <p className="muted">Earned automatically when a referred customer's payment is verified (rate in Settings: referrals.commission_percent). Approve, pay the agent outside the system, then record the reference.</p>
      {rows.length === 0 ? <p className="muted">None.</p> : <table><thead><tr><th /><th>Agent</th><th>Ticket</th><th>Rate</th><th>Amount</th><th>Date</th><th>Payout</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.id}><td><input type="checkbox" style={{ width: "auto" }} aria-label="Select" checked={sel.includes(r.id)} onChange={(e) => setSel(e.target.checked ? [...sel, r.id] : sel.filter((x) => x !== r.id))} /></td>
          <td>{r.agents?.display_name} <small className="muted">{r.agents?.referral_code}</small></td><td>{r.tickets?.ref}</td><td>{r.rate_percent}%</td><td>{kes(r.amount)}</td><td>{when(r.created_at, false)}</td><td><small>{r.payout_reference}</small></td></tr>)}
      </tbody></table>}
      {sel.length > 0 && <div className="hero-cta mt"><span>{sel.length} selected · {kes(total)}</span>
        {status === "pending" && <button className="btn sm" onClick={() => run("approved")}>Approve</button>}
        {status === "approved" && <button className="btn sm" onClick={() => run("paid")}>Mark paid…</button>}
        {(status === "pending" || status === "approved") && <button className="btn sm ghost" onClick={() => run("void")}>Void</button>}</div>}
    </div>
  );
}

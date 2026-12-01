import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useParams } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { rpc, supabase } from "../../lib/db";
import { kes } from "../../lib/api";
import { useSeo } from "../../lib/useSeo";
import { StaffGate } from "../../components/portal/Gates";
import StaffTicketPanel from "../../components/portal/StaffTicketPanel";
import TicketTable from "../../components/portal/TicketTable";
import { ErrorNote } from "../../components/ticket/TicketBits";

interface AgentDash { assigned_open: number; new_assignments: number; awaiting_customer: number; urgent: number; overdue: number;
  completed_total: number; completed_today: number; department_queue: number; avg_rating: number | null; avg_resolution_hours: number | null }

function Dashboard() {
  const [d, setD] = useState<AgentDash | null>(null); const [err, setErr] = useState<unknown>(null);
  useEffect(() => { rpc<AgentDash>("agent_dashboard").then(setD).catch(setErr); }, []);
  const tile = (n: number | null | undefined, label: string, alert = false) => <div className="card"><div className="stat" style={{ color: alert && n ? "var(--red)" : undefined }}>{n ?? "—"}</div>{label}</div>;
  return (
    <div className="stack">
      <ErrorNote error={err} />
      {d && <div className="grid">
        {tile(d.assigned_open, "My open tickets")}{tile(d.new_assignments, "New assignments", true)}{tile(d.awaiting_customer, "Awaiting customer")}
        {tile(d.urgent, "Urgent / high", true)}{tile(d.overdue, "Overdue", true)}{tile(d.department_queue, "Unassigned in my departments")}
        {tile(d.completed_today, "Completed today")}{tile(d.completed_total, "Completed (all time)")}
        {tile(d.avg_rating, "Average rating (of 5)")}{tile(d.avg_resolution_hours, "Avg resolution (hours)")}
      </div>}
      <h3>My tickets</h3>
      <TicketTable base={{ scope: "mine" }} initial={{ status: "open" }} linkTo={(id) => `/agent/tickets/${id}`} />
    </div>
  );
}

function MyCommissions() {
  const { access } = useAuth();
  const [me, setMe] = useState<{ referral_code: string | null; county: string | null } | null>(null);
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    if (!access) return;
    supabase.from("agents").select("referral_code, county").eq("profile_id", access.user_id).maybeSingle().then(({ data }) => setMe(data as any));
    supabase.from("agent_commissions").select("*, tickets(ref, service_name)").eq("agent_id", access.user_id).order("created_at", { ascending: false }).then(({ data }) => setRows(data ?? []));
  }, [access?.user_id]);
  const link = me?.referral_code ? `${window.location.origin}/request?ref=${me.referral_code}` : "";
  const sum = (s: string) => rows.filter((r) => r.status === s).reduce((a, r) => a + Number(r.amount), 0);
  return (
    <div className="stack">
      <div className="card"><h3>Your referral link</h3>
        {link ? <><p><b>{me!.referral_code}</b></p><input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Referral link" />
          <p className="muted">Customers who submit through this link are linked to you. You earn commission once their EHUDUMA fee payment is verified.</p></>
          : <p className="muted">No referral code yet. Ask an administrator.</p>}
      </div>
      <div className="grid"><div className="card"><div className="stat">{kes(sum("pending"))}</div>Pending</div><div className="card"><div className="stat">{kes(sum("approved"))}</div>Approved, awaiting payout</div><div className="card"><div className="stat">{kes(sum("paid"))}</div>Paid</div></div>
      <div className="card scroll"><h3>Commission history</h3>{rows.length === 0 ? <p className="muted">None yet.</p> :
        <table><thead><tr><th>Ticket</th><th>Service</th><th>Amount</th><th>Status</th><th>Payout ref</th></tr></thead><tbody>
          {rows.map((r) => <tr key={r.id}><td>{r.tickets?.ref}</td><td>{r.tickets?.service_name}</td><td>{kes(r.amount)}</td><td><span className="pill">{r.status}</span></td><td><small>{r.payout_reference}</small></td></tr>)}
        </tbody></table>}</div>
    </div>
  );
}

function TicketRoute() { const { id = "" } = useParams(); return <><p><Link to="/agent">← Back</Link></p><StaffTicketPanel ticketId={id} /></>; }

export default function AgentPortal() {
  useSeo("Agent workspace", undefined, { noindex: true });
  const { access, signOut, can } = useAuth();
  const tab = ({ isActive }: { isActive: boolean }) => "chip" + (isActive ? " on" : "");
  return (
    <StaffGate title="Agent sign in">
      <section className="block"><div className="wrap">
        <div className="portal-head">
          <h2 style={{ margin: 0 }}>Agent workspace</h2>
          <span className="muted">{access?.display_name ?? access?.full_name} · {access?.role} · {access?.departments.map((d) => d.name).join(", ") || "no department"}</span>
        </div>
        <div className="tabs">
          <NavLink end className={tab} to="/agent">My work</NavLink>
          <NavLink className={tab} to="/agent/queue">Department queue</NavLink>
          <NavLink className={tab} to="/agent/awaiting">Awaiting customer</NavLink>
          <NavLink className={tab} to="/agent/commissions">My referrals</NavLink>
          {can("reports.view") && <Link className="chip" to="/admin">Admin</Link>}
          <button className="btn sm ghost" onClick={signOut}>Sign out</button>
        </div>
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="queue" element={<TicketTable base={{ scope: "queue" }} linkTo={(id) => `/agent/tickets/${id}`} />} />
          <Route path="awaiting" element={<TicketTable base={{ scope: "mine", status: "Awaiting Customer Information" }} linkTo={(id) => `/agent/tickets/${id}`} />} />
          <Route path="tickets/:id" element={<TicketRoute />} />
          <Route path="commissions" element={<MyCommissions />} />
        </Routes>
      </div></section>
    </StaffGate>
  );
}

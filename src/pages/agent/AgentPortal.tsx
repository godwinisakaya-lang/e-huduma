import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useParams } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { rpc } from "../../lib/db";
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
          {can("reports.view") && <Link className="chip" to="/admin">Admin</Link>}
          <button className="btn sm ghost" onClick={signOut}>Sign out</button>
        </div>
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="queue" element={<TicketTable base={{ scope: "queue" }} linkTo={(id) => `/agent/tickets/${id}`} />} />
          <Route path="awaiting" element={<TicketTable base={{ scope: "mine", status: "Awaiting Customer Information" }} linkTo={(id) => `/agent/tickets/${id}`} />} />
          <Route path="tickets/:id" element={<TicketRoute />} />
        </Routes>
      </div></section>
    </StaffGate>
  );
}

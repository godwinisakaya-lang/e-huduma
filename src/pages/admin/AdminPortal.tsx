import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Route, Routes, useParams } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { rpc, supabase } from "../../lib/db";
import { kes } from "../../lib/api";
import { useSeo } from "../../lib/useSeo";
import { StaffGate } from "../../components/portal/Gates";
import StaffTicketPanel from "../../components/portal/StaffTicketPanel";
import TicketTable from "../../components/portal/TicketTable";
import { ErrorNote } from "../../components/ticket/TicketBits";
import AdminServices from "./AdminServices";
import { AdminCustomers, AdminDepartments, AdminStaff } from "./AdminPeople";
import { AdminPayments, AdminReports } from "./AdminFinance";
import { AdminAudit, AdminFeedback, AdminSettings } from "./AdminOps";
import { AdminOrganizations } from "./AdminNetwork";

interface Overview { customers: number; registered_customers: number; tickets: number; new_today: number; new_unassigned: number; active: number; completed: number;
  overdue: number; revenue: number; gross_revenue: number; revenue_month: number; pending_payments: number; refunds: number; refunds_pending: number;
  avg_resolution_hours: number | null; satisfaction: number | null; reviews: number; open_complaints: number; failed_notifications: number; by_status: Record<string, number> | null }

function OverviewPage() {
  const [o, setO] = useState<Overview | null>(null); const [err, setErr] = useState<unknown>(null);
  useEffect(() => { rpc<Overview>("admin_overview").then(setO).catch(setErr); }, []);
  const tile = (v: ReactNode, label: string, to?: string, alert = false) => (
    <div className="card"><div className="stat" style={{ color: alert ? "var(--red)" : undefined }}>{v ?? "—"}</div>{to ? <Link to={to}>{label}</Link> : label}</div>);
  if (err) return <ErrorNote error={err} />;
  if (!o) return <p>Loading…</p>;
  return (
    <div className="stack">
      <div className="grid">
        {tile(o.customers, "Customers", "/admin/customers")}{tile(o.tickets, "Total tickets", "/admin/tickets")}{tile(o.new_today, "New today")}
        {tile(o.new_unassigned, "New & unassigned", "/admin/tickets", o.new_unassigned > 0)}{tile(o.active, "Active")}{tile(o.completed, "Completed")}
        {tile(o.overdue, "Overdue", "/admin/tickets", o.overdue > 0)}{tile(kes(o.revenue), "Net revenue (all time)", "/admin/payments")}
        {tile(kes(o.revenue_month), "Revenue this month")}{tile(o.pending_payments, "Awaiting payment")}{tile(kes(o.refunds), `Refunds (${o.refunds_pending} pending)`, "/admin/payments", o.refunds_pending > 0)}
        {tile(o.avg_resolution_hours, "Avg resolution (hours)")}{tile(o.satisfaction ? `${o.satisfaction} / 5` : "—", `Satisfaction (${o.reviews} reviews)`, "/admin/feedback")}
        {tile(o.open_complaints, "Open complaints", "/admin/feedback", o.open_complaints > 0)}{tile(o.failed_notifications, "Failed notifications", "/admin/settings", o.failed_notifications > 0)}
      </div>
      {o.by_status && <div className="card"><h3>Tickets by status</h3><div className="chips">{Object.entries(o.by_status).map(([s, n]) => <span className="pill" key={s}>{s}: {n}</span>)}</div></div>}
    </div>
  );
}

function TicketsPage() {
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  const [depts, setDepts] = useState<{ id: string; name: string }[]>([]);
  const [agents, setAgents] = useState<{ profile_id: string; display_name: string }[]>([]);
  useEffect(() => {
    supabase.from("service_categories").select("id,name").order("sort_order").then(({ data }) => setCats(data ?? []));
    supabase.from("departments").select("id,name").order("name").then(({ data }) => setDepts(data ?? []));
    supabase.from("agents").select("profile_id,display_name").order("display_name").then(({ data }) => setAgents(data ?? []));
  }, []);
  return <TicketTable base={{ scope: "all" }} categories={cats} departments={depts} agents={agents} linkTo={(id) => `/admin/tickets/${id}`} />;
}
function TicketRoute() { const { id = "" } = useParams(); return <><p><Link to="/admin/tickets">← All tickets</Link></p><StaffTicketPanel ticketId={id} /></>; }

export default function AdminPortal() {
  useSeo("Administrator", undefined, { noindex: true });
  const { can, signOut, access } = useAuth();
  const tab = ({ isActive }: { isActive: boolean }) => "chip" + (isActive ? " on" : "");
  const S = [
    ["/admin", "Overview", "reports.view"], ["/admin/tickets", "Tickets", "tickets.view_all"], ["/admin/customers", "Customers", "customers.view"], ["/admin/organizations", "Organisations", "organizations.manage"],
    ["/admin/staff", "Agents & staff", "agents.manage"], ["/admin/departments", "Departments", "departments.manage"], ["/admin/services", "Services", "services.manage"],
    ["/admin/payments", "Payments", "payments.view"], ["/admin/reports", "Reports", "reports.view"], ["/admin/feedback", "Reviews & complaints", "complaints.manage"],
    ["/admin/settings", "Settings", "settings.manage"], ["/admin/audit", "Audit log", "audit.view"],
  ] as const;
  return (
    <StaffGate title="Staff sign in">
      <section className="block"><div className="wrap">
        <div className="portal-head"><h2 style={{ margin: 0 }}>Administrator dashboard</h2>
          <span className="muted">{access?.full_name} · {access?.role} · <Link to="/agent">Agent workspace</Link> · <button className="chip" onClick={signOut}>Sign out</button></span></div>
        <nav className="tabs" aria-label="Admin sections">{S.filter(([, , p]) => can(p)).map(([to, l]) => <NavLink key={to} end={to === "/admin"} className={tab} to={to}>{l}</NavLink>)}</nav>
        {!can("reports.view") && !can("tickets.view_all") ? <p>Your role has no administrator sections. Use the <Link to="/agent">agent workspace</Link>.</p> : (
          <Routes>
            <Route index element={can("reports.view") ? <OverviewPage /> : <TicketsPage />} />
            <Route path="tickets" element={<TicketsPage />} />
            <Route path="tickets/:id" element={<TicketRoute />} />
            <Route path="customers/*" element={<AdminCustomers />} />
            <Route path="staff" element={<AdminStaff />} />
            <Route path="organizations" element={<AdminOrganizations />} />
            <Route path="departments" element={<AdminDepartments />} />
            <Route path="services/*" element={<AdminServices />} />
            <Route path="payments" element={<AdminPayments />} />
            <Route path="reports" element={<AdminReports />} />
            <Route path="feedback" element={<AdminFeedback />} />
            <Route path="settings" element={<AdminSettings />} />
            <Route path="audit" element={<AdminAudit />} />
          </Routes>
        )}
      </div></section>
    </StaffGate>
  );
}

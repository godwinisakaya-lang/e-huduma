import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase, toApiError } from "../../lib/db";
import { useAuth } from "../../lib/auth";
import { when } from "../../lib/api";
import { downloadCsv, toCsv } from "../../lib/csv";
import { STATUSES, type TicketRow } from "../../lib/types";
import { ErrorNote, StatusBadge } from "../ticket/TicketBits";

export interface TicketFilter { scope?: "mine" | "queue" | "all"; status?: string; category?: string; department?: string; agent?: string; from?: string; to?: string; q?: string; overdue?: boolean }
const PAGE = 25;

/** Server-side paginated, filterable ticket list (never loads every ticket into the browser). */
export default function TicketTable({ base, initial, categories, departments, agents, linkTo }: {
  base: TicketFilter; initial?: TicketFilter; linkTo: (id: string) => string;
  categories?: { id: string; name: string }[]; departments?: { id: string; name: string }[]; agents?: { profile_id: string; display_name: string }[];
}) {
  const { access, can } = useAuth();
  const [f, setF] = useState<TicketFilter>({ ...initial });
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<TicketRow[]>([]); const [count, setCount] = useState(0);
  const [err, setErr] = useState<unknown>(null); const [busy, setBusy] = useState(false);

  function query(withCount: boolean) {
    const all = { ...base, ...f };
    let x = supabase.from("ticket_list").select("*", withCount ? { count: "exact" } : undefined);
    if (all.scope === "mine") x = x.eq("assigned_agent_id", access?.user_id ?? "");
    if (all.scope === "queue") x = x.is("assigned_agent_id", null).eq("is_open", true);
    if (all.status === "open") x = x.eq("is_open", true); else if (all.status) x = x.eq("status", all.status);
    if (all.category) x = x.eq("category_id", all.category);
    if (all.department) x = x.eq("department_id", all.department);
    if (all.agent) x = x.eq("assigned_agent_id", all.agent);
    if (all.overdue) x = x.eq("is_overdue", true);
    if (all.from) x = x.gte("created_at", new Date(all.from + "T00:00:00+03:00").toISOString());
    if (all.to) x = x.lt("created_at", new Date(new Date(all.to + "T00:00:00+03:00").getTime() + 86400000).toISOString());
    const term = (all.q ?? "").trim().replace(/[%,()*]/g, "");
    if (term) x = /^EHD/i.test(term) ? x.ilike("ref", `${term.toUpperCase()}%`) : x.or(`customer_name.ilike.%${term}%,customer_phone.ilike.%${term.replace(/\D/g, "") || term}%,service_name.ilike.%${term}%`);
    return x;
  }

  useEffect(() => {
    let on = true; setBusy(true); setErr(null);
    query(true).order("created_at", { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1).then(({ data, count: c, error }) => {
      if (!on) return;
      if (error) setErr(toApiError(error)); else { setRows((data ?? []) as TicketRow[]); setCount(c ?? 0); }
      setBusy(false);
    });
    return () => { on = false; };
  }, [JSON.stringify(f), JSON.stringify(base), page]);

  async function exportCsv() {
    const { data, error } = await query(false).order("created_at", { ascending: false }).limit(5000);
    if (error) return setErr(toApiError(error));
    const r = (data ?? []) as TicketRow[];
    downloadCsv(`ehuduma-tickets-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(
      ["ref", "created_at", "customer", "phone", "category", "service", "department", "agent", "status", "priority", "payment_status", "fee", "completed_at"],
      r.map((t) => [t.ref, t.created_at, t.customer_name, t.customer_phone, t.category_name, t.service_name, t.department_name, t.agent_name, t.status, t.priority, t.payment_status, t.assistance_fee, t.completed_at])));
  }
  const set = (k: keyof TicketFilter, v: unknown) => { setPage(0); setF({ ...f, [k]: v || undefined }); };

  return (
    <div className="card scroll">
      <div className="toolbar">
        <form onSubmit={(e) => { e.preventDefault(); set("q", q); }} style={{ display: "flex", gap: 8, flex: "2 1 260px" }}>
          <input aria-label="Search tickets" placeholder="Ticket number, name, phone or service" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn sm">Search</button>
        </form>
        <select aria-label="Status" value={f.status ?? ""} onChange={(e) => set("status", e.target.value)}><option value="">All statuses</option><option value="open">All open</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        {categories && <select aria-label="Category" value={f.category ?? ""} onChange={(e) => set("category", e.target.value)}><option value="">All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        {departments && <select aria-label="Department" value={f.department ?? ""} onChange={(e) => set("department", e.target.value)}><option value="">All departments</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
        {agents && <select aria-label="Agent" value={f.agent ?? ""} onChange={(e) => set("agent", e.target.value)}><option value="">All agents</option>{agents.map((a) => <option key={a.profile_id} value={a.profile_id}>{a.display_name}</option>)}</select>}
        <input aria-label="From date" type="date" value={f.from ?? ""} onChange={(e) => set("from", e.target.value)} />
        <input aria-label="To date" type="date" value={f.to ?? ""} onChange={(e) => set("to", e.target.value)} />
        <label style={{ display: "flex", gap: 6, alignItems: "center", margin: 0, fontWeight: 400, flex: "0 0 auto" }}><input type="checkbox" style={{ width: "auto" }} checked={!!f.overdue} onChange={(e) => set("overdue", e.target.checked)} />Overdue</label>
        {can("tickets.export") && <button className="btn sm ghost" onClick={exportCsv}>Export CSV</button>}
      </div>
      <ErrorNote error={err} />
      {busy && !rows.length ? <p>Loading…</p> : rows.length === 0 ? <p>No tickets match.</p> : (
        <table><thead><tr><th>Ticket</th><th>Customer</th><th>Service</th><th>Status</th><th>Agent</th><th>Created</th><th /></tr></thead><tbody>
          {rows.map((t) => (
            <tr key={t.id} className={t.is_overdue ? "overdue" : ""}>
              <td className="nowrap"><b>{t.ref}</b>{t.priority !== "normal" && <><br /><span className={`pill prio-${t.priority}`}>{t.priority}</span></>}</td>
              <td>{t.customer_name}<br /><small>+{t.customer_phone}</small></td>
              <td>{t.service_name}<br /><small>{t.department_name}</small></td>
              <td><StatusBadge status={t.status} tone={t.tone} />{t.is_overdue && <><br /><small className="err">overdue</small></>}</td>
              <td>{t.agent_name ?? <span className="muted">—</span>}</td>
              <td className="nowrap">{when(t.created_at)}</td>
              <td><Link className="btn sm ghost" to={linkTo(t.id)}>Open</Link></td>
            </tr>
          ))}
        </tbody></table>
      )}
      <div className="pager">
        <span>{count ? `${page * PAGE + 1}–${Math.min(count, page * PAGE + PAGE)} of ${count}` : ""}</span>
        <button className="btn sm ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
        <button className="btn sm ghost" disabled={(page + 1) * PAGE >= count} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}

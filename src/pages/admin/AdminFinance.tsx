import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { rpc, supabase, toApiError } from "../../lib/db";
import { useAuth } from "../../lib/auth";
import { kes, when } from "../../lib/api";
import { downloadCsv, toCsv } from "../../lib/csv";
import { ErrorNote } from "../../components/ticket/TicketBits";
import { Commissions } from "./AdminNetwork";

const PAGE = 25;

export function AdminPayments() {
  const { can } = useAuth();
  const [rows, setRows] = useState<any[]>([]); const [count, setCount] = useState(0); const [page, setPage] = useState(0); const [status, setStatus] = useState("");
  const [refunds, setRefunds] = useState<any[]>([]); const [tx, setTx] = useState<any[]>([]);
  const [err, setErr] = useState<unknown>(null); const [ok, setOk] = useState("");
  const load = () => {
    let q = supabase.from("payments").select("*, tickets(ref,service_name,customer_name)", { count: "exact" });
    if (status) q = q.eq("status", status);
    q.order("created_at", { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1).then(({ data, count: c, error }) => { if (error) setErr(toApiError(error)); setRows(data ?? []); setCount(c ?? 0); });
    supabase.from("refunds").select("*, tickets(ref)").order("created_at", { ascending: false }).limit(50).then(({ data }) => setRefunds(data ?? []));
    supabase.from("payment_transactions").select("id,checkout_request_id,status,result_code,result_desc,mpesa_receipt,amount,phone,callback_count,verified_via_query,created_at")
      .order("created_at", { ascending: false }).limit(30).then(({ data }) => setTx(data ?? []));
  };
  useEffect(load, [page, status]);
  const act = async (fn: () => Promise<unknown>, msg: string) => { setErr(null); setOk(""); try { await fn(); setOk(msg); load(); } catch (x) { setErr(x); } };
  return (
    <div className="stack">
      {ok && <div className="ok">{ok}</div>}<ErrorNote error={err} />
      <div className="card scroll">
        <div className="toolbar"><select aria-label="Payment status" value={status} onChange={(e) => { setPage(0); setStatus(e.target.value); }}><option value="">All payments</option>{["pending", "paid", "failed", "cancelled", "partially_refunded", "refunded"].map((s) => <option key={s}>{s}</option>)}</select>
          <button className="btn sm ghost" onClick={() => downloadCsv("ehuduma-payments.csv", toCsv(["created_at", "ticket", "customer", "amount", "status", "receipt", "mpesa_receipt", "paid_at"],
            rows.map((p) => [p.created_at, p.tickets?.ref, p.tickets?.customer_name, p.amount, p.status, p.receipt_number, p.mpesa_receipt, p.paid_at])))}>Export page</button></div>
        <p className="muted">Only EHUDUMA assistance fees are collected here. Official government fees are never collected through this system.</p>
        <table><thead><tr><th>Ticket</th><th>Amount</th><th>Status</th><th>Receipt</th><th>M-Pesa</th><th>Paid</th><th /></tr></thead><tbody>
          {rows.map((p) => <tr key={p.id}><td><b>{p.tickets?.ref}</b><br /><small>{p.tickets?.customer_name}</small></td><td>{kes(p.amount)}</td><td><span className="pill">{p.status}</span></td>
            <td>{p.receipt_number}</td><td>{p.mpesa_receipt}</td><td>{when(p.paid_at)}</td>
            <td>{can("payments.refund_request") && ["paid", "partially_refunded"].includes(p.status) && <button className="btn sm ghost" onClick={() => {
              const amt = prompt(`Refund amount (max ${p.amount})`, String(p.amount)); if (!amt) return; const reason = prompt("Reason for the refund"); if (!reason) return;
              act(() => rpc("request_refund", { p_payment: p.id, p_amount: Number(amt), p_reason: reason }), "Refund requested. Another finance user must process it.");
            }}>Refund…</button>}</td></tr>)}
        </tbody></table>
        <div className="pager"><span>{count} payments</span><button className="btn sm ghost" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button><button className="btn sm ghost" disabled={(page + 1) * PAGE >= count} onClick={() => setPage(page + 1)}>Next</button></div>
      </div>
      <div className="card scroll"><h3>Refunds</h3>
        {refunds.length === 0 ? <p className="muted">No refunds.</p> : <table><thead><tr><th>Ticket</th><th>Amount</th><th>Reason</th><th>Status</th><th>Reference</th><th /></tr></thead><tbody>
          {refunds.map((r) => <tr key={r.id}><td>{r.tickets?.ref}</td><td>{kes(r.amount)}</td><td>{r.reason}</td><td><span className="pill">{r.status}</span></td><td>{r.external_reference}</td>
            <td className="nowrap">{r.status === "requested" && can("payments.refund_process") && <>
              <button className="btn sm" onClick={() => { const ref = prompt("M-Pesa reversal / B2C reference (after sending the money)"); if (ref) act(() => rpc("process_refund", { p_refund: r.id, p_approve: true, p_external_reference: ref }), "Refund processed and customer notified."); }}>Mark processed</button>{" "}
              <button className="btn sm ghost" onClick={() => act(() => rpc("process_refund", { p_refund: r.id, p_approve: false, p_external_reference: null }), "Refund rejected.")}>Reject</button></>}</td></tr>)}
        </tbody></table>}
        <p className="muted">Refund money is sent through M-Pesa (reversal or B2C) outside this system, then recorded here with its reference. The person who requested a refund cannot process it.</p>
      </div>
      {can("payments.refund_process") && <Commissions />}
      <div className="card scroll"><h3>Latest M-Pesa transactions (reconciliation)</h3>
        <table><thead><tr><th>Started</th><th>Checkout ID</th><th>Amount</th><th>Status</th><th>Result</th><th>Receipt</th><th>Callbacks</th></tr></thead><tbody>
          {tx.map((t) => <tr key={t.id}><td>{when(t.created_at)}</td><td><small>{t.checkout_request_id}</small></td><td>{kes(t.amount)}</td><td><span className="pill">{t.status}</span>{t.verified_via_query && " ✓"}</td>
            <td><small>{t.result_code} {t.result_desc}</small></td><td>{t.mpesa_receipt}</td><td>{t.callback_count}</td></tr>)}
        </tbody></table>
      </div>
    </div>
  );
}

export function AdminReports() {
  const today = new Date().toISOString().slice(0, 10);
  const [range, setRange] = useState({ from: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), to: today });
  const [r, setR] = useState<any>(null); const [err, setErr] = useState<unknown>(null);
  const run = () => { setErr(null); rpc<any>("report_summary", { p_from: range.from, p_to: range.to }).then(setR).catch(setErr); };
  useEffect(run, []);
  const preset = (days: number) => setRange({ from: new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10), to: today });
  const table = (title: string, rows: any[], cols: [string, string][]) => (
    <div className="card scroll"><div className="portal-head"><h3 style={{ margin: 0 }}>{title}</h3>
      <button className="chip" onClick={() => downloadCsv(`ehuduma-${title.toLowerCase().replace(/\W+/g, "-")}-${range.from}-${range.to}.csv`, toCsv(cols.map((c) => c[1]), rows.map((x) => cols.map((c) => x[c[0]]))))}>CSV</button></div>
      {rows.length ? <table><thead><tr>{cols.map((c) => <th key={c[0]}>{c[1]}</th>)}</tr></thead><tbody>{rows.map((x, i) => <tr key={i}>{cols.map((c) => <td key={c[0]}>{c[0].includes("revenue") ? kes(x[c[0]]) : x[c[0]] ?? "—"}</td>)}</tr>)}</tbody></table> : <p className="muted">No data in this period.</p>}
    </div>);
  return (
    <div className="stack">
      <div className="card toolbar">
        <div><label htmlFor="rf">From</label><input id="rf" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></div>
        <div><label htmlFor="rt">To</label><input id="rt" type="date" value={range.to} max={today} onChange={(e) => setRange({ ...range, to: e.target.value })} /></div>
        <button className="btn sm" onClick={run}>Run report</button>
        <button className="chip" onClick={() => preset(1)}>Today</button><button className="chip" onClick={() => preset(7)}>7 days</button><button className="chip" onClick={() => preset(30)}>30 days</button>
      </div>
      <ErrorNote error={err} />
      {r && <>
        <div className="grid">
          <div className="card"><div className="stat">{r.completion_rate ?? "—"}%</div>Completion rate</div>
          <div className="card"><div className="stat">{r.satisfaction?.avg ?? "—"}</div>Satisfaction ({r.satisfaction?.count ?? 0} reviews)</div>
          <div className="card"><div className="stat">{kes((r.daily as any[]).reduce((s, d) => s + Number(d.revenue), 0))}</div>Revenue in period</div>
          <div className="card"><div className="stat">{(r.daily as any[]).reduce((s, d) => s + d.created, 0)}</div>New requests</div>
        </div>
        {table("Daily activity", r.daily, [["day", "Day"], ["created", "New"], ["completed", "Completed"], ["revenue", "Revenue"]])}
        {table("Service demand", r.service_demand, [["service", "Service"], ["category", "Category"], ["requests", "Requests"], ["completed", "Completed"]])}
        {table("Revenue by service", r.revenue_by_service, [["service", "Service"], ["payments", "Payments"], ["revenue", "Revenue"]])}
        {table("Revenue by department", r.revenue_by_department, [["department", "Department"], ["revenue", "Revenue"]])}
        {table("Agent performance", r.agents, [["agent", "Agent"], ["assigned", "New tickets"], ["completed", "Completed"], ["avg_hours", "Avg hours"], ["rating", "Rating"]])}
        <p className="muted">Service profitability needs cost data, which is not recorded yet; revenue by service is shown instead. <Link to="/admin/payments">Payments</Link></p>
      </>}
    </div>
  );
}

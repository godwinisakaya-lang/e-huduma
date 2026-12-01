import { Fragment, useCallback, useEffect, useState } from "react";
import { api, kes, when } from "../../lib/api";
import { rpc, supabase } from "../../lib/db";
import { useAuth } from "../../lib/auth";
import type { StaffTicket, Status } from "../../lib/types";
import { ErrorNote, StatusBadge, Thread, UploadBox } from "../ticket/TicketBits";
import { useTicketRealtime } from "../../lib/realtime";

/** Full working view of one ticket for agents, supervisors and administrators. Every action is recorded server-side. */
export default function StaffTicketPanel({ ticketId, onChanged }: { ticketId: string; onChanged?: () => void }) {
  const { can, access } = useAuth();
  const [d, setD] = useState<StaffTicket | null>(null);
  const [err, setErr] = useState<unknown>(null); const [ok, setOk] = useState("");
  const [st, setSt] = useState({ status: "" as Status | "", comment: "", note: "", outstanding: "" });
  const [fee, setFee] = useState({ amount: "", note: "" });
  const [note, setNote] = useState("");
  const [agents, setAgents] = useState<{ profile_id: string; display_name: string }[]>([]);
  const [assignTo, setAssignTo] = useState("");

  const load = useCallback(async () => {
    try { const x = await rpc<StaffTicket>("get_ticket_staff", { p_ticket: ticketId }); setD(x); setSt((s) => ({ ...s, outstanding: x.outstanding_requirements ?? "" })); }
    catch (x) { setErr(x); }
  }, [ticketId]);
  useEffect(() => { load(); }, [load]);
  useTicketRealtime(ticketId, load, true);
  useEffect(() => {
    if (!d?.ticket.department_id || !can("tickets.assign")) return;
    supabase.from("agent_departments").select("agent_id, agents(profile_id, display_name, active)").eq("department_id", d.ticket.department_id)
      .then(({ data }) => setAgents(((data ?? []) as any[]).map((r) => r.agents).filter((a) => a?.active)));
  }, [d?.ticket.department_id]);

  async function act(fn: () => Promise<unknown>, msg: string) {
    setErr(null); setOk("");
    try { await fn(); setOk(msg); await load(); onChanged?.(); } catch (x) { setErr(x); }
  }
  if (!d) return <div className="card">{err ? <ErrorNote error={err} /> : "Loading…"}</div>;
  const t = d.ticket;
  const mine = t.assigned_agent_id === access?.user_id;
  const formEntries = Object.entries(d.form_data ?? {});

  return (
    <div className="stack">
      <div className="card">
        <div className="portal-head"><h2 style={{ margin: 0 }}>{t.ref}</h2><span><StatusBadge status={t.status} tone={t.tone} /> <span className={`pill prio-${t.priority}`}>{t.priority}</span></span></div>
        <p style={{ margin: "4px 0" }}><b>{t.service_name}</b> · {t.category_name} · {t.department_name ?? "No department"}</p>
        {t.is_overdue && <p className="warn">Overdue: the expected first response time has passed.</p>}
        <div className="cols-2">
          <dl className="kv">
            <dt>Customer</dt><dd>{t.customer_name} {d.has_account && <span className="pill">account</span>}</dd>
            <dt>Phone</dt><dd><a href={`tel:+${t.customer_phone}`}>+{t.customer_phone}</a></dd>
            <dt>Email</dt><dd>{t.customer_email ?? "—"}</dd>
            <dt>Prefers</dt><dd>{d.preferred_contact}</dd>
            <dt>County</dt><dd>{t.county ?? "—"}</dd>
          </dl>
          <dl className="kv">
            <dt>Submitted</dt><dd>{when(t.created_at)}</dd>
            <dt>Respond by</dt><dd>{when(t.expected_response_at)}</dd>
            <dt>Agent</dt><dd>{t.agent_name ?? "Unassigned"}</dd>
            <dt>Fee</dt><dd>{t.assistance_fee != null ? `${kes(t.assistance_fee)} (${t.payment_status.replace("_", " ")})` : "Not quoted"}</dd>
            <dt>Source</dt><dd>{t.source}</dd>
          </dl>
        </div>
        <h3 className="mt">Request</h3>
        {t.subject && <p><b>{t.subject}</b></p>}
        <p style={{ whiteSpace: "pre-wrap" }}>{d.description}</p>
        {formEntries.length > 0 && <dl className="kv">{formEntries.map(([k, v]) => <Fragment key={k}><dt>{k.replace(/_/g, " ")}</dt><dd>{String(v)}</dd></Fragment>)}</dl>}
      </div>

      {ok && <div className="ok">{ok}</div>}<ErrorNote error={err} />

      <div className="cols-2">
        <div className="stack">
          {d.can_act && (
            <div className="card">
              <h3>Update status</h3>
              <label htmlFor="ns">New status</label>
              <select id="ns" value={st.status} onChange={(e) => setSt({ ...st, status: e.target.value as Status })}>
                <option value="">Choose…</option>{d.allowed_transitions.map((s) => <option key={s}>{s}</option>)}
              </select>
              <label htmlFor="pc">Comment for the customer</label><textarea id="pc" rows={3} maxLength={4000} value={st.comment} onChange={(e) => setSt({ ...st, comment: e.target.value })} />
              {st.status === "Awaiting Customer Information" && <><label htmlFor="or">What the customer must provide</label><textarea id="or" rows={2} maxLength={2000} value={st.outstanding} onChange={(e) => setSt({ ...st, outstanding: e.target.value })} /></>}
              <label htmlFor="in">Internal note (staff only)</label><textarea id="in" rows={2} maxLength={4000} value={st.note} onChange={(e) => setSt({ ...st, note: e.target.value })} />
              <div className="mt"><button className="btn" disabled={!st.status} onClick={() => act(() => rpc("change_ticket_status", {
                p_ticket: t.id, p_status: st.status, p_public_comment: st.comment || null, p_internal_note: st.note || null,
                p_outstanding: st.status === "Awaiting Customer Information" ? st.outstanding : (["In Progress", "Completed", "Under Review"].includes(st.status) ? "" : null),
              }).then(() => setSt({ status: "", comment: "", note: "", outstanding: "" })), "Status updated. The customer has been notified.")}>Save update</button></div>
              <p className="muted">Payment confirmation and refunds are recorded by the payment system and Finance only.</p>
            </div>
          )}
          <div className="card">
            <h3>Assignment</h3>
            {mine && d.assignments[d.assignments.length - 1]?.accepted_at == null && <button className="btn sm" onClick={() => act(() => rpc("accept_ticket", { p_ticket: t.id }), "Assignment accepted.")}>Accept assignment</button>}
            {!t.assigned_agent_id && can("tickets.self_assign") && access?.departments.some((x) => x.id === t.department_id) &&
              <button className="btn sm" onClick={() => act(() => rpc("assign_ticket", { p_ticket: t.id, p_agent: access!.user_id, p_reason: "Self-assigned" }), "Ticket assigned to you.")}>Take this ticket</button>}
            {can("tickets.assign") && (
              <div className="toolbar mt">
                <select aria-label="Assign to agent" value={assignTo} onChange={(e) => setAssignTo(e.target.value)}><option value="">Assign to…</option>{agents.map((a) => <option key={a.profile_id} value={a.profile_id}>{a.display_name}</option>)}</select>
                <button className="btn sm" disabled={!assignTo} onClick={() => act(() => rpc("assign_ticket", { p_ticket: t.id, p_agent: assignTo, p_reason: t.assigned_agent_id ? "Reassigned" : "Assigned" }), "Assigned.")}>Assign</button>
              </div>
            )}
            {can("tickets.prioritise") && (
              <div className="toolbar"><select aria-label="Priority" value={t.priority} onChange={(e) => act(() => rpc("set_ticket_priority", { p_ticket: t.id, p_priority: e.target.value }), "Priority changed.")}>
                {["low", "normal", "high", "urgent"].map((p) => <option key={p}>{p}</option>)}</select></div>
            )}
            {d.can_act && t.status !== "Escalated" && t.is_open && <button className="btn sm ghost mt" onClick={() => { const r = prompt("Reason for escalation"); if (r) act(() => rpc("escalate_ticket", { p_ticket: t.id, p_reason: r }), "Escalated to a supervisor."); }}>Escalate</button>}
            {d.assignments.length > 0 && <ul className="mt">{d.assignments.map((a, i) => <li key={i}>{a.agent} · {when(a.at)}{a.accepted_at ? " · accepted" : ""}{a.ended ? " · ended" : ""}</li>)}</ul>}
          </div>
          {d.can_act && t.is_open && can("tickets.quote") && !["paid", "pending", "refunded", "partially_refunded"].includes(t.payment_status) && (
            <div className="card">
              <h3>EHUDUMA assistance fee</h3>
              <p className="muted">Only EHUDUMA's own fee. Never add official government fees here.</p>
              <div className="row"><div><label htmlFor="fa">Amount (KSh)</label><input id="fa" inputMode="decimal" value={fee.amount} onChange={(e) => setFee({ ...fee, amount: e.target.value })} /></div>
                <div><label htmlFor="fn">Note for the customer</label><input id="fn" maxLength={300} value={fee.note} onChange={(e) => setFee({ ...fee, note: e.target.value })} /></div></div>
              <div className="mt"><button className="btn sm" disabled={!(Number(fee.amount) >= 0) || fee.amount === ""} onClick={() => act(() => rpc("set_ticket_fee", { p_ticket: t.id, p_amount: Number(fee.amount), p_note: fee.note || null }), "Fee set. Move the ticket to Awaiting Payment to request payment.")}>Set fee</button></div>
            </div>
          )}
        </div>
        <div className="stack">
          <div className="card"><h3>Documents</h3>
            {d.documents.length === 0 ? <p className="muted">None.</p> : <div className="svc-list">{d.documents.map((x) => (
              <div className="svc-row" key={x.id}><span>{x.kind === "deliverable" ? "✅" : "📄"} {x.original_name} <small className="muted">{x.uploader_type} · {when(x.created_at)}{x.customer_visible ? "" : " · internal"}</small></span>
                <button className="btn sm ghost" onClick={() => api.download(x.id).catch(setErr)}>Open</button></div>))}</div>}
            {d.can_act && <div className="mt"><b>Upload completed document</b><UploadBox note="Visible to the customer as a completed document." onUpload={async (f) => { await api.upload(t.ref, f, { deliverable: true }); await load(); }} /></div>}
          </div>
          <div className="card"><h3>Customer messages</h3>
            <Thread mineIs="staff" messages={d.messages.map((m) => ({ id: m.id, at: m.created_at, from: m.sender_type as any, by: m.sender_label ?? "", body: m.body }))}
              onSend={d.can_act ? async (b) => { await rpc("add_ticket_message", { p_ticket: t.id, p_body: b }); await load(); } : undefined} />
          </div>
          <div className="card"><h3>Internal notes</h3>
            {d.notes.length ? <ul>{d.notes.map((n, i) => <li key={i}><b>{n.by}:</b> {n.body} <small className="muted">{when(n.at)}</small></li>)}</ul> : <p className="muted">No notes.</p>}
            <textarea aria-label="New internal note" rows={2} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="mt"><button className="btn sm ghost" disabled={!note.trim()} onClick={() => act(() => rpc("add_internal_note", { p_ticket: t.id, p_body: note }).then(() => setNote("")), "Note added.")}>Add note</button></div>
          </div>
          {d.payments.length > 0 && <div className="card"><h3>Payments</h3><ul>{d.payments.map((p) => <li key={p.id}>{kes(p.amount)} · {p.status}{p.receipt_number ? ` · ${p.receipt_number}` : ""}{p.mpesa_receipt ? ` · M-Pesa ${p.mpesa_receipt}` : ""}</li>)}</ul></div>}
        </div>
      </div>

      <div className="card scroll"><h3>Complete activity history</h3>
        <table><thead><tr><th>When</th><th>Event</th><th>By</th><th>Customer-facing</th><th>Internal</th></tr></thead><tbody>
          {[...d.history].reverse().map((h) => <tr key={h.id}><td className="nowrap">{when(h.created_at)}</td>
            <td>{h.event_type}{h.to_status ? `: ${h.from_status ? h.from_status + " → " : ""}${h.to_status}` : ""}</td>
            <td>{h.actor_label ?? h.actor_type}</td><td>{h.public_comment}</td><td>{h.internal_note}</td></tr>)}
        </tbody></table>
      </div>
    </div>
  );
}

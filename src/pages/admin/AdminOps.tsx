import { Fragment, useEffect, useState } from "react";
import { rpc, supabase, toApiError } from "../../lib/db";
import { when } from "../../lib/api";
import { ErrorNote } from "../../components/ticket/TicketBits";

export function AdminFeedback() {
  const [reviews, setReviews] = useState<any[]>([]); const [complaints, setComplaints] = useState<any[]>([]); const [dreqs, setDreqs] = useState<any[]>([]);
  const [err, setErr] = useState<unknown>(null);
  const load = () => {
    supabase.from("reviews").select("*, tickets(ref), agents(display_name)").order("created_at", { ascending: false }).limit(50).then(({ data }) => setReviews(data ?? []));
    supabase.from("complaints").select("*, tickets(ref)").order("created_at", { ascending: false }).limit(50).then(({ data }) => setComplaints(data ?? []));
    supabase.from("data_requests").select("*, profiles(full_name,email)").order("created_at", { ascending: false }).limit(50).then(({ data }) => setDreqs(data ?? []));
  };
  useEffect(load, []);
  const upd = async (table: string, id: string, patch: object) => { const { error } = await supabase.from(table).update(patch).eq("id", id); if (error) setErr(toApiError(error)); else load(); };
  return (
    <div className="stack">
      <ErrorNote error={err} />
      <div className="card scroll"><h3>Verified reviews</h3>
        <p className="muted">Reviews come only from customers with completed tickets. You can hide abusive content, but never edit what a customer wrote.</p>
        <table><thead><tr><th>Ticket</th><th>Agent</th><th>Ratings</th><th>Comment</th><th>Status</th><th /></tr></thead><tbody>
          {reviews.map((r) => <tr key={r.id}><td>{r.tickets?.ref}</td><td>{r.agents?.display_name ?? "—"}</td>
            <td className="nowrap">★{r.overall} · P{r.professionalism} · C{r.communication} · S{r.satisfaction}</td><td>{r.comment}{r.allow_public && <><br /><small className="muted">public: {r.display_name}</small></>}</td>
            <td><span className="pill">{r.status}</span>{r.moderation_reason && <><br /><small>{r.moderation_reason}</small></>}</td>
            <td><button className="btn sm ghost" onClick={async () => {
              const hide = r.status === "published"; const reason = hide ? prompt("Why hide this review?") : "Restored"; if (hide && !reason) return;
              try { await rpc("moderate_review", { p_review: r.id, p_hide: hide, p_reason: reason }); load(); } catch (x) { setErr(x); }
            }}>{r.status === "published" ? "Hide" : "Restore"}</button></td></tr>)}
        </tbody></table>
      </div>
      <div className="card scroll"><h3>Complaints</h3>
        <table><thead><tr><th>Received</th><th>Ticket</th><th>Complaint</th><th>Status</th><th>Resolution</th></tr></thead><tbody>
          {complaints.map((c) => <tr key={c.id}><td>{when(c.created_at)}</td><td>{c.tickets?.ref ?? "—"}</td><td><b>{c.subject}</b><br />{c.body}</td>
            <td><select aria-label="Complaint status" value={c.status} onChange={(e) => upd("complaints", c.id, { status: e.target.value })}>{["open", "in_review", "resolved", "closed"].map((s) => <option key={s}>{s}</option>)}</select></td>
            <td><textarea aria-label="Resolution" rows={2} defaultValue={c.resolution ?? ""} onBlur={(e) => e.target.value !== (c.resolution ?? "") && upd("complaints", c.id, { resolution: e.target.value })} /></td></tr>)}
        </tbody></table>
      </div>
      <div className="card scroll"><h3>Data-protection requests</h3>
        <table><thead><tr><th>Received</th><th>Customer</th><th>Type</th><th>Details</th><th>Status</th><th>Resolution</th></tr></thead><tbody>
          {dreqs.map((d) => <tr key={d.id}><td>{when(d.created_at)}</td><td>{d.profiles?.full_name}<br /><small>{d.profiles?.email}</small></td><td>{d.request_type}</td><td>{d.details}</td>
            <td><select aria-label="Request status" value={d.status} onChange={(e) => upd("data_requests", d.id, { status: e.target.value, resolved_at: ["completed", "rejected"].includes(e.target.value) ? new Date().toISOString() : null })}>{["open", "in_review", "completed", "rejected"].map((s) => <option key={s}>{s}</option>)}</select></td>
            <td><textarea aria-label="Resolution" rows={2} defaultValue={d.resolution ?? ""} onBlur={(e) => e.target.value !== (d.resolution ?? "") && upd("data_requests", d.id, { resolution: e.target.value })} /></td></tr>)}
        </tbody></table>
        <p className="muted">Deletion: see docs/SECURITY.md for the deletion procedure and the records that must be retained.</p>
      </div>
    </div>
  );
}

export function AdminSettings() {
  const [rows, setRows] = useState<any[]>([]); const [draft, setDraft] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<any[]>([]); const [err, setErr] = useState<unknown>(null); const [ok, setOk] = useState("");
  const load = () => {
    supabase.from("system_settings").select("*").order("key").then(({ data }) => { setRows(data ?? []); setDraft(Object.fromEntries((data ?? []).map((r: any) => [r.key, JSON.stringify(r.value)]))); });
    supabase.from("notifications").select("id,channel,recipient,template,attempts,last_error,created_at,ticket_id").eq("status", "failed").order("created_at", { ascending: false }).limit(30).then(({ data }) => setFailed(data ?? []));
  };
  useEffect(load, []);
  async function save(key: string) {
    setErr(null); setOk("");
    let value: unknown;
    try { value = JSON.parse(draft[key]); } catch { return setErr(new Error("Value must be valid JSON, e.g. \"text\", 24 or true.")); }
    const { error } = await supabase.from("system_settings").update({ value, updated_at: new Date().toISOString() }).eq("key", key);
    if (error) setErr(toApiError(error)); else { setOk(`${key} saved.`); load(); }
  }
  return (
    <div className="stack">
      {ok && <div className="ok">{ok}</div>}<ErrorNote error={err} />
      <div className="card scroll"><h3>System settings</h3>
        <p className="muted">Brand colours, logo and layout are fixed in code and cannot be changed here, to protect the EHUDUMA identity. Values are JSON: text in quotes, numbers and true/false bare.</p>
        <table><thead><tr><th>Setting</th><th>Value</th><th /></tr></thead><tbody>
          {rows.map((r) => <tr key={r.key}><td><b>{r.key}</b><br /><small className="muted">{r.description}{r.is_public ? " · public" : ""}</small></td>
            <td><input aria-label={r.key} value={draft[r.key] ?? ""} onChange={(e) => setDraft({ ...draft, [r.key]: e.target.value })} /></td>
            <td><button className="btn sm ghost" disabled={draft[r.key] === JSON.stringify(r.value)} onClick={() => save(r.key)}>Save</button></td></tr>)}
        </tbody></table>
      </div>
      <div className="card scroll"><h3>Failed notifications</h3>
        {failed.length === 0 ? <p className="muted">None.</p> : <table><thead><tr><th>When</th><th>Channel</th><th>Template</th><th>Attempts</th><th>Error</th><th /></tr></thead><tbody>
          {failed.map((n) => <tr key={n.id}><td>{when(n.created_at)}</td><td>{n.channel}</td><td>{n.template}</td><td>{n.attempts}</td><td><small>{n.last_error}</small></td>
            <td><button className="btn sm ghost" onClick={async () => { try { await rpc("retry_notification", { p_id: n.id }); load(); } catch (x) { setErr(x); } }}>Retry</button></td></tr>)}
        </tbody></table>}
      </div>
    </div>
  );
}

export function AdminAudit() {
  const [rows, setRows] = useState<any[]>([]); const [page, setPage] = useState(0); const [entity, setEntity] = useState(""); const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let q = supabase.from("audit_logs").select("*");
    if (entity) q = q.eq("entity_type", entity);
    q.order("occurred_at", { ascending: false }).range(page * 50, page * 50 + 49).then(({ data }) => setRows(data ?? []));
  }, [page, entity]);
  return (
    <div className="card scroll"><h3>Audit log</h3>
      <div className="toolbar"><select aria-label="Entity" value={entity} onChange={(e) => { setPage(0); setEntity(e.target.value); }}><option value="">All records</option>
        {["profiles", "agents", "agent_departments", "departments", "services", "service_categories", "service_form_fields", "system_settings", "customers", "payments", "refunds", "reviews", "documents", "complaints", "data_requests"].map((x) => <option key={x}>{x}</option>)}</select></div>
      <table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>IP</th></tr></thead><tbody>
        {rows.map((r) => <Fragment key={r.id}>
          <tr onClick={() => setOpen(open === r.id ? null : r.id)} style={{ cursor: "pointer" }}><td className="nowrap">{when(r.occurred_at)}</td><td><small>{r.actor_id ?? "system"}</small><br /><small className="muted">{r.actor_role}</small></td>
            <td>{r.action}</td><td>{r.entity_type} <small className="muted">{r.entity_id}</small></td><td><small>{r.ip}</small></td></tr>
          {open === r.id && <tr><td colSpan={5}><pre style={{ whiteSpace: "pre-wrap", fontSize: 12, margin: 0 }}>{JSON.stringify({ before: r.old_data, after: r.new_data }, null, 1)}</pre></td></tr>}
        </Fragment>)}
      </tbody></table>
      <div className="pager"><button className="btn sm ghost" disabled={!page} onClick={() => setPage(page - 1)}>Newer</button><button className="btn sm ghost" disabled={rows.length < 50} onClick={() => setPage(page + 1)}>Older</button></div>
      <p className="muted">Ticket activity is recorded separately in each ticket's history. Neither can be edited or deleted.</p>
    </div>
  );
}

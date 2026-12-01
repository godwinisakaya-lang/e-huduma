import { useEffect, useState, type FormEvent } from "react";
import { api } from "../lib/db";
import { useAuth } from "../lib/auth";
import { useSeo } from "../lib/useSeo";
import { CATEGORIES } from "../data/catalogue";
import { STATUSES, type RequestRecord, type Status } from "../lib/types";

function Login() {
  const { signIn, demo } = useAuth();
  const [id, setId] = useState(""); const [secret, setSecret] = useState(""); const [err, setErr] = useState("");
  async function go(e: FormEvent) { e.preventDefault(); setErr((await signIn(id, secret)) || ""); }
  return (
    <section className="block"><div className="wrap narrow"><form className="card" onSubmit={go}>
      <h2>Staff sign in</h2>
      {demo ? <p>Demo mode. Enter the passcode from <code>VITE_DEMO_ADMIN_PASSCODE</code> in your <code>.env</code> (default: ehuduma-demo).</p> : <><label htmlFor="e">Email</label><input id="e" type="email" value={id} onChange={(e) => setId(e.target.value)} /></>}
      <label htmlFor="p">{demo ? "Passcode" : "Password"}</label><input id="p" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} />
      {err && <div className="err">{err}</div>}
      <div style={{ marginTop: 16 }}><button className="btn">Sign in</button></div>
    </form></div></section>
  );
}

export default function Admin() {
  useSeo("Administrator");
  const { isStaff, ready, signOut } = useAuth();
  const [rows, setRows] = useState<RequestRecord[]>([]);
  const [sel, setSel] = useState<RequestRecord | null>(null);
  const [note, setNote] = useState<{ status: Status; comment: string; needs: string }>({ status: "Received", comment: "", needs: "" });
  const [msg, setMsg] = useState("");
  const [ns, setNs] = useState({ categoryId: "kra", name: "", description: "" });
  const load = () => api.listRequests().then(setRows).catch(() => setMsg("Could not load requests."));
  useEffect(() => { if (isStaff) load(); }, [isStaff]);
  if (!ready) return <section className="block wrap">Loading…</section>;
  if (!isStaff) return <Login />;

  const count = (s: Status[]) => rows.filter((r) => s.includes(r.status)).length;
  async function save() {
    if (!sel) return;
    try { await api.updateRequest(sel.ref, note); setMsg("Saved. The customer sees this under Track Application."); load(); } catch { setMsg("Could not save."); }
  }
  async function addService() {
    if (!ns.name.trim()) return;
    try { await api.addService({ ...ns, name: ns.name.trim() }); setNs({ ...ns, name: "", description: "" }); setMsg("Service added."); } catch { setMsg("Could not add service."); }
  }
  const csv = () => {
    const head = "ref,name,phone,service,status,created";
    const body = rows.map((r) => [r.ref, r.name, r.phone, r.service, r.status, r.created].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([head + "\n" + body], { type: "text/csv" })); a.download = "ehuduma-requests.csv"; a.click();
  };

  return (
    <section className="block"><div className="wrap">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><h2>Administrator dashboard</h2><button className="btn sm ghost" onClick={signOut}>Sign out</button></div>
      <div className="grid" style={{ marginBottom: 20 }}>
        <div className="card"><div className="stat">{rows.length}</div>Total requests</div>
        <div className="card"><div className="stat">{count(["Received"])}</div>New</div>
        <div className="card"><div className="stat">{count(["Under Review", "Awaiting Customer Information", "Awaiting Payment", "In Progress", "Submitted to Relevant Authority"])}</div>In progress</div>
        <div className="card"><div className="stat">{count(["Completed"])}</div>Completed</div>
      </div>
      <div className="card scroll">
        <div style={{ display: "flex", justifyContent: "space-between" }}><h3>Requests</h3><button className="btn sm ghost" onClick={csv} disabled={!rows.length}>Export CSV</button></div>
        {rows.length === 0 ? <p>No requests yet. New submissions appear here.</p> : (
          <table><thead><tr><th>Ref</th><th>Customer</th><th>Service</th><th>Status</th><th /></tr></thead><tbody>
            {rows.map((r) => (
              <tr key={r.ref}><td>{r.ref}</td><td>{r.name}<br /><a href={`tel:+${r.phone}`}>+{r.phone}</a></td><td>{r.service}<br /><small>{r.county}, prefers {r.contact}</small></td><td><span className="pill">{r.status}</span></td>
                <td><button className="btn sm ghost" onClick={() => { setSel(r); setNote({ status: r.status, comment: r.comment || "", needs: r.needs || "" }); setMsg(""); }}>Open</button></td></tr>
            ))}
          </tbody></table>
        )}
      </div>
      {sel && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>{sel.ref}: {sel.subject}</h3><p>{sel.message}</p><p style={{ fontSize: 13 }}>{sel.email || "No email given"}</p>
          <label htmlFor="st">Status</label><select id="st" value={note.status} onChange={(e) => setNote({ ...note, status: e.target.value as Status })}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          <label htmlFor="cm">Comment for the customer</label><textarea id="cm" rows={3} value={note.comment} onChange={(e) => setNote({ ...note, comment: e.target.value })} />
          <label htmlFor="nd">Outstanding requirements</label><input id="nd" value={note.needs} onChange={(e) => setNote({ ...note, needs: e.target.value })} />
          <div style={{ marginTop: 14 }}><button className="btn" onClick={save}>Save update</button></div>
        </div>
      )}
      <div className="card" style={{ marginTop: 16 }}>
        <h3>Add a service</h3>
        <div className="row">
          <div><label htmlFor="c">Category</label><select id="c" value={ns.categoryId} onChange={(e) => setNs({ ...ns, categoryId: e.target.value })}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label htmlFor="n">Service name</label><input id="n" value={ns.name} onChange={(e) => setNs({ ...ns, name: e.target.value })} /></div>
        </div>
        <label htmlFor="d">Short description</label><input id="d" value={ns.description} onChange={(e) => setNs({ ...ns, description: e.target.value })} />
        <div style={{ marginTop: 14 }}><button className="btn" onClick={addService}>Add service</button></div>
      </div>
      {msg && <p style={{ marginTop: 12 }}>{msg}</p>}
    </div></section>
  );
}

import { useEffect, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { rpc, supabase, toApiError } from "../../lib/db";
import { loadCatalogue } from "../../lib/useCatalogue";
import { slugify } from "../../lib/contact";
import { ErrorNote } from "../../components/ticket/TicketBits";
import type { FormField, Requirement } from "../../lib/types";

type Cat = { id: string; name: string; icon: string | null; blurb: string | null; description: string | null; department_id: string | null; sort_order: number; active: boolean; seo_title: string | null; seo_description: string | null };
type Svc = Record<string, any>;
const num = (v: string) => (v.trim() === "" ? null : Number(v));

function useDepts() {
  const [d, setD] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { supabase.from("departments").select("id,name").order("name").then(({ data }) => setD(data ?? [])); }, []);
  return d;
}

function Categories() {
  const [cats, setCats] = useState<Cat[]>([]); const [svcCount, setSvcCount] = useState<Record<string, number>>({});
  const [edit, setEdit] = useState<Partial<Cat> | null>(null); const [err, setErr] = useState<unknown>(null); const [ok, setOk] = useState("");
  const depts = useDepts();
  const load = async () => {
    const [{ data: c }, { data: s }] = await Promise.all([
      supabase.from("service_categories").select("*").order("sort_order"),
      supabase.from("services").select("category_id").is("archived_at", null),
    ]);
    setCats((c ?? []) as Cat[]);
    const n: Record<string, number> = {}; (s ?? []).forEach((x: any) => { n[x.category_id] = (n[x.category_id] ?? 0) + 1; }); setSvcCount(n);
  };
  useEffect(() => { load(); }, []);
  async function save() {
    if (!edit) return; setErr(null);
    const row = { ...edit, id: edit.id || slugify(edit.name ?? "").slice(0, 40) };
    const { error } = await supabase.from("service_categories").upsert(row);
    if (error) return setErr(toApiError(error));
    setEdit(null); setOk("Category saved."); load(); loadCatalogue(true);
  }
  return (
    <div className="stack">
      {ok && <div className="ok">{ok}</div>}<ErrorNote error={err} />
      <div className="card scroll">
        <div className="portal-head"><h3 style={{ margin: 0 }}>Service categories</h3><button className="btn sm" onClick={() => setEdit({ active: true, sort_order: 500 })}>New category</button></div>
        <table><thead><tr><th>Category</th><th>Department</th><th>Services</th><th>Status</th><th /></tr></thead><tbody>
          {cats.map((c) => <tr key={c.id}><td>{c.icon} <b>{c.name}</b><br /><small className="muted">{c.id}</small></td><td>{depts.find((d) => d.id === c.department_id)?.name ?? "—"}</td>
            <td><Link to={`/admin/services/category/${c.id}`}>{svcCount[c.id] ?? 0} services</Link></td><td><span className={"pill " + (c.active ? "tone-done" : "tone-stopped")}>{c.active ? "Active" : "Hidden"}</span></td>
            <td><button className="btn sm ghost" onClick={() => setEdit(c)}>Edit</button></td></tr>)}
        </tbody></table>
      </div>
      {edit && (
        <div className="card">
          <h3>{edit.id ? `Edit ${edit.name}` : "New category"}</h3>
          <div className="row">
            <div><label htmlFor="cn">Name</label><input id="cn" value={edit.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
            <div><label htmlFor="ci">Icon (emoji)</label><input id="ci" maxLength={4} value={edit.icon ?? ""} onChange={(e) => setEdit({ ...edit, icon: e.target.value })} /></div>
            <div><label htmlFor="cb">Short summary</label><input id="cb" maxLength={160} value={edit.blurb ?? ""} onChange={(e) => setEdit({ ...edit, blurb: e.target.value })} /></div>
            <div><label htmlFor="cd">Department</label><select id="cd" value={edit.department_id ?? ""} onChange={(e) => setEdit({ ...edit, department_id: e.target.value || null })}><option value="">—</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
            <div><label htmlFor="co">Sort order</label><input id="co" type="number" value={edit.sort_order ?? 100} onChange={(e) => setEdit({ ...edit, sort_order: Number(e.target.value) })} /></div>
            <div><label htmlFor="ca">Visible</label><select id="ca" value={edit.active ? "1" : "0"} onChange={(e) => setEdit({ ...edit, active: e.target.value === "1" })}><option value="1">Active</option><option value="0">Hidden</option></select></div>
          </div>
          <label htmlFor="cdesc">Description</label><textarea id="cdesc" rows={3} maxLength={4000} value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
          <div className="row"><div><label htmlFor="cst">SEO title</label><input id="cst" maxLength={70} value={edit.seo_title ?? ""} onChange={(e) => setEdit({ ...edit, seo_title: e.target.value })} /></div>
            <div><label htmlFor="csd">SEO description</label><input id="csd" maxLength={170} value={edit.seo_description ?? ""} onChange={(e) => setEdit({ ...edit, seo_description: e.target.value })} /></div></div>
          <div className="hero-cta mt"><button className="btn" disabled={(edit.name ?? "").trim().length < 2} onClick={save}>Save</button><button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button></div>
        </div>
      )}
    </div>
  );
}

/** Questions asked for EVERY service in a category (for example Account Recovery, Visa, Diaspora). */
function CategoryFields({ categoryId }: { categoryId: string }) {
  const [fields, setFields] = useState<FormField[]>([]); const [err, setErr] = useState<unknown>(null);
  const [nf, setNf] = useState<any>({ key: "", label: "", field_type: "text", required: false, options: "", help_text: "", sort_order: 100, max_length: 500, active: true });
  const load = () => supabase.from("service_form_fields").select("*").eq("category_id", categoryId).order("sort_order").then(({ data }) => setFields((data ?? []) as FormField[]));
  useEffect(() => { load(); }, [categoryId]);
  async function save(f: any) {
    setErr(null);
    const row = { ...f, category_id: categoryId, service_id: null, help_text: f.help_text || null,
      options: typeof f.options === "string" ? f.options.split("\n").map((x: string) => x.trim()).filter(Boolean) : f.options ?? [] };
    const { error } = await supabase.from("service_form_fields").upsert(row);
    if (error) setErr(toApiError(error)); else load();
  }
  return (
    <div className="card scroll"><h3>Category-wide form questions</h3>
      <p className="muted">Asked on every request in this category, in addition to service-specific questions. Never ask for passwords, PINs or codes. Changing a key does not change past requests.</p>
      <ErrorNote error={err} />
      <table><thead><tr><th>Key</th><th>Label</th><th>Type</th><th>Required</th><th>Order</th><th /></tr></thead><tbody>
        {fields.map((f) => <tr key={f.id} style={{ opacity: f.active ? 1 : 0.5 }}><td>{f.key}</td><td>{f.label}{f.options.length > 0 && <><br /><small className="muted">{f.options.join(" · ")}</small></>}</td><td>{f.field_type}</td>
          <td><select aria-label="Required" value={f.required ? "1" : "0"} onChange={(e) => save({ ...f, required: e.target.value === "1" })}><option value="0">No</option><option value="1">Yes</option></select></td>
          <td><input aria-label="Order" type="number" style={{ maxWidth: 80 }} defaultValue={f.sort_order} onBlur={(e) => Number(e.target.value) !== f.sort_order && save({ ...f, sort_order: Number(e.target.value) })} /></td>
          <td><button className="chip" onClick={() => save({ ...f, active: !f.active })}>{f.active ? "Disable" : "Enable"}</button></td></tr>)}
      </tbody></table>
      <div className="row mt">
        <div><label htmlFor="cf-k">Key (a-z, _)</label><input id="cf-k" value={nf.key} onChange={(e) => setNf({ ...nf, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} /></div>
        <div><label htmlFor="cf-l">Label</label><input id="cf-l" value={nf.label} onChange={(e) => setNf({ ...nf, label: e.target.value })} /></div>
        <div><label htmlFor="cf-t">Type</label><select id="cf-t" value={nf.field_type} onChange={(e) => setNf({ ...nf, field_type: e.target.value })}>{["text", "textarea", "number", "date", "select", "checkbox", "email", "phone", "country", "county"].map((t) => <option key={t}>{t}</option>)}</select></div>
        <div><label htmlFor="cf-r">Required</label><select id="cf-r" value={nf.required ? "1" : "0"} onChange={(e) => setNf({ ...nf, required: e.target.value === "1" })}><option value="0">No</option><option value="1">Yes</option></select></div>
        <div><label htmlFor="cf-h">Help text</label><input id="cf-h" maxLength={300} value={nf.help_text} onChange={(e) => setNf({ ...nf, help_text: e.target.value })} /></div>
      </div>
      {nf.field_type === "select" && <><label htmlFor="cf-o">Options (one per line)</label><textarea id="cf-o" rows={3} value={nf.options} onChange={(e) => setNf({ ...nf, options: e.target.value })} /></>}
      <div className="mt"><button className="btn sm" disabled={!/^[a-z][a-z0-9_]{0,39}$/.test(nf.key) || nf.label.length < 2} onClick={async () => { await save(nf); setNf({ ...nf, key: "", label: "", options: "", help_text: "" }); }}>Add question</button></div>
    </div>
  );
}

function CategoryServices() {
  const { id = "" } = useParams();
  const [rows, setRows] = useState<Svc[]>([]); const [showArchived, setShowArchived] = useState(false);
  useEffect(() => {
    let q = supabase.from("services").select("id,slug,name,ehuduma_fee,featured,active,archived_at,availability,updated_at").eq("category_id", id).order("sort_order").order("name");
    if (!showArchived) q = q.is("archived_at", null);
    q.then(({ data }) => setRows(data ?? []));
  }, [id, showArchived]);
  return (
    <div className="stack"><div className="card scroll">
      <p><Link to="/admin/services">← Categories</Link></p>
      <div className="portal-head"><h3 style={{ margin: 0 }}>Services in {id}</h3>
        <span><label style={{ display: "inline-flex", gap: 6, fontWeight: 400, margin: 0 }}><input type="checkbox" style={{ width: "auto" }} checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />Show archived</label>{" "}
        <Link className="btn sm" to={`/admin/services/edit/new?category=${id}`}>New service</Link></span></div>
      <table><thead><tr><th>Service</th><th>EHUDUMA fee</th><th>Availability</th><th>Featured</th><th /></tr></thead><tbody>
        {rows.map((s) => <tr key={s.id} style={{ opacity: s.archived_at ? 0.55 : 1 }}><td><b>{s.name}</b><br /><small className="muted">/services/{s.slug}</small></td>
          <td>{s.ehuduma_fee != null ? `KSh ${s.ehuduma_fee}` : "Quote"}</td><td>{s.archived_at ? "Archived" : s.availability}</td><td>{s.featured ? "★" : ""}</td>
          <td><Link className="btn sm ghost" to={`/admin/services/edit/${s.id}`}>Edit</Link></td></tr>)}
      </tbody></table>
    </div>
    <CategoryFields categoryId={id} /></div>
  );
}

function ServiceEditor() {
  const { id = "new" } = useParams();
  const nav = useNavigate();
  const isNew = id === "new";
  const depts = useDepts();
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  const [s, setS] = useState<Svc>({ category_id: new URLSearchParams(location.search).get("category") ?? "", active: true, availability: "available", featured: false, payment_upfront: false, sort_order: 100 });
  const [fields, setFields] = useState<FormField[]>([]); const [reqs, setReqs] = useState<Requirement[]>([]);
  const [err, setErr] = useState<unknown>(null); const [ok, setOk] = useState("");
  useEffect(() => {
    supabase.from("service_categories").select("id,name").order("sort_order").then(({ data }) => setCats(data ?? []));
    if (!isNew) {
      supabase.from("services").select("*").eq("id", id).single().then(({ data }) => data && setS(data));
      supabase.from("service_form_fields").select("*").eq("service_id", id).order("sort_order").then(({ data }) => setFields((data ?? []) as FormField[]));
      supabase.from("service_requirements").select("*").eq("service_id", id).order("sort_order").then(({ data }) => setReqs((data ?? []) as Requirement[]));
    }
  }, [id]);
  const set = (k: string, v: unknown) => setS({ ...s, [k]: v });
  const txt = (k: string, label: string, max = 300, area = false) => (
    <div style={area ? { gridColumn: "1 / -1" } : undefined}><label htmlFor={`s-${k}`}>{label}</label>
      {area ? <textarea id={`s-${k}`} rows={3} maxLength={max} value={s[k] ?? ""} onChange={(e) => set(k, e.target.value || null)} />
            : <input id={`s-${k}`} maxLength={max} value={s[k] ?? ""} onChange={(e) => set(k, e.target.value || null)} />}</div>);
  const money = (k: string, label: string) => <div><label htmlFor={`s-${k}`}>{label}</label><input id={`s-${k}`} inputMode="decimal" placeholder="Leave empty if not known" value={s[k] ?? ""} onChange={(e) => set(k, num(e.target.value))} /></div>;

  async function save() {
    setErr(null); setOk("");
    const { id: _id, created_at, updated_at, ...rest } = s;
    const row = { ...rest, slug: s.slug || slugify(s.name ?? "") };
    const res = isNew ? await supabase.from("services").insert(row).select("id").single() : await supabase.from("services").update(row).eq("id", id).select("id").single();
    if (res.error) return setErr(toApiError(res.error));
    setOk("Service saved."); loadCatalogue(true);
    if (isNew) nav(`/admin/services/edit/${res.data!.id}`, { replace: true });
  }
  async function saveField(f: Partial<FormField>) {
    const row = { ...f, service_id: id, category_id: null, options: typeof f.options === "string" ? (f.options as string).split("\n").map((x) => x.trim()).filter(Boolean) : f.options ?? [] };
    const { error } = await supabase.from("service_form_fields").upsert(row);
    if (error) return setErr(toApiError(error));
    const { data } = await supabase.from("service_form_fields").select("*").eq("service_id", id).order("sort_order"); setFields((data ?? []) as FormField[]);
  }
  async function saveReq(r: Partial<Requirement>) {
    const { error } = await supabase.from("service_requirements").upsert({ ...r, service_id: id });
    if (error) return setErr(toApiError(error));
    const { data } = await supabase.from("service_requirements").select("*").eq("service_id", id).order("sort_order"); setReqs((data ?? []) as Requirement[]);
  }
  const [nf, setNf] = useState<any>({ key: "", label: "", field_type: "text", required: false, options: "", sort_order: 100, max_length: 500, active: true });
  const [nr, setNr] = useState<any>({ kind: "document", label: "", details: "", required: true, sort_order: 100 });

  return (
    <div className="stack">
      <p><Link to={s.category_id ? `/admin/services/category/${s.category_id}` : "/admin/services"}>← Back</Link></p>
      {ok && <div className="ok">{ok}</div>}<ErrorNote error={err} />
      <div className="card">
        <h3>{isNew ? "New service" : s.name}</h3>
        <div className="row">
          {txt("name", "Service name", 160)}
          <div><label htmlFor="s-slug">URL slug</label><input id="s-slug" value={s.slug ?? ""} placeholder={slugify(s.name ?? "")} onChange={(e) => set("slug", slugify(e.target.value))} /></div>
          <div><label htmlFor="s-cat">Category</label><select id="s-cat" value={s.category_id} onChange={(e) => set("category_id", e.target.value)}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div><label htmlFor="s-dept">Responsible department (defaults to the category's)</label><select id="s-dept" value={s.department_id ?? ""} onChange={(e) => set("department_id", e.target.value || null)}><option value="">Category default</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
          {txt("description", "Short description", 600, true)}
          {txt("detailed_description", "Detailed description", 8000, true)}
          {txt("requirements_summary", "Requirements summary (shown to customers and the assistant)", 4000, true)}
          {money("ehuduma_fee", "EHUDUMA assistance fee (KSh)")}{txt("ehuduma_fee_note", "Fee note")}
          <div><label htmlFor="s-up">Payment before work starts?</label><select id="s-up" value={s.payment_upfront ? "1" : "0"} onChange={(e) => set("payment_upfront", e.target.value === "1")}><option value="0">No, after review</option><option value="1">Yes, upfront</option></select></div>
          {money("official_fee", "Official government fee (KSh), only if verified")}{txt("official_fee_note", "Official fee note / source")}
          {money("third_party_fee", "Third-party fee (KSh)")}{txt("third_party_fee_note", "Third-party fee note")}
          {txt("handling_time", "EHUDUMA handling time (e.g. 1 working day)", 80)}
          {txt("authority_disclaimer", "External authority processing disclaimer", 600, true)}
          {txt("seo_title", "SEO title", 70)}{txt("seo_description", "SEO description", 170)}
          <div><label htmlFor="s-av">Availability</label><select id="s-av" value={s.availability} onChange={(e) => set("availability", e.target.value)}><option value="available">Available</option><option value="limited">Limited</option><option value="unavailable">Unavailable</option></select></div>
          <div><label htmlFor="s-ft">Featured on homepage</label><select id="s-ft" value={s.featured ? "1" : "0"} onChange={(e) => set("featured", e.target.value === "1")}><option value="0">No</option><option value="1">Yes</option></select></div>
          <div><label htmlFor="s-so">Sort order</label><input id="s-so" type="number" value={s.sort_order ?? 100} onChange={(e) => set("sort_order", Number(e.target.value))} /></div>
        </div>
        <p className="muted">Only enter official fees and processing information you have verified on the official source. Leave them empty otherwise; the site then tells customers to confirm on the official portal.</p>
        <div className="hero-cta mt"><button className="btn" disabled={!s.name || !s.category_id} onClick={save}>Save service</button>
          {!isNew && <button className="btn ghost" onClick={async () => { try { await rpc("archive_service", { p_service: id, p_archive: !s.archived_at }); setS({ ...s, archived_at: s.archived_at ? null : new Date().toISOString(), active: !!s.archived_at }); loadCatalogue(true); } catch (x) { setErr(x); } }}>{s.archived_at ? "Restore" : "Archive"}</button>}
          {!isNew && <Link className="btn ghost" to={`/services/${s.slug}`} target="_blank">View page</Link>}</div>
      </div>
      {!isNew && (
        <div className="cols-2">
          <div className="card scroll"><h3>Application form fields</h3>
            <p className="muted">Extra questions for this service. Category-wide questions (for example on Account Recovery) apply automatically. Never ask for passwords, PINs or codes.</p>
            <table><thead><tr><th>Key</th><th>Label</th><th>Type</th><th>Req.</th><th /></tr></thead><tbody>
              {fields.map((f) => <tr key={f.id}><td>{f.key}</td><td>{f.label}</td><td>{f.field_type}</td><td>{f.required ? "Yes" : ""}</td>
                <td><button className="chip" onClick={() => saveField({ ...f, active: !f.active })}>{f.active ? "Disable" : "Enable"}</button></td></tr>)}
            </tbody></table>
            <div className="row mt">
              <div><label htmlFor="nf-k">Key (a-z, _)</label><input id="nf-k" value={nf.key} onChange={(e) => setNf({ ...nf, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} /></div>
              <div><label htmlFor="nf-l">Label</label><input id="nf-l" value={nf.label} onChange={(e) => setNf({ ...nf, label: e.target.value })} /></div>
              <div><label htmlFor="nf-t">Type</label><select id="nf-t" value={nf.field_type} onChange={(e) => setNf({ ...nf, field_type: e.target.value })}>{["text", "textarea", "number", "date", "select", "checkbox", "email", "phone", "country", "county"].map((t) => <option key={t}>{t}</option>)}</select></div>
              <div><label htmlFor="nf-r">Required</label><select id="nf-r" value={nf.required ? "1" : "0"} onChange={(e) => setNf({ ...nf, required: e.target.value === "1" })}><option value="0">No</option><option value="1">Yes</option></select></div>
            </div>
            {nf.field_type === "select" && <><label htmlFor="nf-o">Options (one per line)</label><textarea id="nf-o" rows={3} value={nf.options} onChange={(e) => setNf({ ...nf, options: e.target.value })} /></>}
            <div className="mt"><button className="btn sm" disabled={!/^[a-z][a-z0-9_]{0,39}$/.test(nf.key) || nf.label.length < 2} onClick={async () => { await saveField(nf); setNf({ ...nf, key: "", label: "", options: "" }); }}>Add field</button></div>
          </div>
          <div className="card"><h3>Requirements & documents</h3>
            <ul>{reqs.map((r) => <li key={r.id}><b>{r.label}</b> <small className="muted">({r.kind}{r.required ? ", required" : ""})</small>{r.details && <div className="muted">{r.details}</div>}
              <button className="chip" onClick={async () => { await supabase.from("service_requirements").delete().eq("id", r.id); setReqs(reqs.filter((x) => x.id !== r.id)); }}>Remove</button></li>)}</ul>
            <div className="row"><div><label htmlFor="nr-k">Type</label><select id="nr-k" value={nr.kind} onChange={(e) => setNr({ ...nr, kind: e.target.value })}><option value="document">Document</option><option value="requirement">Requirement</option><option value="eligibility">Eligibility</option></select></div>
              <div><label htmlFor="nr-l">Label</label><input id="nr-l" value={nr.label} onChange={(e) => setNr({ ...nr, label: e.target.value })} /></div></div>
            <label htmlFor="nr-d">Details</label><input id="nr-d" value={nr.details} onChange={(e) => setNr({ ...nr, details: e.target.value })} />
            <div className="mt"><button className="btn sm" disabled={nr.label.trim().length < 2} onClick={async () => { await saveReq({ ...nr, details: nr.details || null }); setNr({ ...nr, label: "", details: "" }); }}>Add</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminServices() {
  return (
    <Routes>
      <Route index element={<Categories />} />
      <Route path="category/:id" element={<CategoryServices />} />
      <Route path="edit/:id" element={<ServiceEditor />} />
    </Routes>
  );
}

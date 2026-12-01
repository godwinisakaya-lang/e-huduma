import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { isConfigured } from "../lib/db";
import { requestPath } from "../lib/contact";
import type { Category, ServiceItem } from "../lib/types";
import { tr } from "../lib/i18n";

/** Prominent ticket-tracking shortcut placed directly under the (unchanged) hero. */
export function TrackShortcut() {
  const [ref, setRef] = useState("");
  const nav = useNavigate();
  const go = (e: FormEvent) => { e.preventDefault(); nav(`/track${ref.trim() ? `?ref=${encodeURIComponent(ref.trim().toUpperCase())}` : ""}`); };
  return (
    <div className="wrap" style={{ marginBottom: 36 }}>
      <form className="track-strip" onSubmit={go} aria-label={tr("Track a request")}>
        <b>{tr("Already sent a request?")}</b>
        <label htmlFor="trk" className="sr-only">{tr("Ticket number")}</label>
        <input id="trk" placeholder="EHD-2026-000123" value={ref} onChange={(e) => setRef(e.target.value)} />
        <button className="btn sm">{tr("Track my request")}</button>
        <Link to="/account" style={{ color: "#fff", fontSize: 14 }}>{tr("My account")} →</Link>
      </form>
    </div>
  );
}

/** Popular, recently added and suggested searches, from the live catalogue. */
export function PopularServices({ categories, services }: { categories: Category[]; services: ServiceItem[] }) {
  const [popular, setPopular] = useState<{ slug: string; name: string; category_id: string }[]>([]);
  useEffect(() => { if (isConfigured) api.popular().then(setPopular).catch(() => {}); }, []);
  const featured = popular.length ? popular : services.filter((s) => s.featured).slice(0, 8).map((s) => ({ slug: s.slug, name: s.name, category_id: s.categoryId }));
  const recent = services.filter((s) => s.isBuiltin === false && s.createdAt).sort((a, b) => (b.createdAt! > a.createdAt! ? 1 : -1)).slice(0, 6);
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? "";
  const SEARCHES = ["KRA PIN", "Nil returns", "Driving licence renewal", "Passport", "HELB loan", "Business name", "Good conduct", "Hacked account"];
  if (!featured.length && !recent.length) return null;
  return (
    <section className="block" style={{ paddingTop: 0 }}><div className="wrap">
      <h2>{tr("Popular services")}</h2>
      <div className="grid">
        {featured.map((s) => (
          <div className="card" key={s.slug}>
            <h3>{s.name}</h3><p>{tr(catName(s.category_id))}</p>
            <Link className="btn sm" to={requestPath(s.category_id, s.name)}>{tr("Get Assistance")}</Link>{" "}
            <Link className="btn sm ghost" to={`/services/${s.slug}`}>{tr("Details")}</Link>
          </div>
        ))}
      </div>
      {recent.length > 0 && <>
        <h3 className="mt">{tr("Recently added")}</h3>
        <div className="chips">{recent.map((s) => <Link key={s.slug} className="chip" to={`/services/${s.slug}`}>{s.name}</Link>)}</div>
      </>}
      <p className="muted mt" style={{ marginBottom: 6 }}>{tr("People often search for:")}</p>
      <div className="chips" style={{ marginTop: 0 }}>{SEARCHES.map((q) => <Link key={q} className="chip" to={`/services?q=${encodeURIComponent(q)}`}>{tr(q)}</Link>)}</div>
    </div></section>
  );
}

export function HowItWorks() {
  return (
    <section className="block" style={{ paddingTop: 0 }}><div className="wrap">
      <h2>{tr("How EHUDUMA works")}</h2>
      <p className="sub">{tr("One clear process for every service, from anywhere in Kenya or abroad.")}</p>
      <div className="how">
        <div className="card"><h3>{tr("Send your request")}</h3><p>{tr("Choose a service and fill a short form. No account needed. You get a ticket number like EHD-2026-000123 by SMS.")}</p></div>
        <div className="card"><h3>{tr("We review and quote")}</h3><p>{tr("An agent in the right department checks your request and confirms what is needed and EHUDUMA's fee before any work starts.")}</p></div>
        <div className="card"><h3>{tr("Pay securely")}</h3><p>{tr("Pay EHUDUMA's fee by M-Pesa on your phone. Official government fees are separate and paid to the authority.")}</p></div>
        <div className="card"><h3>{tr("Track every step")}</h3><p>{tr("Follow progress, upload documents and message your agent. Download completed documents and rate the service.")}</p></div>
      </div>
    </div></section>
  );
}

export function TrustSection() {
  return (
    <section className="block" style={{ paddingTop: 0 }}><div className="wrap">
      <h2>{tr("Your information is safe with us")}</h2>
      <div className="grid">
        <div className="card"><h3>{tr("🔒 We never ask for secrets")}</h3><p>{tr("No passwords, PINs, M-Pesa PINs or OTPs. You complete sensitive sign-ins yourself on the official portal.")}</p></div>
        <div className="card"><h3>{tr("📁 Private documents")}</h3><p>{tr("Uploads are stored privately and opened only by the agents handling your request, through short-lived secure links. Every access is logged.")}</p></div>
        <div className="card"><h3>{tr("🧾 Clear fees")}</h3><p>{tr("EHUDUMA's assistance fee is always shown separately from official government fees. You get a receipt for every payment.")}</p></div>
        <div className="card"><h3>{tr("👤 Accountable agents")}</h3><p>{tr("Every update on your ticket is recorded with the agent's name and time. You can see the full history and complain if something is wrong.")}</p></div>
      </div>
      <p className="logo-disclaimer">{tr("EHUDUMA is privately operated and is not a government website. Requests are processed by the relevant authorities, whose timelines and decisions we do not control. We handle personal data in line with Kenya's Data Protection Act, 2019.")}</p>
    </div></section>
  );
}

export function Testimonials() {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof api.testimonials>>>([]);
  useEffect(() => { if (isConfigured) api.testimonials().then(setRows).catch(() => {}); }, []);
  if (!rows.length) return null;   // only genuine, verified reviews; nothing is shown until customers leave them
  return (
    <section className="block" style={{ paddingTop: 0 }}><div className="wrap">
      <h2>{tr("What customers say")}</h2>
      <p className="sub">{tr("Verified reviews from customers whose requests we completed.")}</p>
      <div className="grid">
        {rows.map((r) => (
          <figure className="card" key={r.id} style={{ margin: 0 }}>
            <div aria-label={`${r.overall} out of 5`} style={{ color: "var(--red)" }}>{"★".repeat(r.overall)}{"☆".repeat(5 - r.overall)}</div>
            <blockquote className="quote">{r.comment}</blockquote>
            <figcaption className="muted">{r.display_name}{r.service_name ? ` · ${r.service_name}` : ""}</figcaption>
          </figure>
        ))}
      </div>
    </div></section>
  );
}

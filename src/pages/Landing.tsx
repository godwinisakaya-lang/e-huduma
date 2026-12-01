import { Link, useParams } from "react-router-dom";
import { LANDINGS } from "../data/landing";
import { useSeo } from "../lib/useSeo";
import { TEL, requestPath, whatsapp } from "../lib/contact";
import Headset from "../components/Headset";
import ConsultationFee from "../components/ConsultationFee";
import { tr } from "../lib/i18n";

export default function Landing() {
  const { slug } = useParams();
  const p = LANDINGS.find((l) => l.slug === slug);
  useSeo(p?.title || "Guide", p?.meta);
  if (!p) return <section className="block wrap"><h2>{tr("Guide not found")}</h2><Link className="btn" to="/services">{tr("Browse all services")}</Link></section>;
  const others = LANDINGS.filter((l) => l.categoryId === p.categoryId && l.slug !== p.slug);
  return (
    <section className="block"><div className="wrap narrow">
      <p><Link to="/">{tr("Home")}</Link> / <Link to={`/category/${p.categoryId}`}>{tr("Services")}</Link></p>
      <h1 style={{ fontSize: 36 }}>{p.h1}</h1>
      <p style={{ fontSize: 18 }}>{p.intro}</p>
      <div className="card" style={{ marginBottom: 14 }}><h3>{tr("How we help")}</h3><ul>{p.points.map((x) => <li key={x}>{x}</li>)}</ul></div>
      {p.categoryId === "recovery" && <ConsultationFee />}
      <div className="card" style={{ marginBottom: 14 }}><h3>{tr("Fees")}</h3><p>{tr("EHUDUMA’s assistance fee: request a quote. Any official government, embassy or platform fee is separate and paid to them. Processing times are set by the relevant authority and may vary.")}</p></div>
      {p.links.length > 0 && <div className="card" style={{ marginBottom: 14 }}><h3>{tr("Official links")}</h3>{p.links.map((l) => <p key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a></p>)}</div>}
      <div className="card" style={{ marginBottom: 18 }}><h3>{p.faq[0]}</h3><p>{p.faq[1]}</p></div>
      <div className="hero-cta">
        <Link className="btn" to={requestPath(p.categoryId, p.service)}>{tr("Request Assistance")}</Link>
        <a className="btn agent" href={TEL}><Headset size={16} />{tr("Talk to an Agent")}</a>
        <a className="btn" href={whatsapp(`Hello EHUDUMA, I need help with: ${p.h1}`)} target="_blank" rel="noopener noreferrer">{tr("Chat on WhatsApp")}</a>
      </div>
      {others.length > 0 && <p style={{ marginTop: 24 }}>{tr("Related:")} {others.map((o, i) => <span key={o.slug}>{i > 0 && " · "}<Link to={`/guides/${o.slug}`}>{o.title}</Link></span>)}</p>}
      <p style={{ fontSize: 13, color: "var(--mute)" }}>{tr("EHUDUMA is independent and is not affiliated with any government agency, embassy or online platform named here.")}</p>
    </div></section>
  );
}

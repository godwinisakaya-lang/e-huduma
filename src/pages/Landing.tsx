import { Link, useParams } from "react-router-dom";
import { LANDINGS } from "../data/landing";
import { useSeo } from "../lib/useSeo";
import { TEL, requestPath, whatsapp } from "../lib/contact";
import Headset from "../components/Headset";
import ConsultationFee from "../components/ConsultationFee";

export default function Landing() {
  const { slug } = useParams();
  const p = LANDINGS.find((l) => l.slug === slug);
  useSeo(p?.title || "Guide", p?.meta);
  if (!p) return <section className="block wrap"><h2>Guide not found</h2><Link className="btn" to="/services">Browse all services</Link></section>;
  const others = LANDINGS.filter((l) => l.categoryId === p.categoryId && l.slug !== p.slug);
  return (
    <section className="block"><div className="wrap narrow">
      <p><Link to="/">Home</Link> / <Link to={`/category/${p.categoryId}`}>Services</Link></p>
      <h1 style={{ fontSize: 36 }}>{p.h1}</h1>
      <p style={{ fontSize: 18 }}>{p.intro}</p>
      <div className="card" style={{ marginBottom: 14 }}><h3>How we help</h3><ul>{p.points.map((x) => <li key={x}>{x}</li>)}</ul></div>
      {p.categoryId === "recovery" && <ConsultationFee />}
      <div className="card" style={{ marginBottom: 14 }}><h3>Fees</h3><p>EHUDUMA’s assistance fee: request a quote. Any official government, embassy or platform fee is separate and paid to them. Processing times are set by the relevant authority and may vary.</p></div>
      {p.links.length > 0 && <div className="card" style={{ marginBottom: 14 }}><h3>Official links</h3>{p.links.map((l) => <p key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a></p>)}</div>}
      <div className="card" style={{ marginBottom: 18 }}><h3>{p.faq[0]}</h3><p>{p.faq[1]}</p></div>
      <div className="hero-cta">
        <Link className="btn" to={requestPath(p.categoryId, p.service)}>Request Assistance</Link>
        <a className="btn agent" href={TEL}><Headset size={16} />Talk to an Agent</a>
        <a className="btn" href={whatsapp(`Hello EHUDUMA, I need help with: ${p.h1}`)} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
      </div>
      {others.length > 0 && <p style={{ marginTop: 24 }}>Related: {others.map((o, i) => <span key={o.slug}>{i > 0 && " · "}<Link to={`/guides/${o.slug}`}>{o.title}</Link></span>)}</p>}
      <p style={{ fontSize: 13, color: "var(--mute)" }}>EHUDUMA is independent and is not affiliated with any government agency, embassy or online platform named here.</p>
    </div></section>
  );
}

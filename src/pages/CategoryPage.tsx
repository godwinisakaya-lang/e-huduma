import { Link, useParams } from "react-router-dom";
import { useCatalogue } from "../lib/useCatalogue";
import { useSeo } from "../lib/useSeo";
import { TEL, requestPath, whatsapp } from "../lib/contact";
import { DETAILS, DOCS_NOTE } from "../data/details";
import { LANDINGS } from "../data/landing";
import CategoryLogo from "../components/CategoryLogo";
import Headset from "../components/Headset";
import VisaPlanner from "../components/VisaPlanner";
import MissionFinder from "../components/MissionFinder";
import ConsultationFee from "../components/ConsultationFee";

export default function CategoryPage() {
  const { id } = useParams();
  const { categories, services } = useCatalogue();
  const c = categories.find((x) => x.id === id);
  const d = c ? DETAILS[c.id] : undefined;
  useSeo(c?.name || "Service category", c ? `${c.name} assistance online in Kenya. ${c.blurb}.` : undefined);
  if (!c) return <section className="block wrap"><h2>Category not found</h2><Link className="btn" to="/services">Browse all services</Link></section>;
  const list = services.filter((s) => s.categoryId === c.id);
  const guides = LANDINGS.filter((l) => l.categoryId === c.id);
  return (
    <section className="block"><div className="wrap narrow">
      <p><Link to="/services">All services</Link> / {c.name}</p>
      <CategoryLogo categoryId={c.id} height={72} />
      <h1 style={{ fontSize: 36 }}>{c.icon} {c.name}</h1>
      <p style={{ fontSize: 18 }}>{d?.about ?? c.blurb}</p>
      <div className="card" style={{ marginBottom: 14 }}><h3>Who it’s for</h3><p>{d?.who ?? "Anyone who needs help with these services."}</p></div>
      {d?.eligibility && <div className="card" style={{ marginBottom: 14 }}><h3>Eligibility</h3><p>{d.eligibility}</p></div>}
      {c.id === "visa" && <VisaPlanner />}
      {c.id === "diaspora" && <MissionFinder />}
      <div className="card" style={{ marginBottom: 14 }}><h3>Requirements</h3>
        <p>{DOCS_NOTE}</p>
        <p>Requirements differ for each service. Complete sign-in steps yourself on the official portal and never share a password, PIN, code or OTP with anyone, including us.</p></div>
      {c.id === "recovery" && <ConsultationFee />}
      <div className="card" style={{ marginBottom: 14 }}><h3>Fees</h3><p>{c.id === "recovery" && <><b>Consultation fee:</b> KSh 500, fixed and payable before the consultation begins. </>}<b>EHUDUMA assistance fee:</b> {c.id === "recovery" ? "quoted after the consultation." : "request a quote."} <b>Official fees:</b> set by the relevant authority or platform and paid separately. Processing times are set by them and may vary.</p></div>
      {d?.links && <div className="card" style={{ marginBottom: 14 }}><h3>Official links</h3>{d.links.map((l) => <p key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a></p>)}</div>}
      <div className="card" style={{ marginBottom: 18 }}><h3>Services we assist with</h3>
        <div className="svc-list">{list.map((s) => (
          <div className="svc-row" key={s.slug}><Link to={`/services/${s.slug}`}>{s.name}</Link>
            <Link className="btn sm ghost" to={requestPath(c.id, s.name)}>Request</Link></div>
        ))}</div></div>
      {d?.faqs && <div style={{ marginBottom: 18 }}><h2>FAQs</h2>{d.faqs.map(([q, a]) => <details className="card" style={{ marginBottom: 10 }} key={q}><summary style={{ cursor: "pointer", fontWeight: 600 }}>{q}</summary><p style={{ marginTop: 10 }}>{a}</p></details>)}</div>}
      <div className="hero-cta">
        <Link className="btn" to={requestPath(c.id)}>Request Assistance</Link>
        <a className="btn agent" href={TEL}><Headset size={16} />Talk to an Agent</a>
        <a className="btn" href={whatsapp(`Hello EHUDUMA, I need help with ${c.name}.`)} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
      </div>
      {guides.length > 0 && <p style={{ marginTop: 20 }}>Guides: {guides.map((g, i) => <span key={g.slug}>{i > 0 && " · "}<Link to={`/guides/${g.slug}`}>{g.title}</Link></span>)}</p>}
      <p style={{ fontSize: 13, color: "var(--mute)", marginTop: 18 }}>The logo identifies the institution these services belong to. EHUDUMA is independent and is not affiliated with or endorsed by it.</p>
    </div></section>
  );
}

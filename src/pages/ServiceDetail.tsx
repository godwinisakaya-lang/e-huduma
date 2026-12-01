import { Link, useParams } from "react-router-dom";
import { useCatalogue } from "../lib/useCatalogue";
import { useSeo } from "../lib/useSeo";
import { requestPath, whatsapp } from "../lib/contact";
import CategoryLogo from "../components/CategoryLogo";
import ConsultationFee from "../components/ConsultationFee";

export default function ServiceDetail() {
  const { slug } = useParams();
  const { categories, services } = useCatalogue();
  const s = services.find((x) => x.slug === slug);
  const cat = categories.find((c) => c.id === s?.categoryId);
  useSeo(s?.name || "Service", s ? `${s.name} assistance online in Kenya.` : undefined);
  if (!s || !cat) return <section className="block wrap"><h2>Service not found</h2><Link className="btn" to="/services">Browse all services</Link></section>;
  const portal = "Complete sensitive sign-in steps yourself on the official government portal. We never ask for your passwords, PINs or OTPs.";
  return (
    <section className="block"><div className="wrap narrow">
      <p><Link to="/services">All services</Link> / <Link to={`/category/${cat.id}`}>{cat.name}</Link></p>
      <CategoryLogo categoryId={cat.id} height={72} />
      <h1 style={{ fontSize: 34 }}>{s.name}</h1>
      <p>{s.description || `${cat.name}: ${cat.blurb}.`}</p>
      <div className="card" style={{ marginBottom: 14 }}><h3>Who qualifies</h3><p>Eligibility is set by the relevant authority. Tell us your situation and we confirm it against the official requirements.</p></div>
      <div className="card" style={{ marginBottom: 14 }}><h3>Required documents</h3><p>Listed on the official portal and confirmed with you before work starts. We do not guess requirements.</p></div>
      <div className="card" style={{ marginBottom: 14 }}><h3>How it works</h3>
        <ol className="steps"><li>Send your request. No account needed.</li><li>We review it and confirm what is needed and our assistance fee.</li><li>You pay EHUDUMA’s assistance fee only after we agree on the work.</li><li>We guide or assist through the official portal. {portal}</li><li>Track progress with your reference number.</li></ol></div>
      <div className="card" style={{ marginBottom: 14 }}><h3>Fees and timing</h3>
        <p><b>Official government fee:</b> shown on the official portal. Not included in our fee.</p>
        {cat.id === "recovery" ? <ConsultationFee compact /> : null}
        <p><b>EHUDUMA assistance fee:</b> {cat.id === "recovery" ? "quoted after the consultation." : "request a quote."}</p>
        <p><b>Processing time:</b> set by the authority and may vary.</p></div>
      <p style={{ fontSize: 13, color: "var(--mute)" }}>The logo identifies the institution this service belongs to. EHUDUMA is independent and is not affiliated with or endorsed by it.</p>
      <Link className="btn" to={requestPath(cat.id, s.name)}>Request This Service</Link>{" "}
      <a className="btn" target="_blank" rel="noopener noreferrer" href={whatsapp(`Hello EHUDUMA, I need help with: ${s.name}`)}>Ask Us on WhatsApp</a>
    </div></section>
  );
}

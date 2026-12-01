import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useCatalogue } from "../lib/useCatalogue";
import { useSeo } from "../lib/useSeo";
import { requestPath, whatsapp } from "../lib/contact";
import { api, kes } from "../lib/api";
import { isConfigured } from "../lib/db";
import type { Requirement } from "../lib/types";
import CategoryLogo from "../components/CategoryLogo";
import ConsultationFee from "../components/ConsultationFee";
import { tr } from "../lib/i18n";

export default function ServiceDetail() {
  const { slug } = useParams();
  const { categories, services } = useCatalogue();
  const s = services.find((x) => x.slug === slug);
  const cat = categories.find((c) => c.id === s?.categoryId);
  const [reqs, setReqs] = useState<Requirement[]>([]);
  useEffect(() => { if (s?.id && isConfigured) api.requirements(s.id).then(setReqs).catch(() => setReqs([])); }, [s?.id]);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  useSeo(s?.seoTitle || s?.name || "Service", s ? (s.seoDescription || `${s.name} assistance online in Kenya.`) : undefined, {
    jsonLd: s && cat ? { "@context": "https://schema.org", "@graph": [
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Services", item: `${origin}/services` },
        { "@type": "ListItem", position: 2, name: cat.name, item: `${origin}/category/${cat.id}` },
        { "@type": "ListItem", position: 3, name: s.name, item: `${origin}/services/${s.slug}` }] },
      { "@type": "Service", name: s.name, serviceType: cat.name, areaServed: "KE", provider: { "@type": "Organization", name: "EHUDUMA" },
        ...(s.ehudumaFee != null ? { offers: { "@type": "Offer", price: s.ehudumaFee, priceCurrency: "KES", description: "EHUDUMA assistance fee only" } } : {}) }] } : null,
  });
  if (!s || !cat) return <section className="block wrap"><h2>{tr("Service not found")}</h2><Link className="btn" to="/services">{tr("Browse all services")}</Link></section>;
  const portal = "Complete sensitive sign-in steps yourself on the official government portal. We never ask for your passwords, PINs or OTPs.";
  const docs = reqs.filter((r) => r.kind === "document"); const other = reqs.filter((r) => r.kind !== "document");
  return (
    <section className="block"><div className="wrap narrow">
      <nav aria-label={tr("Breadcrumb")}><p><Link to="/services">{tr("All services")}</Link> / <Link to={`/category/${cat.id}`}>{tr(cat.name)}</Link> / {s.name}</p></nav>
      <CategoryLogo categoryId={cat.id} height={72} />
      <h1 style={{ fontSize: 34 }}>{s.name}</h1>
      <p>{s.description || `${tr(cat.name)}: ${tr(cat.blurb)}.`}</p>
      {s.detailedDescription && <p style={{ whiteSpace: "pre-wrap" }}>{s.detailedDescription}</p>}
      {s.availability === "limited" && <p className="warn">{tr("Limited availability right now. Contact us before applying.")}</p>}
      {s.availability === "unavailable" && <p className="warn">{tr("This service is temporarily unavailable.")}</p>}
      <div className="card" style={{ marginBottom: 14 }}><h3>{tr("Who qualifies")}</h3>
        {other.length ? <ul>{other.map((r) => <li key={r.id}>{r.label}{r.details ? `: ${r.details}` : ""}</li>)}</ul>
          : <p>{tr("Eligibility is set by the relevant authority. Tell us your situation and we confirm it against the official requirements.")}</p>}</div>
      <div className="card" style={{ marginBottom: 14 }}><h3>{tr("Required documents")}</h3>
        {docs.length ? <ul>{docs.map((r) => <li key={r.id}>{r.label}{r.required ? "" : tr(" (if applicable)")}{r.details ? `: ${r.details}` : ""}</li>)}</ul>
          : <p>{s.requirementsSummary || "Listed on the official portal and confirmed with you before work starts. We do not guess requirements."}</p>}</div>
      <div className="card" style={{ marginBottom: 14 }}><h3>{tr("How it works")}</h3>
        <ol className="steps"><li>{tr("Send your request. No account needed. You get a ticket number by SMS.")}</li><li>{tr("We review it and confirm what is needed and our assistance fee.")}</li><li>{tr("You pay EHUDUMA’s assistance fee by M-Pesa")}{s.paymentUpfront ? tr(" before work starts") : tr(" only after we agree on the work")}.</li><li>{tr("We guide or assist through the official portal.")} {portal}</li><li>{tr("Track progress, upload documents and download completed work with your ticket number.")}</li></ol></div>
      <div className="card" style={{ marginBottom: 14 }}><h3>{tr("Fees and timing")}</h3>
        {cat.id === "recovery" ? <ConsultationFee compact /> : null}
        <p><b>{tr("EHUDUMA assistance fee:")}</b> {s.ehudumaFee != null ? kes(s.ehudumaFee) : tr("request a quote")}{s.ehudumaFeeNote && cat.id !== "recovery" ? `. ${s.ehudumaFeeNote}` : ""}</p>
        <p><b>{tr("Official government fee:")}</b> {s.officialFee != null ? `${kes(s.officialFee)}${s.officialFeeNote ? ` (${s.officialFeeNote})` : ""}, paid to the authority` : (s.officialFeeNote || "shown on the official portal. Not included in our fee.")}</p>
        {(s.thirdPartyFee != null || s.thirdPartyFeeNote) && <p><b>{tr("Third-party charges:")}</b> {s.thirdPartyFee != null ? kes(s.thirdPartyFee) : ""} {s.thirdPartyFeeNote}</p>}
        <p><b>{tr("EHUDUMA handling time:")}</b> {s.handlingTime || "confirmed when we review your request"}.</p>
        <p><b>{tr("Processing by the authority:")}</b> {s.authorityDisclaimer || "set by the authority and may vary."}</p></div>
      <p style={{ fontSize: 13, color: "var(--mute)" }}>{tr("The logo identifies the institution this service belongs to. EHUDUMA is independent and is not affiliated with or endorsed by it.")}</p>
      <Link className="btn" to={requestPath(cat.id, s.name)}>{tr("Request This Service")}</Link>{" "}
      <a className="btn" target="_blank" rel="noopener noreferrer" href={whatsapp(`Hello EHUDUMA, I need help with: ${s.name}`)}>{tr("Ask Us on WhatsApp")}</a>
    </div></section>
  );
}

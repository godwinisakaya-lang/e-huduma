import { FAQS } from "../data/catalogue";
import { EMAIL, PHONE_DISPLAY, TEL, whatsapp } from "../lib/contact";
import { useSeo } from "../lib/useSeo";
import { Link } from "react-router-dom";
import { tr } from "../lib/i18n";

export default function Info() {
  useSeo("About & Contact", "About EHUDUMA, contact details, FAQs and privacy information.");
  return (
    <section className="block"><div className="wrap narrow">
      <h2>{tr("About EHUDUMA")}</h2>
      <p>{tr("EHUDUMA is an independent digital assistance platform committed to making essential services easier to access. We help individuals, businesses and organisations navigate online applications, documentation and digital processes conveniently from wherever they are.")}</p>
      <p>{tr("Our goal is to simplify access, save time and deliver a reliable customer experience through technology and dedicated support.")}</p>
      <p><b>{tr("EHUDUMA is privately operated and is not an official Government of Kenya, Huduma Kenya or eCitizen website.")}</b></p>
      <div className="chips">{["Convenience", "Integrity", "Reliability", "Transparency", "Customer satisfaction", "Digital accessibility"].map((v) => <span className="pill" key={v}>{tr(v)}</span>)}</div>
      <h2 style={{ marginTop: 36 }}>{tr("Contact us")}</h2>
      <div className="card"><p>{tr("Phone:")} <a href={TEL}>{PHONE_DISPLAY}</a></p><p>{tr("WhatsApp:")} <a href={whatsapp()} target="_blank" rel="noopener noreferrer">0748 495 299</a></p><p>{tr("Email:")} <a href={`mailto:${EMAIL}`}>{EMAIL}</a></p><Link className="btn" to="/request">{tr("Send an enquiry")}</Link></div>
      <h2 style={{ marginTop: 36 }}>{tr("Frequently asked questions")}</h2>
      {FAQS.map(([q, a]) => <details className="card" style={{ marginBottom: 10 }} key={q}><summary style={{ cursor: "pointer", fontWeight: 600 }}>{tr(q)}</summary><p style={{ marginTop: 10 }}>{tr(a)}</p></details>)}
      <h2 style={{ marginTop: 36 }}>{tr("Privacy and document handling")}</h2>
      <p>{tr("We process personal data under Kenya’s Data Protection Act, 2019. We use your details only to handle your request, keep documents private, and never store government portal credentials. You can ask us to correct or delete your data at any time. By submitting a request you consent to this use.")}</p>
      <h2 style={{ marginTop: 36 }}>{tr("Terms")}</h2>
      <p>{tr("EHUDUMA charges only for its own assistance. Account recovery services carry a fixed KSh 500 consultation fee payable before the consultation begins; other service fees are agreed with you first. Official government fees are separate and paid to the relevant authority. A request being received by EHUDUMA does not mean it has been submitted to any government agency. We will tell you when that happens.")}</p>
    </div></section>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { COUNTRIES, VISA_LINKS, ETA_URL } from "../data/countries";
import { tr } from "../lib/i18n";

const PURPOSES = ["Tourist", "Business", "Student", "Work", "Transit", "Family / dependant"];

export default function VisaPlanner() {
  const [country, setCountry] = useState("");
  const [purpose, setPurpose] = useState("Tourist");
  const link = VISA_LINKS[country];
  const note = `Destination: ${country}. Purpose: ${purpose}.`;
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <h3>{tr("Plan your visa application")}</h3>
      <div className="row">
        <div><label htmlFor="vc">{tr("Destination country")}</label>
          <select id="vc" value={country} onChange={(e) => setCountry(e.target.value)}><option value="">{tr("Select a country")}</option>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label htmlFor="vp">{tr("Purpose of travel")}</label>
          <select id="vp" value={purpose} onChange={(e) => setPurpose(e.target.value)}>{PURPOSES.map((p) => <option key={p}>{p}</option>)}</select></div>
      </div>
      {country && (
        <div style={{ marginTop: 16 }}>
          <p><b>{tr("Visa type:")}</b> {purpose} {tr("visa or permit, as offered by")} {country}{tr(". Exact visa names differ by country.")}</p>
          <p><b>{tr("Eligibility:")}</b> {tr("Set by")} {country}{tr("’s immigration authority. It depends on your passport, purpose and travel history. We help you check it.")}</p>
          <p><b>{tr("Required documents:")}</b> {tr("Published by the embassy or immigration authority. We confirm the current list with you and prepare your documents against it.")}</p>
          <p><b>{tr("Procedure:")}</b> {tr("1) Confirm the visa type. 2) Prepare documents and forms. 3) Book appointments where required. 4) Submit through the official channel: embassy, consulate, visa centre or online portal.")}</p>
          <p><b>{tr("Official link:")}</b> {link ? <a href={link} target="_blank" rel="noopener noreferrer">{link}</a> : `Use the official immigration website or the embassy of ${country}. We help you find the right one.`}</p>
          <p><b>{tr("Processing information:")}</b> {tr("Shown only where officially published. Check the official link. Timelines can change.")}</p>
          <p><b>{tr("EHUDUMA assistance charges:")}</b> {tr("Request a quote. Embassy and government fees are separate and paid to them.")}</p>
          <Link className="btn" to={`/request?c=visa&n=${encodeURIComponent(note)}`}>{tr("Request assistance for")} {country}</Link>
        </div>
      )}
      <p className="warn" style={{ marginTop: 16 }}>{tr("We assist with applications. Visas are issued only by the relevant embassy or immigration authority. We cannot guarantee approval. Coming to Kenya? Apply for the eTA on the")} <a href={ETA_URL} target="_blank" rel="noopener noreferrer">{tr("official Kenya eTA site")}</a>.</p>
    </div>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { COUNTRIES, MFA_URL } from "../data/countries";
import { tr } from "../lib/i18n";

export default function MissionFinder() {
  const [country, setCountry] = useState("");
  const note = `I live in ${country}.`;
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <h3>{tr("Which Kenyan mission serves you?")}</h3>
      <label htmlFor="dc">{tr("Country where you live")}</label>
      <select id="dc" value={country} onChange={(e) => setCountry(e.target.value)}><option value="">{tr("Select a country")}</option>{COUNTRIES.map((c) => <option key={c}>{c}</option>)}</select>
      {country && (
        <div style={{ marginTop: 14 }}>
          <p>{tr("Find the Kenyan embassy, high commission or consulate that serves")} {country} {tr("on the Ministry of Foreign and Diaspora Affairs website:")} <a href={MFA_URL} target="_blank" rel="noopener noreferrer">{MFA_URL}</a>{tr(". Contact details change, so always use the official source.")}</p>
          <p>{tr("Some services, such as certain consular and document-authentication matters, must be completed through the mission. Others, such as KRA, NSSF, HELB and eCitizen, are done online. We tell you which applies to your request before any work starts.")}</p>
          <Link className="btn" to={`/request?c=diaspora&n=${encodeURIComponent(note)}`}>{tr("Request help from")} {country}</Link>
        </div>
      )}
    </div>
  );
}

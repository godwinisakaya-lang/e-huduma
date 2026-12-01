import { useState } from "react";
import { Link } from "react-router-dom";
import { TEL, whatsapp } from "../lib/contact";
import Headset from "./Headset";

export default function SupportWidget() {
  const [open, setOpen] = useState(false);
  return (
    <div className="fab">
      {open && (
        <div className="menu">
          <b>Need help choosing a service?</b>
          <a className="btn sm agent" href={TEL}><Headset size={16} />Talk to an Agent</a>
          <a className="btn sm" href={whatsapp()} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
          <Link className="btn sm ghost" to="/request" onClick={() => setOpen(false)}>Send an enquiry</Link>
        </div>
      )}
      <button className="main" aria-label="Support options: talk to an agent, WhatsApp or send an enquiry" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "×" : <Headset size={26} />}</button>
    </div>
  );
}

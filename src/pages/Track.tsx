import { useState, type FormEvent } from "react";
import { api } from "../lib/db";
import { useSeo } from "../lib/useSeo";
import { PHONE_DISPLAY } from "../lib/contact";
import type { TrackResult } from "../lib/types";

export default function Track() {
  useSeo("Track My Request", "Check the status of your EHUDUMA request with your reference number and phone number.");
  const [ref, setRef] = useState(""); const [phone, setPhone] = useState("");
  const [res, setRes] = useState<TrackResult | null>(null); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  async function find(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(""); setRes(null);
    try {
      const r = await api.track(ref.trim(), phone);
      r ? setRes(r) : setMsg("No request matches that reference and phone number. Check both and try again.");
    } catch { setMsg(`Tracking is unavailable right now. Please call ${PHONE_DISPLAY}.`); }
    setBusy(false);
  }
  return (
    <section className="block"><div className="wrap narrow">
      <h2>Track My Request</h2>
      <form className="card" onSubmit={find}>
        <label htmlFor="ref">Reference number</label><input id="ref" placeholder="EHD-2026-1234" value={ref} onChange={(e) => setRef(e.target.value)} />
        <label htmlFor="ph">Phone number</label><input id="ph" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <div style={{ marginTop: 16 }}><button className="btn" disabled={busy || !ref || !phone}>{busy ? "Checking…" : "Check status"}</button></div>
      </form>
      {msg && <p className="err" style={{ fontSize: 15 }}>{msg}</p>}
      {res && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>{res.ref}</h3><p>{res.service}</p>
          <p><span className="pill">{res.status}</span></p>
          <p>Submitted: {new Date(res.created).toLocaleDateString("en-KE")}</p>
          {res.updated && <p>Last update: {new Date(res.updated).toLocaleString("en-KE")}</p>}
          <p><b>Support comments:</b> {res.comment || "None yet."}</p>
          {res.needs && <p><b>Outstanding requirements:</b> {res.needs}</p>}
        </div>
      )}
    </div></section>
  );
}

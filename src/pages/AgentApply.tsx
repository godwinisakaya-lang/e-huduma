import { useState, type FormEvent } from "react";
import { rpc } from "../lib/db";
import { useSeo } from "../lib/useSeo";
import { COUNTIES, buildPhone, isValidIntlPhone } from "../lib/contact";
import { tr } from "../lib/i18n";
import PhoneField from "../components/PhoneField";
import { ErrorNote } from "../components/ticket/TicketBits";

/** Public application to join the nationwide EHUDUMA agent network. */
export default function AgentApply() {
  useSeo(tr("Become an EHUDUMA agent"), tr("Join the EHUDUMA agent network and help people in your county access government and digital services."));
  const [code, setCode] = useState("254");
  const [f, setF] = useState({ full_name: "", phone: "", email: "", county: "Nairobi", sub_county: "", coverage: "", experience: "", has_cyber_premises: false, consent: false });
  const [err, setErr] = useState<unknown>(null); const [e, setE] = useState<Record<string, string>>({}); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  async function go(ev: FormEvent) {
    ev.preventDefault();
    const er: Record<string, string> = {};
    if (f.full_name.trim().length < 2) er.full_name = tr("Enter your full name.");
    if (!isValidIntlPhone(code, f.phone)) er.phone = tr("Enter a valid phone number and choose your country code.");
    if (!/^\S+@\S+\.\S+$/.test(f.email)) er.email = tr("Enter a valid email address.");
    if (!f.consent) er.consent = tr("Please accept the data-handling notice.");
    setE(er); if (Object.keys(er).length) return;
    setBusy(true); setErr(null);
    try { await rpc("submit_agent_application", { p: { ...f, phone: buildPhone(code, f.phone) } }); setDone(true); } catch (x) { setErr(x); }
    setBusy(false);
  }
  if (done) return <section className="block"><div className="wrap narrow"><div className="ok"><h2>{tr("Application received")}</h2><p>{tr("Thank you. Our team reviews every application and will contact you by phone or email. Agents are verified before they can handle any customer request.")}</p></div></div></section>;
  return (
    <section className="block"><div className="wrap narrow">
      <h2>{tr("Become an EHUDUMA agent")}</h2>
      <p className="sub">{tr("We are building a verified network of agents across all 47 counties. Agents help customers in their area with government and digital services, earn referral commission, and follow EHUDUMA's standards on privacy and fees.")}</p>
      <div className="grid" style={{ marginBottom: 16 }}>
        <div className="card"><h3>{tr("Who can apply")}</h3><p>{tr("Cyber café owners, digital service providers and people with strong experience of eCitizen, KRA, NTSA and similar portals.")}</p></div>
        <div className="card"><h3>{tr("How it works")}</h3><p>{tr("Apply, get verified and trained, then receive requests from your county through the EHUDUMA agent workspace.")}</p></div>
      </div>
      <form className="card" onSubmit={go} noValidate>
        <div className="row">
          <div><label htmlFor="an">{tr("Full name")}</label><input id="an" autoComplete="name" value={f.full_name} onChange={(x) => setF({ ...f, full_name: x.target.value })} />{e.full_name && <div className="err">{e.full_name}</div>}</div>
          <PhoneField code={code} local={f.phone} onCode={setCode} onLocal={(v) => setF({ ...f, phone: v })} error={e.phone} />
          <div><label htmlFor="ae">{tr("Email")}</label><input id="ae" type="email" autoComplete="email" value={f.email} onChange={(x) => setF({ ...f, email: x.target.value })} />{e.email && <div className="err">{e.email}</div>}</div>
          <div><label htmlFor="ac">{tr("County")}</label><select id="ac" value={f.county} onChange={(x) => setF({ ...f, county: x.target.value })}>{COUNTIES.filter((c) => c !== "Outside Kenya").map((c) => <option key={c} value={c}>{tr(c)}</option>)}</select></div>
          <div><label htmlFor="as">{tr("Sub-county or town")}</label><input id="as" maxLength={60} value={f.sub_county} onChange={(x) => setF({ ...f, sub_county: x.target.value })} /></div>
          <div><label htmlFor="ag">{tr("Areas you can cover")}</label><input id="ag" maxLength={500} value={f.coverage} onChange={(x) => setF({ ...f, coverage: x.target.value })} /></div>
        </div>
        <label htmlFor="ax">{tr("Your experience with online government services")}</label><textarea id="ax" rows={4} maxLength={2000} value={f.experience} onChange={(x) => setF({ ...f, experience: x.target.value })} />
        <label style={{ display: "flex", gap: 8, fontWeight: 400 }}><input type="checkbox" style={{ width: "auto" }} checked={f.has_cyber_premises} onChange={(x) => setF({ ...f, has_cyber_premises: x.target.checked })} />{tr("I run a cyber café or business premises")}</label>
        <label style={{ display: "flex", gap: 8, fontWeight: 400 }}><input type="checkbox" style={{ width: "auto" }} checked={f.consent} onChange={(x) => setF({ ...f, consent: x.target.checked })} />{tr("I agree that EHUDUMA may use these details to assess my application under the Data Protection Act, 2019.")}</label>
        {e.consent && <div className="err">{e.consent}</div>}
        <ErrorNote error={err} />
        <div className="mt"><button className="btn" disabled={busy}>{busy ? tr("Sending…") : tr("Submit application")}</button></div>
      </form>
    </div></section>
  );
}

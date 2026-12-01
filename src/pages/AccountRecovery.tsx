import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { isConfigured } from "../lib/db";
import { useCatalogue } from "../lib/useCatalogue";
import { ErrorNote } from "../components/ticket/TicketBits";
import { useSeo } from "../lib/useSeo";
import { PHONE_DISPLAY, buildPhone, isValidIntlPhone } from "../lib/contact";
import { PLATFORMS } from "../data/countries";
import PhoneField from "../components/PhoneField";
import ConsultationFee, { CONSULT_FEE } from "../components/ConsultationFee";
import { currentLang, tr } from "../lib/i18n";

const ISSUES = ["Forgot password", "Lost access to recovery phone", "Lost access to recovery email", "Two-factor authentication problem", "Account verification trouble", "Suspicious login", "Security setup or assessment", "Other"];
const STATES: Record<string, string> = { hacked: "Hacked", deleted: "Deleted", disabled: "Disabled", locked: "Locked" };
// Picks the matching recovery service (each carries the fixed KSh 500 consultation fee, payable upfront).
const PLATFORM_KEY: Record<string, string> = { "Gmail / Google": "gmail", "Outlook / Hotmail / Microsoft": "outlook", "Yahoo Mail": "yahoo", "iCloud / Apple": "icloud", "Facebook": "facebook", "Instagram": "instagram", "TikTok": "tiktok", "X (Twitter)": "x", "WhatsApp": "whatsapp" };
export function recoveryServiceSlug(platform: string, state: string, slugs: Set<string>): string {
  const k = PLATFORM_KEY[platform];
  const tries = state === "Hacked" ? [`hacked-${k}-account-recovery-guidance`, `hacked-${k}-account-recovery`, `compromised-${k}-account-assistance`, k === "whatsapp" ? "whatsapp-account-compromise-assistance" : "", "securing-compromised-accounts"]
    : state === "Deleted" ? [`deleted-${k}-account-recovery-guidance-where-still-eligible`, `deleted-${k}-account-recovery-guidance-where-supported`, "permanently-deleted-account-eligibility-assessment"]
    : state === "Disabled" ? ["disabled-email-account-assistance", "suspended-social-media-account-appeal-guidance"]
    : [`${k}-account-recovery-guidance`, `${k}-mail-account-recovery-guidance`, `${k}-email-recovery-guidance`, "account-verification-troubleshooting"];
  return tries.find((t) => t && slugs.has(t)) ?? "account-verification-troubleshooting";
}

const SECRET = /password|passcode|\botp\b|\bpin\b|backup code|verification code|security answer|authenticator code|2fa code/i;

export default function AccountRecovery() {
  useSeo("Email & Account Recovery", "Guided recovery for hacked, locked, deleted or disabled email and social accounts. We never ask for your password or codes.");
  const [params] = useSearchParams();
  const { services } = useCatalogue();
  const initState = STATES[params.get("issue") || ""] || "Not sure";
  const [code, setCode] = useState("254");
  const [f, setF] = useState({ name: "", phone: "", account: "", email: "", platform: PLATFORMS[0][0], issue: ISSUES[0], state: initState, date: "", desc: params.get("s") ? `Service: ${params.get("s")}. ` : "", contact: "Phone call", consent: false, fee: false });
  const [e, setE] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false); const [fail, setFail] = useState<unknown>(null); const [done, setDone] = useState<{ ref: string; link: string } | null>(null);
  const set = (k: string) => (ev: any) => setF({ ...f, [k]: ev.target.type === "checkbox" ? ev.target.checked : ev.target.value });

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 2) er.name = tr("Enter your full name.");
    if (!isValidIntlPhone(code, f.phone)) er.phone = tr("Enter a valid phone number and choose your country code.");
    if (f.account.trim().length < 3) er.account = tr("Enter the email address or username of the account.");
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) er.email = tr("Enter a valid email address.");
    if (f.desc.trim().length < 10) er.desc = tr("Describe what happened in at least 10 characters.");
    if (SECRET.test(f.desc) && /\d{4,}|:|=/.test(f.desc)) er.desc = tr("Please remove any password, code or security answer. We never need them.");
    if (!f.fee) er.fee = `Please confirm you understand the ${CONSULT_FEE} consultation fee.`;
    if (!f.consent) er.consent = tr("Please accept the data-handling notice.");
    setE(er); if (Object.keys(er).length) return;
    setBusy(true); setFail(null);
    const recovery = services.filter((x) => x.categoryId === "recovery");
    const named = recovery.find((x) => x.name === params.get("s"));
    const svc = named ?? recovery.find((x) => x.slug === recoveryServiceSlug(f.platform, f.state, new Set(recovery.map((r) => r.slug))));
    try {
      const r = await api.submitRequest({
        name: f.name.trim(), phone: buildPhone(code, f.phone), email: f.email.trim() || undefined, county: "Not applicable",
        category_id: "recovery", service_id: svc?.id, subject: `${f.platform}: ${f.issue}`,
        description: `Consultation fee ${CONSULT_FEE} acknowledged (payable before consultation begins).\n\n${f.desc.trim()}`,
        preferred_contact: f.contact, consent: true, source: "account_recovery", language: currentLang(),
        form_data: { account_identifier: f.account.trim(), platform: f.platform, issue_type: f.issue, account_state: f.state === "Not sure" ? "Not sure" : f.state, lost_access_date: f.date || undefined },
      });
      setDone({ ref: r.ref, link: PLATFORMS.find((p) => p[0] === f.platform)?.[1] || "" });
    } catch (x) { setFail(x); }
    setBusy(false);
  }

  if (done) return (
    <section className="block"><div className="wrap narrow"><div className="ok">
      <h2>{tr("Recovery request received")}</h2>
      <p>{tr("Your reference number is")} <b>{done.ref}</b>{tr(". Our team will contact you using your preferred method. Keep this number and your phone number to track the request.")}</p>
      {done.link && <p>{tr("You can start now on the official page:")} <a href={done.link} target="_blank" rel="noopener noreferrer">{done.link}</a></p>}
      <p><b>{tr("Consultation fee:")}</b> {CONSULT_FEE}{tr(", payable before the consultation begins. You can pay it securely by M-Pesa from your ticket page once online payments are switched on; otherwise our team will send you the official payment details. Never share your M-Pesa PIN or any password.")}</p>
      <p>{tr("Remember: we never ask for your password, codes or security answers, and recovery is never guaranteed.")}</p>
      <Link className="btn" to={`/track?ref=${encodeURIComponent(done.ref)}`}>{tr("Track and pay the consultation fee")}</Link>
    </div></div></section>
  );

  return (
    <section className="block"><div className="wrap narrow">
      <h2>{tr("Email & Account Recovery")}</h2>
      <div className="warn"><b>{tr("Never type your password, OTP, authentication codes, backup codes or security answers here.")}</b> {tr("We do not need them, we will never ask for them, and we never log in to your account for you. All recovery uses the platform’s official process and is not guaranteed, especially for permanently deleted accounts.")}</div>
      <ConsultationFee />
      {!isConfigured && <div className="warn">{tr("Online requests are temporarily unavailable. Please call")} {PHONE_DISPLAY} {tr("or message us on WhatsApp.")}</div>}
      <form className="card" onSubmit={submit} noValidate>
        <div className="row">
          <div><label htmlFor="n">{tr("Full name")}</label><input id="n" value={f.name} onChange={set("name")} autoComplete="name" />{e.name && <div className="err">{e.name}</div>}</div>
          <PhoneField code={code} local={f.phone} onCode={setCode} onLocal={(v) => setF({ ...f, phone: v })} error={e.phone} />
        </div>
        <div className="row">
          <div><label htmlFor="a">{tr("Email or account username")}</label><input id="a" value={f.account} onChange={set("account")} />{e.account && <div className="err">{e.account}</div>}</div>
          <div><label htmlFor="pl">{tr("Platform or service provider")}</label><select id="pl" value={f.platform} onChange={set("platform")}>{PLATFORMS.map(([p]) => <option key={p} value={p}>{tr(p)}</option>)}</select></div>
        </div>
        <div className="row">
          <div><label htmlFor="is">{tr("Type of issue")}</label><select id="is" value={f.issue} onChange={set("issue")}>{ISSUES.map((x) => <option key={x} value={x}>{tr(x)}</option>)}</select></div>
          <div><label htmlFor="st">{tr("Was the account hacked, deleted, disabled or locked?")}</label><select id="st" value={f.state} onChange={set("state")}>{["Hacked", "Deleted", "Disabled", "Locked", "Not sure"].map((x) => <option key={x} value={x}>{tr(x)}</option>)}</select></div>
        </div>
        <div className="row">
          <div><label htmlFor="d">{tr("Approximate date access was lost")}</label><input id="d" type="date" value={f.date} onChange={set("date")} /></div>
          <div><label htmlFor="em">{tr("Your contact email (optional)")}</label><input id="em" type="email" value={f.email} onChange={set("email")} />{e.email && <div className="err">{e.email}</div>}</div>
        </div>
        <label htmlFor="ds">{tr("Describe the problem")}</label><textarea id="ds" rows={5} value={f.desc} onChange={set("desc")} />{e.desc && <div className="err">{e.desc}</div>}
        <label htmlFor="cm">{tr("Preferred communication method")}</label><select id="cm" value={f.contact} onChange={set("contact")}><option value="Phone call">{tr("Phone call")}</option><option value="WhatsApp">WhatsApp</option><option value="Email">{tr("Email")}</option></select>
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontWeight: 400 }}><input type="checkbox" style={{ width: "auto", marginTop: 4 }} checked={f.fee} onChange={set("fee")} />{tr("I understand that a fixed, non-negotiable consultation fee of")} {CONSULT_FEE} {tr("must be paid before the consultation begins.")}</label>
        {e.fee && <div className="err">{e.fee}</div>}
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontWeight: 400 }}><input type="checkbox" style={{ width: "auto", marginTop: 4 }} checked={f.consent} onChange={set("consent")} />{tr("I agree that EHUDUMA may use these details to handle my request under the Data Protection Act, 2019. I have not shared any password or code.")}</label>
        {e.consent && <div className="err">{e.consent}</div>}
        <ErrorNote error={fail} />
        <div style={{ marginTop: 18 }}><button className="btn" disabled={busy}>{busy ? tr("Sending…") : tr("Send Recovery Request")}</button></div>
      </form>
      <div className="card" style={{ marginTop: 16 }}><h3>{tr("Official recovery links")}</h3>
        {PLATFORMS.filter((p) => p[1]).map(([n, u]) => <p key={n}><a href={u} target="_blank" rel="noopener noreferrer">{n}</a></p>)}</div>
    </div></section>
  );
}

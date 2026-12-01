import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, kes } from "../lib/api";
import { isConfigured } from "../lib/db";
import { useAuth } from "../lib/auth";
import { useCatalogue } from "../lib/useCatalogue";
import { useSeo } from "../lib/useSeo";
import { COUNTIES, PHONE_DISPLAY, buildPhone, isValidIntlPhone } from "../lib/contact";
import type { FormField, SubmitResult } from "../lib/types";
import PhoneField from "../components/PhoneField";
import DynamicFields, { validateFields } from "../components/DynamicFields";
import { ErrorNote, UploadBox } from "../components/ticket/TicketBits";
import { currentLang, tr } from "../lib/i18n";

export default function RequestPage() {
  const { categories, services } = useCatalogue();
  const { access } = useAuth();
  const [params] = useSearchParams();
  useSeo("Submit Your Request", "Send a service request to EHUDUMA without calling. No account needed.");
  const [f, setF] = useState({ name: "", phone: "", email: "", county: "Nairobi", category: params.get("c") || "", service: params.get("s") || "", subject: "", message: params.get("n") || "", contact: "Phone call", consent: false });
  const [code, setCode] = useState("254");
  const [extra, setExtra] = useState<Record<string, unknown>>({});
  const [fields, setFields] = useState<FormField[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<unknown>(null);
  const [done, setDone] = useState<SubmitResult | null>(null);
  const [uploaded, setUploaded] = useState(0);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const cat = categories.find((c) => c.id === f.category);
  const svc = useMemo(() => services.find((s) => s.categoryId === f.category && s.name === f.service), [services, f.category, f.service]);

  useEffect(() => { if (access?.full_name && !f.name) setF((x) => ({ ...x, name: access.full_name ?? "" })); }, [access]);
  useEffect(() => {
    let on = true;
    api.formFields(svc?.id, cat?.id).then((x) => on && setFields(x)).catch(() => on && setFields([]));
    return () => { on = false; };
  }, [svc?.id, cat?.id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = { ...validateFields(fields, extra) };
    if (f.name.trim().length < 2) er.name = tr("Enter your full name.");
    if (!isValidIntlPhone(code, f.phone)) er.phone = tr("Enter a valid phone number. Kenya: 0712 345 678. Abroad: choose your country code.");
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) er.email = tr("Enter a valid email address.");
    if (f.message.trim().length < 10) er.message = tr("Describe your issue in at least 10 characters.");
    if (/password|\bpin\b|\botp\b/i.test(f.message) && /\d{3,}/.test(f.message)) er.message = tr("For your safety, never share passwords, PINs or OTPs here.");
    if (!f.consent) er.consent = tr("Please accept the data-handling notice.");
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true); setFail(null);
    try {
      setDone(await api.submitRequest({
        name: f.name.trim(), phone: buildPhone(code, f.phone), email: f.email.trim() || undefined, county: f.county,
        category_id: cat?.id, service_id: svc?.id, service_name: svc ? undefined : f.service || undefined,
        subject: f.subject.trim() || undefined, description: f.message.trim(), preferred_contact: f.contact,
        consent: true, form_data: extra, referral_code: params.get("ref") || undefined, source: "web", language: currentLang(),
      }));
      window.scrollTo(0, 0);
    } catch (x) { setFail(x); }
    setBusy(false);
  }

  if (done) return (
    <section className="block"><div className="wrap narrow"><div className="ok">
      <h2>{tr("Request received")}</h2>
      <p>{tr("Thank you for contacting EHUDUMA. Your ticket number is")} <b style={{ fontSize: 20 }}>{done.ref}</b>. {tr(f.email ? "We have sent a confirmation by SMS and email." : "We have sent a confirmation by SMS.")}</p>
      <p>{tr("Keep this number and the phone number you used. You need both to track your request.")}</p>
      {done.payment_required && <p className="warn"><b>{tr("Payment needed to start:")}</b> {kes(done.assistance_fee)} {tr("EHUDUMA assistance fee. Open your ticket to pay by M-Pesa. Official government fees, if any, are separate.")}</p>}
      <div className="card" style={{ margin: "14px 0" }}>
        <h3>{tr("Have documents ready? Upload them now (optional)")}</h3>
        <UploadBox onUpload={async (file) => { await api.upload(done.ref, file, { token: done.tracking_token }); setUploaded((n) => n + 1); }}
          note="PDF, JPG or PNG, up to 10 MB. Stored privately. You can also upload later from Track My Request." />
        {uploaded > 0 && <p className="muted">{tr("{n} document(s) attached to {ref}.", { n: uploaded, ref: done.ref })}</p>}
      </div>
      <div className="hero-cta">
        <Link className="btn" to={`/track?ref=${encodeURIComponent(done.ref)}`}>{tr("Track my request")}</Link>
        {!access && <Link className="btn ghost" to="/account">{tr("Create an account to manage requests")}</Link>}
      </div>
    </div></div></section>
  );

  const svcList = services.filter((s) => s.categoryId === f.category && s.availability !== "unavailable");
  return (
    <section className="block"><div className="wrap narrow">
      <h2>{tr("Submit Your Request")}</h2>
      <p style={{ color: "var(--mute)" }}>{tr("No account needed. Not sure which service you need? Leave the service as “Not sure” and describe the problem.")}</p>
      {!isConfigured && <div className="warn">{tr("Online requests are temporarily unavailable. Please call")} {PHONE_DISPLAY} {tr("or message us on WhatsApp.")}</div>}
      <form className="card" onSubmit={submit} noValidate>
        <div className="row">
          <div><label htmlFor="name">{tr("Full name")}</label><input id="name" value={f.name} onChange={set("name")} autoComplete="name" />{errors.name && <div className="err">{errors.name}</div>}</div>
          <PhoneField code={code} local={f.phone} onCode={setCode} onLocal={(v) => setF({ ...f, phone: v })} error={errors.phone} />
        </div>
        <div className="row">
          <div><label htmlFor="email">{tr("Email (optional)")}</label><input id="email" type="email" value={f.email} onChange={set("email")} autoComplete="email" />{errors.email && <div className="err">{errors.email}</div>}</div>
          <div><label htmlFor="county">{tr("County")}</label><select id="county" value={f.county} onChange={set("county")}>{COUNTIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        </div>
        <div className="row">
          <div><label htmlFor="cat">{tr("Service category")}</label><select id="cat" value={f.category} onChange={(e) => { setF({ ...f, category: e.target.value, service: "" }); setExtra({}); }}><option value="">{tr("Not sure")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{tr(c.name)}</option>)}</select></div>
          <div><label htmlFor="svc">{tr("Specific service")}</label><select id="svc" value={f.service} onChange={(e) => { setF({ ...f, service: e.target.value }); }}><option value="">{tr("Not sure")}</option>{svcList.map((s) => <option key={s.slug}>{s.name}</option>)}</select></div>
        </div>
        {svc && (svc.ehudumaFee != null || svc.handlingTime) && (
          <p className="fee-note">
            {svc.ehudumaFee != null && <><b>{tr("EHUDUMA fee:")} {kes(svc.ehudumaFee)}</b>{svc.paymentUpfront ? tr(", payable before work starts") : ""}. </>}
            {svc.handlingTime && <>{tr("EHUDUMA handling time:")} {svc.handlingTime}. </>}{tr("Official fees are separate.")}
          </p>
        )}
        <DynamicFields fields={fields} values={extra} onChange={(k, v) => setExtra({ ...extra, [k]: v })} errors={errors} />
        <label htmlFor="subject">{tr("Subject")}</label><input id="subject" value={f.subject} onChange={set("subject")} maxLength={200} />
        <label htmlFor="msg">{tr("What do you need help with?")}</label><textarea id="msg" rows={5} value={f.message} onChange={set("message")} maxLength={6000} />{errors.message && <div className="err">{errors.message}</div>}
        <label htmlFor="contact">{tr("Preferred contact method")}</label><select id="contact" value={f.contact} onChange={set("contact")}><option value="Phone call">{tr("Phone call")}</option><option value="WhatsApp">WhatsApp</option><option value="SMS">{tr("SMS")}</option><option value="Email">{tr("Email")}</option></select>
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontWeight: 400 }}>
          <input type="checkbox" style={{ width: "auto", marginTop: 4 }} checked={f.consent} onChange={set("consent")} />
          {tr("I agree that EHUDUMA may use my details to handle this request under the Data Protection Act, 2019. I will never share passwords, PINs or OTPs.")}
        </label>
        {errors.consent && <div className="err">{errors.consent}</div>}
        <ErrorNote error={fail} />
        <div style={{ marginTop: 18 }}><button className="btn" disabled={busy || !isConfigured}>{busy ? tr("Sending…") : tr("Send My Request")}</button></div>
      </form>
    </div></section>
  );
}

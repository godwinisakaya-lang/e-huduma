import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { isConfigured, supabase } from "../../lib/db";
import { PHONE_DISPLAY } from "../../lib/contact";
import { tr } from "../../lib/i18n";

function SignInForm({ title, staff, onSwitch }: { title: string; staff?: boolean; onSwitch?: (m: "register" | "reset") => void }) {
  const { signIn } = useAuth();
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function go(e: FormEvent) { e.preventDefault(); setBusy(true); setErr((await signIn(email, pw)) || ""); setBusy(false); }
  return (
    <form className="card" onSubmit={go}>
      <h2>{title}</h2>
      {staff && <p className="muted">{tr("Staff accounts are created by an administrator. Multi-factor authentication is required.")}</p>}
      <label htmlFor="em">{tr("Email")}</label><input id="em" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="pw">{tr("Password")}</label><input id="pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      {err && <div className="err" role="alert">{err}</div>}
      <div className="hero-cta" style={{ marginTop: 16 }}>
        <button className="btn" disabled={busy || !email || !pw}>{busy ? tr("Signing in…") : tr("Sign in")}</button>
        {onSwitch && <button type="button" className="btn ghost" onClick={() => onSwitch("register")}>{tr("Create an account")}</button>}
      </div>
      {onSwitch && <p className="mt"><button type="button" className="chip" onClick={() => onSwitch("reset")}>{tr("Forgot your password?")}</button></p>}
    </form>
  );
}

function Register({ onSwitch }: { onSwitch: (m: "login") => void }) {
  const { signUp } = useAuth();
  const [f, setF] = useState({ name: "", email: "", pw: "", pw2: "", consent: false });
  const [err, setErr] = useState(""); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  async function go(e: FormEvent) {
    e.preventDefault();
    if (f.name.trim().length < 2) return setErr(tr("Enter your full name."));
    if (f.pw !== f.pw2) return setErr(tr("The passwords do not match."));
    if (!f.consent) return setErr(tr("Please accept the data-handling notice."));
    setBusy(true); const r = await signUp(f.email, f.pw, f.name); setBusy(false);
    if (r) setErr(r); else setDone(true);
  }
  if (done) return <div className="ok"><h2>{tr("Check your email")}</h2><p>{tr("We sent a confirmation link to")} {f.email}{tr(". Open it to activate your account, then sign in.")}</p></div>;
  return (
    <form className="card" onSubmit={go}>
      <h2>{tr("Create your EHUDUMA account")}</h2>
      <p className="muted">{tr("Track all your requests in one place, upload documents, pay and download completed work. You can still make requests without an account.")}</p>
      <label htmlFor="rn">{tr("Full name")}</label><input id="rn" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <label htmlFor="re">{tr("Email")}</label><input id="re" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <div className="row">
        <div><label htmlFor="rp">{tr("Password (10+ characters)")}</label><input id="rp" type="password" autoComplete="new-password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} /></div>
        <div><label htmlFor="rp2">{tr("Repeat password")}</label><input id="rp2" type="password" autoComplete="new-password" value={f.pw2} onChange={(e) => setF({ ...f, pw2: e.target.value })} /></div>
      </div>
      <label style={{ display: "flex", gap: 8, fontWeight: 400 }}><input type="checkbox" style={{ width: "auto" }} checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />{tr("I agree that EHUDUMA may process my details to provide its services under the Data Protection Act, 2019.")}</label>
      {err && <div className="err" role="alert">{err}</div>}
      <div className="hero-cta" style={{ marginTop: 16 }}><button className="btn" disabled={busy}>{tr("Create account")}</button><button type="button" className="btn ghost" onClick={() => onSwitch("login")}>{tr("I already have an account")}</button></div>
    </form>
  );
}

function Reset({ onSwitch }: { onSwitch: (m: "login") => void }) {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState(""); const [msg, setMsg] = useState("");
  return (
    <form className="card" onSubmit={async (e) => { e.preventDefault(); const r = await resetPassword(email); setMsg(r ?? "If an account exists for that email, a reset link is on its way."); }}>
      <h2>{tr("Reset your password")}</h2>
      <label htmlFor="rs">{tr("Email")}</label><input id="rs" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      {msg && <p>{msg}</p>}
      <div className="hero-cta" style={{ marginTop: 16 }}><button className="btn" disabled={!email}>{tr("Send reset link")}</button><button type="button" className="btn ghost" onClick={() => onSwitch("login")}>{tr("Back to sign in")}</button></div>
    </form>
  );
}

export function CustomerGate({ children }: { children: ReactNode }) {
  const { ready, session } = useAuth();
  const [mode, setMode] = useState<"login" | "register" | "reset">("login");
  if (!isConfigured) return <section className="block"><div className="wrap narrow"><div className="warn">{tr("Customer accounts are not available right now. Call")} {PHONE_DISPLAY}.</div></div></section>;
  if (!ready) return <section className="block wrap">{tr("Loading…")}</section>;
  if (session) return <>{children}</>;
  return (
    <section className="block"><div className="wrap narrow">
      {mode === "login" && <SignInForm title={tr("Sign in to your account")} onSwitch={setMode} />}
      {mode === "register" && <Register onSwitch={setMode} />}
      {mode === "reset" && <Reset onSwitch={setMode} />}
      <p className="mt">{tr("Just want to check a request?")} <Link to="/track">{tr("Track without an account")}</Link>.</p>
    </div></section>
  );
}

/** TOTP multi-factor enrolment / verification for staff. */
function MfaStep() {
  const { refresh, signOut } = useAuth();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null); const [secret, setSecret] = useState("");
  const [code, setCode] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.mfa.listFactors();
      const verified = data?.totp?.find((f) => f.status === "verified");
      if (verified) { setFactorId(verified.id); return; }
      const { data: en, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `EHUDUMA ${new Date().toISOString().slice(0, 10)}` });
      if (error || !en) { setErr(tr("Could not start MFA enrolment. Contact an administrator.")); return; }
      setFactorId(en.id); setQr(en.totp.qr_code); setSecret(en.totp.secret);
    })();
  }, []);
  async function verify(e: FormEvent) {
    e.preventDefault(); if (!factorId) return;
    setBusy(true); setErr("");
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    setBusy(false);
    if (error) setErr(tr("That code is not correct. Check your authenticator app and try again."));
    else await refresh();
  }
  return (
    <form className="card" onSubmit={verify}>
      <h2>{tr("Multi-factor authentication")}</h2>
      {qr ? <>
        <p>{tr("Staff accounts must use an authenticator app (Google Authenticator, Microsoft Authenticator, Authy). Scan this code, then enter the 6-digit number it shows.")}</p>
        <img src={qr} alt={tr("Authenticator QR code")} width={180} height={180} />
        <p className="muted">{tr("Can't scan? Enter this key:")} <code>{secret}</code></p>
      </> : <p>{tr("Enter the 6-digit code from your authenticator app.")}</p>}
      <label htmlFor="mfa">{tr("Code")}</label><input id="mfa" inputMode="numeric" autoComplete="one-time-code" maxLength={6} style={{ maxWidth: 200 }} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
      {err && <div className="err" role="alert">{err}</div>}
      <div className="hero-cta" style={{ marginTop: 16 }}><button className="btn" disabled={busy || code.length !== 6}>{tr("Verify")}</button><button type="button" className="btn ghost" onClick={signOut}>{tr("Sign out")}</button></div>
    </form>
  );
}

export function StaffGate({ children, title }: { children: ReactNode; title: string }) {
  const { ready, session, isStaff, needsMfa, signOut } = useAuth();
  if (!isConfigured) return <section className="block"><div className="wrap narrow"><div className="warn">{tr("The staff portal needs the Supabase backend to be configured (see README).")}</div></div></section>;
  if (!ready) return <section className="block wrap">{tr("Loading…")}</section>;
  if (!session) return <section className="block"><div className="wrap narrow"><SignInForm title={title} staff /></div></section>;
  if (!isStaff) return <section className="block"><div className="wrap narrow"><div className="card"><h2>{tr("Staff only")}</h2><p>{tr("This account does not have staff access.")}</p><div className="hero-cta"><Link className="btn" to="/account">{tr("Go to my account")}</Link><button className="btn ghost" onClick={signOut}>{tr("Sign out")}</button></div></div></div></section>;
  if (needsMfa) return <section className="block"><div className="wrap narrow"><MfaStep /></div></section>;
  return <>{children}</>;
}

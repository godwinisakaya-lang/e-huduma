import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import Logo from "./Logo";
import SupportWidget from "./SupportWidget";
import InstallButton from "./InstallButton";
import BackgroundArt from "./BackgroundArt";
import Headset from "./Headset";
import { CATEGORIES } from "../data/catalogue";
import { LANDINGS } from "../data/landing";
import { EMAIL, PHONE_DISPLAY, TEL, whatsapp } from "../lib/contact";
import { useAuth } from "../lib/auth";
import { api } from "../lib/api";
import { isConfigured } from "../lib/db";

const NAV: [string, string][] = [["/", "Home"], ["/track", "Track Application"], ["/about", "About & Contact"]];

function ServicesMenu() {
  const [o, setO] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setO(false), [pathname]);
  return (
    <div className={"dd" + (o ? " open" : "")}>
      <button className="dd-btn" aria-expanded={o} onClick={() => setO(!o)}>Services ▾</button>
      <div className="dd-panel">
        <Link to="/services"><b>All services</b></Link>
        {CATEGORIES.map((c) => <Link key={c.id} to={`/category/${c.id}`}>{c.name}</Link>)}
      </div>
    </div>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { isStaff, session } = useAuth();
  // Contact details are admin-editable (system settings); the bundled values are the fallback.
  const [contact, setContact] = useState({ email: EMAIL, phone: PHONE_DISPLAY, tel: TEL });
  useEffect(() => {
    if (!isConfigured) return;
    api.publicSettings().then((x) => setContact({
      email: typeof x["contact.email"] === "string" ? x["contact.email"] : EMAIL,
      phone: typeof x["contact.phone_display"] === "string" ? x["contact.phone_display"] : PHONE_DISPLAY,
      tel: typeof x["contact.phone_e164"] === "string" ? `tel:${x["contact.phone_e164"]}` : TEL,
    })).catch(() => {});
  }, []);
  const link = ([to, label]: [string, string]) => <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => (isActive ? "active" : "")}>{label}</NavLink>;
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  // Touch devices have no hover: a tap runs the same colour change for a moment.
  useEffect(() => {
    const SEL = "h1,h2,h3,p,li,label,summary,small,td,th,.pill,.hl,.stat";
    const tap = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      const t = (e.target as HTMLElement).closest(SEL);
      if (!t || t.closest(".btn")) return;
      t.classList.add("hv-on"); setTimeout(() => t.classList.remove("hv-on"), 1500);
    };
    document.addEventListener("pointerdown", tap);
    return () => document.removeEventListener("pointerdown", tap);
  }, []);
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <BackgroundArt />
      <div className="notice">EHUDUMA is a privately operated assistance service, not an official Government of Kenya, Huduma Kenya or eCitizen website.</div>
      <header>
        <div className="wrap nav">
          <Link to="/" className="logo" aria-label="EHUDUMA home"><Logo />EHUDUMA</Link>
          <button className="burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>☰</button>
          <nav className={"links" + (open ? " open" : "")}>
            {NAV.filter((n) => n[0] === "/").map(link)}<ServicesMenu />{NAV.filter((n) => n[0] !== "/").map(link)}
            <a href={whatsapp()} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp support">WhatsApp</a>
            <Link className="btn sm" to="/request">Get Assistance</Link>
            <a className="btn sm agent" href={TEL} aria-label={`Talk to an Agent: ${PHONE_DISPLAY}`}><Headset size={16} /><span>Talk to an Agent</span></a>
            {/* One account link keeps the original navigation width. Staff reach Admin from their workspace. */}
            <NavLink to={isStaff ? "/agent" : "/account"}>{session ? (isStaff ? "Workspace" : "My Account") : "Sign in"}</NavLink>
          </nav>
        </div>
      </header>
      <div className="flag-bar" aria-hidden="true" />
      <main id="main">{children}</main>
      <div className="flag-bar" aria-hidden="true" />
      <footer>
        <div className="wrap">
          <b style={{ fontFamily: "Sora", fontSize: 18, color: "#fff" }}>EHUDUMA</b> · Ni Huduma Place Uko.<br />
          Government and digital services, wherever you are in Kenya.
          <p><a href={contact.tel}>{contact.phone}</a> · <a href={whatsapp()} target="_blank" rel="noopener noreferrer">WhatsApp</a> · <a href={`mailto:${contact.email}`}>{contact.email}</a></p>
          <p>Privately operated. Not an official Government of Kenya, Huduma Kenya or eCitizen website. Never share passwords, PINs or OTPs with anyone. <Link to="/about">Privacy and data handling</Link> · <Link to="/account">My account</Link> · <Link to="/agent">Staff</Link></p>
          <p className="guides">Guides: {LANDINGS.map((l, i) => <span key={l.slug}>{i > 0 && " · "}<Link to={`/guides/${l.slug}`}>{l.title}</Link></span>)}</p>
          <InstallButton />
        </div>
      </footer>
      <SupportWidget />
    </>
  );
}

import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useCatalogue } from "../lib/useCatalogue";
import { useSeo } from "../lib/useSeo";
import { PHONE_DISPLAY, TEL, requestPath, whatsapp } from "../lib/contact";
import { suggest } from "../lib/search";
import NeedCards from "../components/NeedCards";
import AgencyLogos from "../components/AgencyLogos";
import Showcase from "../components/Showcase";
import Headset from "../components/Headset";
import { HowItWorks, PopularServices, Testimonials, TrackShortcut, TrustSection } from "../components/HomeSections";
import { useT } from "../lib/i18n";

export default function Home() {
  const { categories, services } = useCatalogue();
  const { t, lang } = useT();
  const [q, setQ] = useState("");
  const nav = useNavigate();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useSeo("Ni Huduma Place Uko", "KRA services online, eCitizen assistance, NTSA, HELB, passport and business registration help anywhere in Kenya.", {
    jsonLd: { "@context": "https://schema.org", "@type": "ProfessionalService", name: "EHUDUMA", slogan: "Ni Huduma Place Uko.", telephone: "+254748495299",
      areaServed: "KE", url: typeof window !== "undefined" ? window.location.origin : undefined,
      description: "Privately operated digital assistance for government and online services in Kenya." } });
  const sugg = useMemo(() => (q.trim().length > 2 ? suggest(q, services, categories) : []), [q, services, categories]);
  const go = () => (sugg[0] ? nav(requestPath(sugg[0].s.categoryId, sugg[0].s.name)) : nav(`/services${q ? `?q=${encodeURIComponent(q)}` : ""}`));
  return (
    <>
      <div className="hero"><div className="wrap hero-cols">
        <div>
          <div className="tagline">Ni Huduma Place Uko.</div>
          <h1>{lang === "sw" ? <>Tunakuletea huduma za Huduma <span className="hl">popote ulipo.</span></> : <>We bring Huduma services to <span className="hl">wherever you are.</span></>}</h1>
          <p className="lead">{t("Busy? Sick? Unable to move? Engaged? Services are just one click away, and you get sorted first and promptly. We keep our services affordable too.")}</p>
          <div className="search-wrap">
            <div className="search">
              <input aria-label={t("Search services")} placeholder={t("What service are you looking for today?")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} />
              <button className="btn" onClick={go}>{t("Search")}</button>
            </div>
            {sugg.length > 0 && (
              <ul className="suggest" aria-label="Suggested services">
                {sugg.map((x) => <li key={x.s.slug}><Link to={requestPath(x.s.categoryId, x.s.name)}>{x.s.name}<small>{t(x.cat?.name ?? "")}</small></Link></li>)}
              </ul>
            )}
          </div>
          <div className="hero-cta">
            <Link className="btn" to="/services">{t("Explore Our Services")}</Link>
            <Link className="btn" to="/request">{t("Get Assistance")}</Link>
            <a className="btn agent" href={TEL}><Headset size={16} />{t("Talk to an Agent")}</a>
          </div>
        </div>
        <div className="video-frame">
          <video className="hero-video" src="/media/hero.mp4" poster="/media/hero-poster.jpg" autoPlay={!reduce} muted loop playsInline preload="auto" controls={reduce} aria-label="EHUDUMA introduction video" />
        </div>
      </div></div>

      <TrackShortcut />
      <NeedCards />
      <PopularServices categories={categories} services={services} />
      <Showcase categories={categories} />
      <HowItWorks />
      <AgencyLogos />
      <TrustSection />
      <Testimonials />

      <section className="block" style={{ paddingTop: 0 }}><div className="wrap">
        <div className="busy">
          <h2>{lang === "sw"
            ? <>UNA SHUGHULI NYINGI, <span className="hr">HUJISIKII VIZURI</span> AU UMEBANWA NA <span className="hg">MAJUKUMU MENGINE?</span> TUACHIE <span className="hr">USUMBUFU HUO</span>.</>
            : <>BUSY, <span className="hr">UNWELL</span> OR CAUGHT UP WITH <span className="hg">OTHER COMMITMENTS?</span> LET US <span className="hr">HANDLE THE HASSLE</span> FOR YOU.</>}</h2>
          <p>{t("Life gets busy. Whether you’re working, travelling, unwell or simply unable to navigate online applications, EHUDUMA makes accessing essential services effortless. Request assistance from wherever you are, and let our dedicated team guide you through the process promptly, conveniently and at affordable rates.")}</p>
          <div className="busy-cta">
            <a className="btn agent" href={TEL}><Headset size={18} />{t("Talk to an Agent")}</a>
            <Link className="btn" to="/request">{t("Get Assistance Online")}</Link>
            <a className="btn" href={whatsapp()} target="_blank" rel="noopener noreferrer">{t("Chat on WhatsApp")}</a>
          </div>
          <p className="busy-num">{t("Agent line")}: <a href={TEL}>{PHONE_DISPLAY}</a></p>
        </div>
      </div></section>
    </>
  );
}

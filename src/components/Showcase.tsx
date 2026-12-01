import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import CategoryLogo from "./CategoryLogo";
import { DETAILS, DOCS_NOTE } from "../data/details";
import { requestPath, whatsapp } from "../lib/contact";
import type { Category } from "../lib/types";
import { useT } from "../lib/i18n";

function Card({ c, open, toggle }: { c: Category; open: boolean; toggle: () => void }) {
  const d = DETAILS[c.id];
  const { t } = useT();
  return (
    <div className={"scard" + (open ? " open" : "")}>
      <button className="scard-head" aria-expanded={open} onClick={toggle}>
        <span className="scard-top"><CategoryLogo categoryId={c.id} height={56} /><span className="ic" aria-hidden="true">{c.icon}</span></span>
        <h3>{t(c.name)}</h3>
        <p className="blurb">{t(c.blurb)}</p>
      </button>
      {d && (
        <div className="details">
          <p><b>{t("What it is:")}</b> {t(d.about)}</p>
          <p><b>{t("Who it’s for:")}</b> {t(d.who)}</p>
          <p><b>{t("Documents:")}</b> {t(DOCS_NOTE)}</p>
          <p className="covers">{d.covers.map((x) => <span className="pill" key={x}>{t(x)}</span>)}</p>
          <p><b>{t("Fee:")}</b> {t(c.id === "recovery" ? "KSh 500 fixed consultation fee, payable before the consultation. Further fees quoted after." : "Request a quote. Official government fees are separate.")}</p>
          <div className="scard-actions">
            <Link className="btn sm" to={requestPath(c.id)}>{t("Get Assistance")}</Link>
            <a className="btn sm" href={whatsapp(`Hello EHUDUMA, I need help with ${c.name}.`)} target="_blank" rel="noopener noreferrer">{t("Ask on WhatsApp")}</a>
            <Link className="btn sm ghost" to={`/category/${c.id}`}>{t("Open page")}</Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Showcase({ categories }: { categories: Category[] }) {
  const root = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { t } = useT();

  useEffect(() => {
    const el = root.current, L = left.current, R = right.current;
    if (!el || !L || !R) return;
    const wide = window.matchMedia("(min-width: 861px)");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0, io: IntersectionObserver | undefined;

    // Left column drifts down and right column drifts up as the section scrolls through the viewport.
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect(), vh = window.innerHeight;
      const p = Math.max(-1, Math.min(1, (vh / 2 - (r.top + r.height / 2)) / vh));
      L.style.transform = `translate3d(0, ${p * 90}px, 0)`;
      R.style.transform = `translate3d(0, ${-p * 90}px, 0)`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };

    const setup = () => {
      window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll);
      io?.disconnect(); el.classList.remove("reveal-on");
      L.style.transform = ""; R.style.transform = "";
      if (still.matches) return;
      if (wide.matches) {
        window.addEventListener("scroll", onScroll, { passive: true }); window.addEventListener("resize", onScroll); update();
      } else if ("IntersectionObserver" in window) {
        el.classList.add("reveal-on");
        io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io?.unobserve(e.target); } }), { threshold: 0.15 });
        el.querySelectorAll(".scard").forEach((c) => io!.observe(c));
      }
    };
    setup();
    wide.addEventListener("change", setup); still.addEventListener("change", setup);
    return () => {
      window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll);
      wide.removeEventListener("change", setup); still.removeEventListener("change", setup);
      io?.disconnect(); if (raf) cancelAnimationFrame(raf);
    };
  }, [categories.length]);

  const col = (parity: number) => categories.filter((_, i) => i % 2 === parity).map((c) => (
    <Card key={c.id} c={c} open={open === c.id} toggle={() => setOpen(open === c.id ? null : c.id)} />
  ));
  return (
    <section className="block"><div className="wrap">
      <h2>{t("Services")}</h2>
      <p className="sub">{t("Point at a service to see what we help with. On a phone, tap it.")}</p>
      <div className="showcase" ref={root}>
        <div className="scol" ref={left}>{col(0)}</div>
        <div className="scol scol-r" ref={right}>{col(1)}</div>
      </div>
    </div></section>
  );
}

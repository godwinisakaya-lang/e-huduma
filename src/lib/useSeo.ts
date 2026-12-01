import { useEffect } from "react";

const SITE = ((import.meta.env.VITE_SITE_URL as string | undefined) || "").replace(/\/$/, "");

function meta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute("content", content);
}

/** Unique title, description, canonical URL, Open Graph tags and optional JSON-LD per page. */
export function useSeo(title: string, description?: string, opts?: { noindex?: boolean; jsonLd?: object | null }) {
  const ld = opts?.jsonLd ? JSON.stringify(opts.jsonLd) : "";
  useEffect(() => {
    const full = `${title} | EHUDUMA`;
    document.title = full;
    meta("property", "og:title", full);
    if (description) { meta("name", "description", description); meta("property", "og:description", description); }
    const href = (SITE || window.location.origin) + window.location.pathname;
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) { link = document.createElement("link"); link.rel = "canonical"; document.head.appendChild(link); }
    link.href = href;
    meta("property", "og:url", href);
    meta("name", "robots", opts?.noindex ? "noindex, nofollow" : "index, follow");
    document.getElementById("page-jsonld")?.remove();
    if (ld) {
      const s = document.createElement("script");
      s.type = "application/ld+json"; s.id = "page-jsonld"; s.textContent = ld;
      document.head.appendChild(s);
    }
  }, [title, description, opts?.noindex, ld]);
}

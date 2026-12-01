import { Fragment, createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { SW } from "../i18n/sw";

export type Lang = "en" | "sw";
interface I18n { lang: Lang; setLang(l: Lang): void; t(en: string, vars?: Record<string, string | number>): string }

const KEY = "ehd-lang";
const initial = (): Lang => {
  try {
    const q = new URLSearchParams(window.location.search).get("lang");
    if (q === "sw" || q === "en") return q;
    const saved = localStorage.getItem(KEY);
    if (saved === "sw" || saved === "en") return saved;
  } catch { /* storage unavailable */ }
  return typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("sw") ? "sw" : "en";
};

/** English text is the key; Kiswahili comes from src/i18n/sw.ts, falling back to English if missing. */
export function translate(lang: Lang, en: string, vars?: Record<string, string | number>): string {
  let out = lang === "sw" ? SW[en] ?? en : en;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

let current: Lang = typeof window === "undefined" ? "en" : initial();
/** Translate with the active language. Usable anywhere (components re-mount when the language changes). */
export const tr = (en: string, vars?: Record<string, string | number>) => translate(current, en, vars);
export const currentLang = () => current;

const Ctx = createContext<I18n>({ lang: "en", setLang: () => {}, t: tr });
export const useT = () => useContext(Ctx);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(current);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (l: Lang) => { current = l; try { localStorage.setItem(KEY, l); } catch { /* ignore */ } setLangState(l); };
  // Keying on the language re-mounts the page so every tr() call picks up the new language.
  return <Ctx.Provider value={{ lang, setLang, t: (en, v) => translate(lang, en, v) }}><Fragment key={lang}>{children}</Fragment></Ctx.Provider>;
}

export function LanguageSwitch() {
  const { lang, setLang } = useT();
  return (
    <button type="button" className="lang-switch" onClick={() => setLang(lang === "en" ? "sw" : "en")}
      aria-label={lang === "en" ? "Badilisha lugha kuwa Kiswahili" : "Switch language to English"}>
      {lang === "en" ? "Kiswahili" : "English"}
    </button>
  );
}

import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { useT } from "../lib/i18n";

const S = { fill: "none", strokeWidth: 2.4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const icons: Record<string, (c: string) => ReactNode> = {
  agpo: (c) => <svg viewBox="0 0 48 48" width="46" height="46" {...S} stroke={c}><rect x="8" y="14" width="32" height="24" rx="4" /><path d="M18 14v-3a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v3M17 27l5 5 9-10" /></svg>,
  visa: (c) => <svg viewBox="0 0 48 48" width="46" height="46" {...S} stroke={c}><path d="M42 8L6 22l12 5 5 13 19-32z" /><path d="M18 27l24-19" /></svg>,
  diaspora: (c) => <svg viewBox="0 0 48 48" width="46" height="46" {...S} stroke={c}><circle cx="24" cy="24" r="16" /><path d="M8 24h32M24 8c-8 9-8 23 0 32M24 8c8 9 8 23 0 32" /></svg>,
  email: (c) => <svg viewBox="0 0 48 48" width="46" height="46" {...S} stroke={c}><rect x="6" y="11" width="36" height="26" rx="4" /><path d="M7 14l17 12L41 14" /></svg>,
  hacked: (c) => <svg viewBox="0 0 48 48" width="46" height="46" {...S} stroke={c}><path d="M24 6l15 6v11c0 9-6 16-15 19-9-3-15-10-15-19V12z" /><path d="M24 17v10M24 32v.5" /></svg>,
  deleted: (c) => <svg viewBox="0 0 48 48" width="46" height="46" {...S} stroke={c}><path d="M9 13h30M19 13V9h10v4M13 13l2 27h18l2-27M20 20v14M28 20v14" /></svg>,
};
const NEEDS = [
  { k: "agpo", t: "AGPO Registration", d: "Register for government tenders reserved for youth, women and persons with disabilities.", to: "/category/agpo", c: "#BB0000" },
  { k: "visa", t: "Visa Application Assistance", d: "Forms, documents and appointments for visas and travel permits.", to: "/category/visa", c: "#006600" },
  { k: "diaspora", t: "Diaspora Services", d: "Kenyan passports, citizenship and documents, handled from anywhere.", to: "/category/diaspora", c: "#0A0A0A" },
  { k: "email", t: "Email Account Recovery", d: "Locked out of Gmail, Outlook or Yahoo? Get guided recovery.", to: "/account-recovery?issue=locked", c: "#BB0000" },
  { k: "hacked", t: "Hacked Account Recovery", d: "Email or social account taken over? Act fast with official steps.", to: "/account-recovery?issue=hacked", c: "#006600" },
  { k: "deleted", t: "Deleted Account Recovery", d: "Find out if a deleted account can still be restored.", to: "/account-recovery?issue=deleted", c: "#0A0A0A" },
];

export default function NeedCards() {
  const { t } = useT();
  return (
    <section className="block" style={{ paddingTop: 0 }}><div className="wrap">
      <h2>{t("Popular requests")}</h2>
      <div className="grid">
        {NEEDS.map((n) => (
          <Link key={n.k} to={n.to} className="card need" style={{ borderTopColor: n.c }}>
            <span className="need-ic" style={{ color: n.c }}>{icons[n.k](n.c)}</span>
            <h3>{t(n.t)}</h3><p>{t(n.d)}</p>
            {n.to.startsWith("/account-recovery") && <span className="pill" style={{ marginRight: 8 }}>{t("KSh 500 consultation fee")}</span>}
            <span className="need-go" style={{ color: n.c }}>{t("Get started")} →</span>
          </Link>
        ))}
      </div>
    </div></section>
  );
}

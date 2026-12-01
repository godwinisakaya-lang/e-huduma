import { DIAL } from "../data/countries";
import { tr } from "../lib/i18n";

interface Props { code: string; local: string; onCode: (c: string) => void; onLocal: (v: string) => void; error?: string; }
export default function PhoneField({ code, local, onCode, onLocal, error }: Props) {
  return (
    <div>
      <label htmlFor="pf">{tr("Phone number")}</label>
      <div style={{ display: "flex", gap: 8 }}>
        <select aria-label={tr("Country code")} value={code} onChange={(e) => onCode(e.target.value)} style={{ maxWidth: 150 }}>
          {DIAL.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
        </select>
        <input id="pf" value={local} onChange={(e) => onLocal(e.target.value)} inputMode="tel" autoComplete="tel-national" placeholder={code === "254" ? "0712 345 678" : "Phone number"} />
      </div>
      {error && <div className="err">{error}</div>}
    </div>
  );
}

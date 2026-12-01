import { useEffect, useState } from "react";
import { tr } from "../lib/i18n";

export default function InstallButton() {
  const [evt, setEvt] = useState<any>(null);
  const [help, setHelp] = useState(false);
  const standalone = window.matchMedia("(display-mode: standalone)").matches;
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setEvt(e); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);
  if (standalone) return null;
  return (
    <div>
      <button className="btn sm ghost" onClick={() => (evt ? evt.prompt() : setHelp(!help))}>{tr("Install EHUDUMA")}</button>
      {help && (
        <p style={{ fontSize: 13, marginTop: 8 }}>
          {tr("iPhone or iPad: tap Share, then Add to Home Screen. Android: open the browser menu, then Install app. Desktop Chrome or Edge: use the install icon in the address bar. Your browser asks for permission before adding it.")}
        </p>
      )}
    </div>
  );
}

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { TEL, whatsapp } from "../lib/contact";
import { api } from "../lib/api";
import { isConfigured } from "../lib/db";
import Headset from "./Headset";

type Msg = { role: "user" | "assistant"; content: string };
const GREETING: Msg = { role: "assistant", content: "Habari! I'm the EHUDUMA assistant. Ask me in English or Kiswahili which service you need, what documents to prepare, or how our fees work. I never need your passwords, PINs or codes." };

/** Renders assistant text safely: plain text, with internal /paths turned into links. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\/(?:services|category|request|track|account|guides)(?:\/[a-z0-9-]+)?(?:\?[a-z]=[\w%-]+)?)/g);
  return <>{parts.map((p, i) => (i % 2 ? <Link key={i} to={p}>{p}</Link> : <span key={i}>{p}</span>))}</>;
}

function Assistant({ onClose }: { onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([GREETING]);
  const [q, setQ] = useState(""); const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs]);
  async function send(e: FormEvent) {
    e.preventDefault(); const text = q.trim(); if (!text || busy) return;
    const next = [...msgs, { role: "user" as const, content: text }];
    setMsgs(next); setQ(""); setBusy(true);
    try { const r = await api.assistant(next.filter((m) => m !== GREETING)); setMsgs([...next, { role: "assistant", content: r.reply }]); }
    catch (x) { setMsgs([...next, { role: "assistant", content: (x as Error).message + " You can also call us or use WhatsApp below." }]); }
    setBusy(false);
  }
  return (
    <div className="chat" role="dialog" aria-label="EHUDUMA assistant">
      <div className="chat-head"><b>EHUDUMA assistant</b><button className="chip" onClick={onClose} aria-label="Close assistant">×</button></div>
      <div className="chat-body" aria-live="polite">
        {msgs.map((m, i) => <div key={i} className={"bubble" + (m.role === "user" ? " mine" : "")}><Rich text={m.content} /></div>)}
        {busy && <div className="bubble muted">Typing…</div>}
        <div ref={end} />
      </div>
      <div style={{ padding: "0 12px", display: "flex", gap: 6, flexWrap: "wrap" }}>
        <a className="chip" href={TEL}>Call an agent</a><a className="chip" href={whatsapp()} target="_blank" rel="noopener noreferrer">WhatsApp</a><Link className="chip" to="/request" onClick={onClose}>Request form</Link>
      </div>
      <form onSubmit={send}>
        <label htmlFor="ask" className="sr-only">Your question</label>
        <input id="ask" value={q} onChange={(e) => setQ(e.target.value)} maxLength={1000} placeholder="e.g. Nataka KRA PIN" autoComplete="off" />
        <button className="btn sm" disabled={busy || !q.trim()}>Send</button>
      </form>
      <p className="muted" style={{ padding: "0 12px 10px", margin: 0 }}>AI answers can be wrong. An agent confirms requirements and fees before any work starts.</p>
    </div>
  );
}

export default function SupportWidget() {
  const [open, setOpen] = useState(false);
  const [chat, setChat] = useState(false);
  return (
    <>
      {chat && <Assistant onClose={() => setChat(false)} />}
      <div className="fab">
        {open && !chat && (
          <div className="menu">
            <b>Need help choosing a service?</b>
            {isConfigured && <button className="btn sm" onClick={() => { setChat(true); setOpen(false); }}>Ask the EHUDUMA assistant</button>}
            <a className="btn sm agent" href={TEL}><Headset size={16} />Talk to an Agent</a>
            <a className="btn sm" href={whatsapp()} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>
            <Link className="btn sm ghost" to="/request" onClick={() => setOpen(false)}>Send an enquiry</Link>
          </div>
        )}
        <button className="main" aria-label="Support options: assistant, talk to an agent, WhatsApp or send an enquiry" aria-expanded={open || chat}
          onClick={() => { if (chat) setChat(false); else setOpen(!open); }}>{open || chat ? "×" : <Headset size={26} />}</button>
      </div>
    </>
  );
}

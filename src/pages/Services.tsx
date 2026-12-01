import { Link, useSearchParams } from "react-router-dom";
import { useCatalogue } from "../lib/useCatalogue";
import { useSeo } from "../lib/useSeo";
import { requestPath, whatsapp } from "../lib/contact";
import CategoryLogo from "../components/CategoryLogo";
import { kes } from "../lib/api";

export default function Services() {
  const { categories, services } = useCatalogue();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const c = params.get("c") || "all";
  useSeo("All Services", "Browse KRA, eCitizen, NTSA, HELB, passport, business registration and other online government services in Kenya.");
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); v ? n.set(k, v) : n.delete(k); setParams(n, { replace: true }); };
  const list = services.filter((s) => s.availability !== "unavailable").filter((s) => {
    const cat = categories.find((x) => x.id === s.categoryId);
    return (c === "all" || s.categoryId === c) && `${s.name} ${cat?.name} ${cat?.blurb}`.toLowerCase().includes(q.toLowerCase());
  });
  return (
    <section className="block"><div className="wrap">
      <h2>All Services</h2>
      <input aria-label="Search services" placeholder="Search by name, category or keyword" value={q} onChange={(e) => set("q", e.target.value)} />
      <div className="chips">
        <button className={"chip" + (c === "all" ? " on" : "")} onClick={() => set("c", "")}>All</button>
        {categories.map((k) => <button key={k.id} className={"chip" + (c === k.id ? " on" : "")} onClick={() => set("c", k.id)}>{k.name}</button>)}
      </div>
      {list.length === 0 ? (
        <div className="card"><h3>No matching service</h3><p>Try a different word, or send a general enquiry and we will point you to the right service.</p><Link className="btn" to="/request">Send an enquiry</Link></div>
      ) : (
        <div className="grid">
          {list.map((s) => {
            const cat = categories.find((x) => x.id === s.categoryId);
            if (!cat) return null;
            return (
              <div className="card" key={s.slug}>
                <CategoryLogo categoryId={cat.id} height={48} /><h3>{s.name}</h3>
                <p>{s.description || cat.name}. Assistance fee: {s.ehudumaFee != null ? kes(s.ehudumaFee) : "request a quote"}.</p>
                <Link className="btn sm" to={requestPath(cat.id, s.name)}>Get Assistance</Link>{" "}
                <Link className="btn sm ghost" to={`/services/${s.slug}`}>Details</Link>{" "}
                <a className="btn sm" target="_blank" rel="noopener noreferrer" href={whatsapp(`Hello EHUDUMA, I need help with: ${s.name}`)}>WhatsApp</a>
              </div>
            );
          })}
        </div>
      )}
      <p style={{ color: "var(--mute)", fontSize: 13, marginTop: 24 }}>Government fees and processing times are set by the relevant authority and may change. We confirm requirements and official fees with you before any work starts. Logos identify the institution a service belongs to. EHUDUMA is independent and is not affiliated with or endorsed by these institutions.</p>
    </div></section>
  );
}

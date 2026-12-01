import type { Category, ServiceItem } from "./types";

const STOP = new Set(["need", "want", "the", "and", "was", "for", "with", "have", "has", "had", "how", "can", "please", "help", "get", "you", "are", "this", "that", "from", "into", "not", "but", "its"]);
// Everyday phrases mapped to the words used in the catalogue.
const SYN: Record<string, string[]> = { abroad: ["diaspora"], overseas: ["diaspora"], outside: ["diaspora"], cannot: ["recovery"], cant: ["recovery"], lost: ["recovery"], forgot: ["recovery"], forgotten: ["recovery"], locked: ["recovery"], access: ["recovery"], stolen: ["hacked"], compromised: ["hacked"], travel: ["visa"], embassy: ["visa"], tender: ["agpo"], procurement: ["agpo"] };

export interface Suggestion { s: ServiceItem; cat?: Category; score: number; }

export function suggest(q: string, services: ServiceItem[], categories: Category[], limit = 5): Suggestion[] {
  const toks = q.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((t) => t.length > 2 && !STOP.has(t));
  const stems = new Set<string>();
  toks.forEach((t) => { stems.add(t.slice(0, 4)); (SYN[t] || []).forEach((x) => stems.add(x.slice(0, 4))); });
  if (!stems.size) return [];
  return services
    .map((s) => {
      const cat = categories.find((c) => c.id === s.categoryId);
      const hay = `${s.name} ${cat?.name ?? ""} ${cat?.blurb ?? ""}`.toLowerCase();
      let score = 0; stems.forEach((st) => { if (hay.includes(st)) score++; });
      return { s, cat, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

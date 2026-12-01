import { useEffect, useState } from "react";
import { CATEGORIES, baseServices } from "../data/catalogue";
import { isConfigured, supabase } from "./db";
import type { Category, ServiceItem } from "./types";

/**
 * The catalogue lives in the database (admins manage it from /admin). The bundled copy is only a
 * read-only fallback so public pages still render offline or before the first response arrives.
 */
interface Catalogue { categories: Category[]; services: ServiceItem[]; live: boolean }
let cache: Catalogue | null = null;
let inflight: Promise<Catalogue> | null = null;
const fallback: Catalogue = { categories: CATEGORIES, services: baseServices(), live: false };

const toService = (s: any): ServiceItem => ({
  id: s.id, slug: s.slug, name: s.name, categoryId: s.category_id, description: s.description,
  detailedDescription: s.detailed_description, requirementsSummary: s.requirements_summary,
  ehudumaFee: s.ehuduma_fee == null ? null : Number(s.ehuduma_fee), ehudumaFeeNote: s.ehuduma_fee_note, paymentUpfront: s.payment_upfront,
  officialFee: s.official_fee == null ? null : Number(s.official_fee), officialFeeNote: s.official_fee_note,
  thirdPartyFee: s.third_party_fee == null ? null : Number(s.third_party_fee), thirdPartyFeeNote: s.third_party_fee_note,
  handlingTime: s.handling_time, authorityDisclaimer: s.authority_disclaimer, featured: s.featured, availability: s.availability,
  seoTitle: s.seo_title, seoDescription: s.seo_description, createdAt: s.created_at, isBuiltin: s.is_builtin,
});

export async function loadCatalogue(force = false): Promise<Catalogue> {
  if (!isConfigured) return fallback;
  if (cache && !force) return cache;
  if (inflight && !force) return inflight;
  inflight = (async () => {
    const [c, s] = await Promise.all([
      supabase.from("service_categories").select("id,name,icon,blurb,description,department_id,sort_order").order("sort_order"),
      supabase.from("services").select("*").order("sort_order").order("name"),
    ]);
    if (c.error || s.error || !c.data?.length) throw new Error("catalogue");
    const services = (s.data as any[]).map(toService);
    const categories: Category[] = (c.data as any[]).map((x) => ({
      id: x.id, name: x.name, icon: x.icon ?? "📋", blurb: x.blurb ?? "", description: x.description, departmentId: x.department_id,
      services: services.filter((v) => v.categoryId === x.id).map((v) => v.name),
    }));
    cache = { categories, services, live: true };
    return cache;
  })().catch(() => fallback).finally(() => { inflight = null; });
  return inflight;
}

export function useCatalogue() {
  const [cat, setCat] = useState<Catalogue>(cache ?? fallback);
  useEffect(() => { let on = true; loadCatalogue().then((c) => on && setCat(c)); return () => { on = false; }; }, []);
  return cat;
}

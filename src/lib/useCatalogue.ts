import { useEffect, useMemo, useState } from "react";
import { CATEGORIES, baseServices } from "../data/catalogue";
import { api } from "./db";
import { slugify } from "./contact";
import type { CustomService, ServiceItem } from "./types";

export function useCatalogue() {
  const [custom, setCustom] = useState<CustomService[]>([]);
  useEffect(() => { api.listServices().then(setCustom).catch(() => {}); }, []);
  const services = useMemo<ServiceItem[]>(
    () => [...baseServices(), ...custom.map((c) => ({ slug: slugify(c.name), name: c.name, categoryId: c.categoryId, description: c.description }))],
    [custom]
  );
  return { categories: CATEGORIES, services };
}

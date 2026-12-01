import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CustomService, RequestInput, RequestRecord, Status, TrackResult } from "./types";
import { normalisePhone } from "./contact";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;
export const isDemoMode = !supabase;

export interface Api {
  createRequest(input: RequestInput): Promise<string>;
  track(ref: string, phone: string): Promise<TrackResult | null>;
  listRequests(): Promise<RequestRecord[]>;
  updateRequest(ref: string, patch: { status: Status; comment: string; needs: string }): Promise<void>;
  listServices(): Promise<CustomService[]>;
  addService(s: Omit<CustomService, "id" | "active">): Promise<void>;
}

const newRef = () => `EHD-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`;

/* ---------- Local demo mode: data lives in this browser only ---------- */
const LS = "ehuduma-demo";
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(LS + k) || "") as T; } catch { return d; } };
const write = (k: string, v: unknown) => localStorage.setItem(LS + k, JSON.stringify(v));

const localApi: Api = {
  async createRequest(input) {
    const ref = newRef();
    const rec: RequestRecord = { ...input, phone: normalisePhone(input.phone), ref, status: "Received", created: new Date().toISOString() };
    write("requests", [rec, ...read<RequestRecord[]>("requests", [])]);
    return ref;
  },
  async track(ref, phone) {
    const r = read<RequestRecord[]>("requests", []).find((x) => x.ref === ref.toUpperCase() && x.phone === normalisePhone(phone));
    return r ? { ref: r.ref, service: r.service, status: r.status, comment: r.comment, needs: r.needs, created: r.created, updated: r.updated } : null;
  },
  async listRequests() { return read<RequestRecord[]>("requests", []); },
  async updateRequest(ref, patch) {
    write("requests", read<RequestRecord[]>("requests", []).map((r) => (r.ref === ref ? { ...r, ...patch, updated: new Date().toISOString() } : r)));
  },
  async listServices() { return read<CustomService[]>("services", []).filter((s) => s.active); },
  async addService(s) { write("services", [...read<CustomService[]>("services", []), { ...s, id: crypto.randomUUID(), active: true }]); },
};

/* ---------- Supabase mode ---------- */
const sb = supabase!;
const supaApi: Api = {
  async createRequest(input) {
    const ref = newRef();
    const { error } = await sb.from("requests").insert({ ...input, phone: normalisePhone(input.phone), ref });
    if (error) throw error;
    return ref;
  },
  async track(ref, phone) {
    const { data, error } = await sb.rpc("track_request", { p_ref: ref.toUpperCase(), p_phone: normalisePhone(phone) });
    if (error) throw error;
    const r = (data as any[] | null)?.[0];
    return r ? { ref: r.ref, service: r.service, status: r.status, comment: r.comment ?? undefined, needs: r.needs ?? undefined, created: r.created_at, updated: r.updated_at ?? undefined } : null;
  },
  async listRequests() {
    const { data, error } = await sb.from("requests").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    return (data as any[]).map((r) => ({ ...r, created: r.created_at, updated: r.updated_at }));
  },
  async updateRequest(ref, patch) {
    const { error } = await sb.from("requests").update({ ...patch, updated_at: new Date().toISOString() }).eq("ref", ref);
    if (error) throw error;
  },
  async listServices() {
    const { data, error } = await sb.from("services").select("*").eq("active", true);
    if (error) throw error;
    return (data as any[]).map((s) => ({ id: s.id, categoryId: s.category_id, name: s.name, description: s.description ?? "", active: s.active }));
  },
  async addService(s) {
    const { error } = await sb.from("services").insert({ category_id: s.categoryId, name: s.name, description: s.description });
    if (error) throw error;
  },
};

export const api: Api = supabase ? supaApi : localApi;

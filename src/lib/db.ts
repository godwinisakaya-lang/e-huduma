import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { errorMessage } from "./errors";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * There is no offline/demo fallback: if the backend is not configured the app says so
 * instead of pretending to save customer data in the browser.
 */
export const isConfigured = Boolean(url && key);
export const supabase: SupabaseClient = createClient(url || "https://not-configured.invalid", key || "not-configured", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
export const functionsUrl = (name: string) => `${(url || "").replace(/\/$/, "")}/functions/v1/${name}`;

export class ApiError extends Error {
  code: string;
  constructor(code: string, message?: string) { super(message ?? errorMessage(code)); this.code = code; }
}
const NOT_CONFIGURED = () => new ApiError("NOT_CONFIGURED");

/** Extracts our uppercase error code (e.g. RATE_LIMITED) from a PostgREST error. */
export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const err = e as { message?: string; code?: string; hint?: string } | null;
  const msg = err?.message ?? "";
  if (err?.code === "P0429" || /RATE_LIMITED/.test(msg)) return new ApiError("RATE_LIMITED");
  const known = msg.match(/^[A-Z_]{4,40}(:[a-z_]+)?/)?.[0];
  if (known) return new ApiError(known);
  if (err?.code === "42501" || /permission denied|row-level security/i.test(msg)) return new ApiError("FORBIDDEN");
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return new ApiError("NETWORK");
  return new ApiError("SERVER_ERROR");
}

export async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!isConfigured) throw NOT_CONFIGURED();
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw toApiError(error);
  return data as T;
}

/** Calls an Edge Function as the current user (or anonymously). */
export async function callFunction<T>(name: string, init: { method?: "GET" | "POST"; body?: unknown; form?: FormData; query?: Record<string, string>; trackingToken?: string | null }): Promise<T> {
  if (!isConfigured) throw NOT_CONFIGURED();
  const { data: s } = await supabase.auth.getSession();
  const headers: Record<string, string> = { apikey: key! };
  headers.Authorization = `Bearer ${s.session?.access_token ?? key}`;
  if (init.trackingToken) headers["x-tracking-token"] = init.trackingToken;
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.body !== undefined) { body = JSON.stringify(init.body); headers["Content-Type"] = "application/json"; }
  const q = init.query ? "?" + new URLSearchParams(init.query).toString() : "";
  let r: Response;
  try { r = await fetch(functionsUrl(name) + q, { method: init.method ?? "POST", headers, body }); }
  catch { throw new ApiError("NETWORK"); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(out.error ?? "SERVER_ERROR", out.message);
  return out as T;
}

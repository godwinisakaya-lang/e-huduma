// HTTP helpers shared by all Edge Functions (Deno runtime).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const env = (k: string, required = true): string => {
  const v = Deno.env.get(k);
  if (!v && required) throw new Error(`Missing environment variable ${k}`);
  return v ?? "";
};

/** CORS: only the configured site origins may call the functions from a browser. */
export function cors(req: Request): Record<string, string> {
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.get("origin") ?? "";
  const ok = allowed.length === 0 ? "" : allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": ok,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-tracking-token",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  };
}

export const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });

/** Maps database error codes to safe client messages; never leaks internals. */
export function fail(req: Request, e: unknown) {
  const msg = (e as { message?: string })?.message ?? "";
  const code = (e as { code?: string })?.code ?? "";
  const known = msg.match(/^[A-Z_]{4,40}/)?.[0];
  if (code === "P0429" || known === "RATE_LIMITED") return json(req, { error: "RATE_LIMITED" }, 429);
  if (code === "42501" || known === "FORBIDDEN") return json(req, { error: known ?? "FORBIDDEN" }, 403);
  if (known) return json(req, { error: known }, 400);
  console.error("unhandled", msg);
  return json(req, { error: "SERVER_ERROR" }, 500);
}

/** Service-role client: bypasses RLS. Only used after authorisation was checked with the caller's own client. */
export const adminClient = (): SupabaseClient =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

/** Client acting AS THE CALLER (their JWT, or anonymous), so database permission checks apply to them. */
export function callerClient(req: Request): SupabaseClient {
  const headers: Record<string, string> = {};
  const auth = req.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) headers.Authorization = auth;
  const ip = req.headers.get("x-forwarded-for") ?? req.headers.get("cf-connecting-ip");
  if (ip) headers["x-forwarded-for"] = ip.split(",")[0].trim();
  return createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { auth: { persistSession: false }, global: { headers } });
}

export const preflight = (req: Request) => (req.method === "OPTIONS" ? new Response("ok", { headers: cors(req) }) : null);

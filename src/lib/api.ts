import { callFunction, rpc, supabase, toApiError } from "./db";
import type { CustomerTicket, FormField, Requirement, SubmitResult, TrackSummary } from "./types";

export interface SubmitInput {
  name: string; phone: string; email?: string; county?: string; category_id?: string; service_id?: string; service_name?: string;
  subject?: string; description: string; preferred_contact: string; consent: boolean; form_data?: Record<string, unknown>;
  referral_code?: string; source?: "web" | "account_recovery"; organization_id?: string; language?: "en" | "sw";
}

export const api = {
  submitRequest: (p: SubmitInput) => rpc<SubmitResult>("submit_service_request", { p }),

  track: async (ref: string, phone: string) =>
    (await rpc<TrackSummary[]>("track_request", { p_ref: ref.trim().toUpperCase(), p_phone: phone }))[0] ?? null,
  requestCode: (ref: string, phone: string) => rpc<{ sent: boolean }>("request_tracking_code", { p_ref: ref.trim().toUpperCase(), p_phone: phone }),
  verifyCode: (ref: string, phone: string, code: string) =>
    rpc<{ ok: boolean; token?: string; attempts_left?: number }>("verify_tracking_code", { p_ref: ref.trim().toUpperCase(), p_phone: phone, p_code: code }),
  trackedTicket: (token: string) => rpc<CustomerTicket>("get_tracked_ticket", { p_token: token }),
  trackedMessage: (token: string, body: string) => rpc<number>("tracked_add_message", { p_token: token, p_body: body }),
  trackedReview: (token: string, p: ReviewInput) => rpc<string>("tracked_submit_review", { p_token: token, p }),

  myTicket: (ref: string) => rpc<CustomerTicket | null>("get_my_ticket", { p_ref: ref }),
  myMessage: (ticketId: string, body: string) => rpc<number>("add_ticket_message", { p_ticket: ticketId, p_body: body }),
  myReview: (ticketId: string, p: ReviewInput) => rpc<string>("submit_review", { p_ticket: ticketId, p }),
  cancelMine: (ticketId: string, reason: string) => rpc<void>("cancel_my_ticket", { p_ticket: ticketId, p_reason: reason }),

  upload: (ref: string, file: File, opts: { token?: string | null; deliverable?: boolean; customerVisible?: boolean; saveToVault?: boolean; label?: string } = {}) => {
    const f = new FormData();
    f.set("ref", ref); f.set("file", file);
    if (opts.token) f.set("token", opts.token);
    if (opts.deliverable) f.set("kind", "deliverable");
    if (opts.customerVisible === false) f.set("customer_visible", "false");
    if (opts.saveToVault) f.set("save_to_vault", "true");
    if (opts.label) f.set("label", opts.label);
    return callFunction<{ ok: true; document_id: string }>("ticket-documents", { form: f });
  },
  download: async (documentId: string, token?: string | null) => {
    const r = await callFunction<{ url: string }>("ticket-documents", { method: "GET", query: { document: documentId }, trackingToken: token ?? null });
    window.location.assign(r.url);
  },
  pay: (ref: string, phone: string, token?: string | null) =>
    callFunction<{ ok: true; checkout_request_id: string; amount: number; message: string }>("mpesa-stk-push", { body: { ref, phone, token: token ?? undefined } }),
  assistant: (messages: { role: "user" | "assistant"; content: string }[]) => callFunction<{ reply: string }>("assistant", { body: { messages } }),

  formFields: async (serviceId?: string, categoryId?: string): Promise<FormField[]> => {
    if (!serviceId && !categoryId) return [];
    let q = supabase.from("service_form_fields").select("*").eq("active", true);
    q = serviceId && categoryId ? q.or(`service_id.eq.${serviceId},category_id.eq.${categoryId}`)
      : serviceId ? q.eq("service_id", serviceId) : q.eq("category_id", categoryId!);
    const { data, error } = await q.order("sort_order");
    if (error) throw toApiError(error);
    return (data ?? []) as FormField[];
  },
  requirements: async (serviceId: string): Promise<Requirement[]> => {
    const { data, error } = await supabase.from("service_requirements").select("*").eq("service_id", serviceId).order("sort_order");
    if (error) throw toApiError(error);
    return (data ?? []) as Requirement[];
  },
  testimonials: async () => {
    const { data } = await supabase.from("public_testimonials").select("*").order("created_at", { ascending: false }).limit(6);
    return (data ?? []) as { id: string; overall: number; comment: string; display_name: string; service_name: string | null; created_at: string }[];
  },
  popular: () => rpc<{ id: string; slug: string; name: string; category_id: string; requests: number }[]>("popular_services", { p_limit: 8 }),
  publicSettings: async () => {
    const { data } = await supabase.from("system_settings").select("key,value");
    return Object.fromEntries(((data ?? []) as { key: string; value: unknown }[]).map((x) => [x.key, x.value]));
  },
};

export interface ReviewInput { overall: number; professionalism: number; communication: number; satisfaction: number; comment?: string; allow_public?: boolean }

export const kes = (n: number | null | undefined) => (n == null ? "" : `KSh ${Number(n).toLocaleString("en-KE", { maximumFractionDigits: 2 })}`);
export const when = (s: string | null | undefined, withTime = true) =>
  s ? new Date(s).toLocaleString("en-KE", withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }) : "";

// Notification copy. Every ticket message carries the ticket number. Never includes personal documents.

export interface Rendered { subject: string; text: string; whatsappTemplate: string; whatsappParams: string[] }
type P = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));

export function render(template: string, p: P, siteUrl: string): Rendered {
  const ref = s(p.ref);
  const track = `${siteUrl.replace(/\/$/, "")}/track?ref=${encodeURIComponent(ref)}`;
  const hi = p.name ? `Hello ${s(p.name)}, ` : "Hello, ";
  const done = (subject: string, text: string): Rendered => ({
    subject, text: `${text}\n\nEHUDUMA never asks for passwords, PINs or OTPs.`,
    whatsappTemplate: "ehuduma_ticket_update", whatsappParams: [s(p.name) || "Customer", ref, text.slice(0, 900)],
  });
  switch (template) {
    case "tracking_code":
      return { subject: `EHUDUMA verification code`, text: `Your EHUDUMA code for ${ref} is ${s(p.code)}. It expires in 10 minutes. Do not share it with anyone, including EHUDUMA staff.`,
               whatsappTemplate: "", whatsappParams: [] };
    case "phone_verification":
      return { subject: `EHUDUMA verification code`, text: `Your EHUDUMA phone verification code is ${s(p.code)}. It expires in 10 minutes. Do not share it.`,
               whatsappTemplate: "", whatsappParams: [] };
    case "ticket_created":
      return done(`Request received: ${ref}`, `${hi}we have received your ${s(p.service)} request. Your ticket number is ${ref}. ${p.status === "Awaiting Payment" ? "Pay the assistance fee to start. " : ""}Track it at ${track}`);
    case "payment_requested":
      return done(`Payment requested: ${ref}`, `${hi}your request ${ref} is ready to start once the EHUDUMA assistance fee is paid. Pay securely at ${track}`);
    case "payment_confirmed":
      return done(`Payment confirmed: ${ref}`, `${hi}we have confirmed your payment for ${ref}. Work on your request will now continue. ${track}`);
    case "agent_assigned":
      return done(`Agent assigned: ${ref}`, `${hi}${s(p.comment) || "an agent is now handling your request"} (${ref}). ${track}`);
    case "documents_required":
      return done(`Action needed: ${ref}`, `${hi}we need more information or documents for ${ref}. ${s(p.comment)} Upload them securely at ${track}`);
    case "agent_message":
      return done(`New message on ${ref}`, `${hi}your agent sent you a message about ${ref}. Read and reply at ${track}`);
    case "ticket_completed":
      return done(`Completed: ${ref}`, `${hi}your request ${ref} is complete. ${s(p.comment)} Download any documents and rate our service at ${track}`);
    case "refund_processed":
      return done(`Refund processed: ${ref}`, `${hi}a refund for ${ref} has been processed. ${track}`);
    case "status_changed":
    default:
      return done(`Update on ${ref}`, `${hi}your request ${ref} is now "${s(p.status)}". ${s(p.comment)} ${track}`.replace(/\s+/g, " ").trim());
  }
}

/** SMS: keep within 2-3 segments. */
export const smsText = (r: Rendered) => (r.text.length > 459 ? r.text.slice(0, 456) + "..." : r.text);

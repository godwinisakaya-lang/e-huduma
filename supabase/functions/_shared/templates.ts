// Notification copy in English and Kiswahili (p.lang = "sw"). Every ticket message carries the ticket number.

export interface Rendered { subject: string; text: string; whatsappTemplate: string; whatsappParams: string[] }
type P = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));

// Customer-facing status names in Kiswahili.
export const STATUS_SW: Record<string, string> = {
  "Submitted": "Imepokelewa", "Awaiting Payment": "Inasubiri malipo", "Payment Confirmed": "Malipo yamethibitishwa",
  "Under Review": "Inakaguliwa", "Awaiting Customer Information": "Tunasubiri taarifa zako", "Assigned": "Imekabidhiwa wakala",
  "In Progress": "Inashughulikiwa", "Submitted to Relevant Authority": "Imewasilishwa kwa mamlaka husika",
  "Awaiting External Authority": "Inasubiri mamlaka husika", "Completed": "Imekamilika", "Rejected": "Imekataliwa",
  "Cancelled": "Imeghairiwa", "Refunded": "Pesa imerudishwa", "Escalated": "Imepelekwa kwa msimamizi",
};

export function render(template: string, p: P, siteUrl: string): Rendered {
  const sw = p.lang === "sw";
  const ref = s(p.ref);
  const track = `${siteUrl.replace(/\/$/, "")}/track?ref=${encodeURIComponent(ref)}`;
  const name = s(p.name);
  const hi = sw ? (name ? `Habari ${name}, ` : "Habari, ") : (name ? `Hello ${name}, ` : "Hello, ");
  const comment = s(p.comment);
  const safety = sw ? "EHUDUMA haitawahi kukuuliza nenosiri, PIN au OTP." : "EHUDUMA never asks for passwords, PINs or OTPs.";
  const done = (subject: string, text: string): Rendered => ({
    subject, text: `${text}\n\n${safety}`,
    whatsappTemplate: "ehuduma_ticket_update", whatsappParams: [name || (sw ? "Mteja" : "Customer"), ref, text.slice(0, 900)],
  });
  const st = sw ? (STATUS_SW[s(p.status)] ?? s(p.status)) : s(p.status);
  switch (template) {
    case "tracking_code":
      return { subject: sw ? "Nambari ya uthibitisho ya EHUDUMA" : "EHUDUMA verification code",
        text: sw ? `Nambari yako ya EHUDUMA ya ${ref} ni ${s(p.code)}. Inaisha baada ya dakika 10. Usimpe mtu yeyote, hata wafanyakazi wa EHUDUMA.`
                 : `Your EHUDUMA code for ${ref} is ${s(p.code)}. It expires in 10 minutes. Do not share it with anyone, including EHUDUMA staff.`,
        whatsappTemplate: "", whatsappParams: [] };
    case "phone_verification":
      return { subject: sw ? "Nambari ya uthibitisho ya EHUDUMA" : "EHUDUMA verification code",
        text: sw ? `Nambari yako ya kuthibitisha simu ya EHUDUMA ni ${s(p.code)}. Inaisha baada ya dakika 10. Usimpe mtu.`
                 : `Your EHUDUMA phone verification code is ${s(p.code)}. It expires in 10 minutes. Do not share it.`,
        whatsappTemplate: "", whatsappParams: [] };
    case "ticket_created":
      return sw
        ? done(`Ombi limepokelewa: ${ref}`, `${hi}tumepokea ombi lako la ${s(p.service)}. Nambari ya tiketi yako ni ${ref}. ${p.status === "Awaiting Payment" ? "Lipa ada ya huduma ili tuanze. " : ""}Fuatilia hapa: ${track}`)
        : done(`Request received: ${ref}`, `${hi}we have received your ${s(p.service)} request. Your ticket number is ${ref}. ${p.status === "Awaiting Payment" ? "Pay the assistance fee to start. " : ""}Track it at ${track}`);
    case "payment_requested":
      return sw ? done(`Malipo yanahitajika: ${ref}`, `${hi}ombi lako ${ref} liko tayari kuanza ukishalipa ada ya huduma ya EHUDUMA. Lipa kwa usalama hapa: ${track}`)
                : done(`Payment requested: ${ref}`, `${hi}your request ${ref} is ready to start once the EHUDUMA assistance fee is paid. Pay securely at ${track}`);
    case "payment_confirmed":
      return sw ? done(`Malipo yamethibitishwa: ${ref}`, `${hi}tumethibitisha malipo yako ya ${ref}. Kazi ya ombi lako inaendelea. ${track}`)
                : done(`Payment confirmed: ${ref}`, `${hi}we have confirmed your payment for ${ref}. Work on your request will now continue. ${track}`);
    case "agent_assigned":
      return sw ? done(`Wakala amekabidhiwa: ${ref}`, `${hi}wakala sasa anashughulikia ombi lako (${ref}). ${track}`)
                : done(`Agent assigned: ${ref}`, `${hi}${comment || "an agent is now handling your request"} (${ref}). ${track}`);
    case "documents_required":
      return sw ? done(`Hatua inahitajika: ${ref}`, `${hi}tunahitaji taarifa au nyaraka zaidi kwa ${ref}. ${comment} Pakia kwa usalama hapa: ${track}`)
                : done(`Action needed: ${ref}`, `${hi}we need more information or documents for ${ref}. ${comment} Upload them securely at ${track}`);
    case "agent_message":
      return sw ? done(`Ujumbe mpya kuhusu ${ref}`, `${hi}wakala wako amekutumia ujumbe kuhusu ${ref}. Soma na ujibu hapa: ${track}`)
                : done(`New message on ${ref}`, `${hi}your agent sent you a message about ${ref}. Read and reply at ${track}`);
    case "ticket_completed":
      return sw ? done(`Imekamilika: ${ref}`, `${hi}ombi lako ${ref} limekamilika. ${comment} Pakua nyaraka zako na utupe maoni hapa: ${track}`)
                : done(`Completed: ${ref}`, `${hi}your request ${ref} is complete. ${comment} Download any documents and rate our service at ${track}`);
    case "refund_processed":
      return sw ? done(`Pesa imerudishwa: ${ref}`, `${hi}pesa ya ${ref} imerudishwa. ${track}`)
                : done(`Refund processed: ${ref}`, `${hi}a refund for ${ref} has been processed. ${track}`);
    case "status_changed":
    default:
      return sw ? done(`Taarifa kuhusu ${ref}`, `${hi}ombi lako ${ref} sasa liko katika hali: "${st}". ${comment} ${track}`.replace(/\s+/g, " ").trim())
                : done(`Update on ${ref}`, `${hi}your request ${ref} is now "${st}". ${comment} ${track}`.replace(/\s+/g, " ").trim());
  }
}

/** SMS: keep within 3 segments. */
export const smsText = (r: Rendered) => (r.text.length > 459 ? r.text.slice(0, 456) + "..." : r.text);

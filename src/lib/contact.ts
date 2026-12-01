export const PHONE_DISPLAY = "0748 495 299";
export const TEL = "tel:+254748495299";
export const EMAIL = "dvhansen.org@gmail.com";
export const whatsapp = (msg = "Hello EHUDUMA, I need assistance with a service.") =>
  "https://wa.me/254748495299?text=" + encodeURIComponent(msg);
export const normalisePhone = (p: string) => p.replace(/\s|-/g, "").replace(/^\+/, "").replace(/^0/, "254");
export const isKenyanPhone = (p: string) => /^(\+?254|0)[17]\d{8}$/.test(p.replace(/\s|-/g, ""));
export const slugify = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const COUNTIES = ["Nairobi", "Mombasa", "Kisumu", "Nakuru", "Uasin Gishu", "Kiambu", "Machakos", "Kajiado", "Nyeri", "Meru", "Kakamega", "Garissa", "Other county", "Outside Kenya"];

export const requestPath = (categoryId: string, service?: string) =>
  categoryId === "recovery"
    ? `/account-recovery${service ? `?s=${encodeURIComponent(service)}` : ""}`
    : `/request?c=${categoryId}${service ? `&s=${encodeURIComponent(service)}` : ""}`;
/** Builds digits-only international number from a country code and what the person typed. */
export const buildPhone = (code: string, local: string) => {
  const t = local.replace(/[\s-]/g, "");
  if (t.startsWith("+")) return t.slice(1);
  const d = t.replace(/^0+/, "");
  if (code === "254" && d.startsWith("254")) return d;
  return code + d;
};
export const isValidIntlPhone = (code: string, local: string) => {
  const f = buildPhone(code, local);
  return code === "254" && !local.trim().startsWith("+") ? /^254[17]\d{8}$/.test(f) : /^\d{9,15}$/.test(f);
};

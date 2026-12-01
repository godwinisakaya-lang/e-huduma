// Pure file-validation helpers. The browser-supplied MIME type is never trusted: we sniff magic bytes.

export const ALLOWED = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
} as const;
export type AllowedMime = keyof typeof ALLOWED;

export function sniffMime(bytes: Uint8Array): AllowedMime | null {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) return "application/pdf"; // %PDF-
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return "image/png";
  return null;
}

/** Display name only (never used in storage paths). */
export function safeDisplayName(name: string, mime: AllowedMime): string {
  const base = name.split(/[\\/]/).pop() ?? "document";
  const cleaned = base.normalize("NFKC").replace(/[^\p{L}\p{N} ._()-]/gu, "_").replace(/\s+/g, " ").trim().slice(0, 150);
  const ext = ALLOWED[mime];
  const stem = cleaned.replace(/\.[^.]*$/, "") || "document";
  return `${stem}.${ext}`;
}

export function randomHex(bytes = 16): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Storage keys never contain user input: tickets/<year>/<ticket uuid>/<random>.<ext> */
export function storagePath(ticketId: string, mime: AllowedMime, now = new Date()): string {
  if (!/^[0-9a-f-]{36}$/.test(ticketId)) throw new Error("INVALID_TICKET_ID");
  return `tickets/${now.getUTCFullYear()}/${ticketId}/${randomHex()}.${ALLOWED[mime]}`;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes.slice().buffer);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface FileCheck { ok: true; mime: AllowedMime } export interface FileReject { ok: false; error: string }
export function checkFile(bytes: Uint8Array, declaredType: string, maxBytes: number): FileCheck | FileReject {
  if (bytes.length === 0) return { ok: false, error: "EMPTY_FILE" };
  if (bytes.length > maxBytes) return { ok: false, error: "FILE_TOO_LARGE" };
  const mime = sniffMime(bytes);
  if (!mime) return { ok: false, error: "UNSUPPORTED_TYPE" };
  if (declaredType && declaredType !== mime && !(declaredType === "image/jpg" && mime === "image/jpeg")) {
    return { ok: false, error: "TYPE_MISMATCH" };
  }
  // PDFs with embedded JavaScript or auto-actions are refused.
  if (mime === "application/pdf") {
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 4 * 1024 * 1024)));
    if (/\/JavaScript|\/JS\s*[(<]|\/Launch|\/EmbeddedFile|\/OpenAction\s*<<[^>]*\/JS/i.test(head)) return { ok: false, error: "UNSAFE_PDF" };
  }
  return { ok: true, mime };
}

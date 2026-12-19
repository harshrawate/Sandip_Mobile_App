export type LinkKind = "internal" | "external" | null;

/** Same rules as the backend: `/path` (not `//x`) or an http(s) URL with a host; anything else is no link. */
export function classifyLink(link: string | null | undefined): LinkKind {
  if (!link) return null;
  const v = link.trim();
  if (!v || v.length > 500 || /[\s\\\u0000-\u001f]/.test(v)) return null;
  if (v.startsWith("/")) return v.startsWith("//") ? null : "internal";
  return /^https?:\/\/[^/?#\s]+/i.test(v) ? "external" : null;
}

/** Call and WhatsApp links for a stored 10-digit Indian mobile number. */
export function phoneLinks(phone: string): { tel: string; whatsapp: string } {
  const digits = phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  return { tel: `tel:+91${digits}`, whatsapp: `https://wa.me/91${digits}` };
}

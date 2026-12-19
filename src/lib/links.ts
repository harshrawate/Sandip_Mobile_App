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

/**
 * Maps an internal offer link (website style `/c/:slug`, `/p/:slug`, `/search?q=`) to a route that exists in the app.
 * App routes pass through; unknown internal paths fall back to `/shop`. Returns null when the link is not a safe internal path.
 */
export function toAppRoute(link: string | null | undefined): string | null {
  if (classifyLink(link) !== "internal") return null;
  const v = (link as string).trim();
  const m = /^([^?#]*)(\?[^#]*)?/.exec(v);
  const path = (m?.[1] ?? "").replace(/\/+$/, "") || "/";
  const query = m?.[2] ?? "";
  const seg = path.split("/").filter(Boolean);
  const slug = seg.length === 2 && /^[^/]+$/.test(seg[1]) ? seg[1] : null;
  if (path === "/") return "/";
  if (seg[0] === "c" && slug) return `/category/${slug}${query}`;
  if (seg[0] === "p" && slug) return `/product/${slug}${query}`;
  if (path === "/search") return `/shop${query}`;
  if (path === "/shop" || path === "/about" || path === "/contact") return `${path}${query}`;
  if (seg[0] === "category" && slug) return `${path}${query}`;
  if (seg[0] === "product" && slug) return `${path}${query}`;
  return "/shop";
}

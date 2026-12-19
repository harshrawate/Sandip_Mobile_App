import type { BookingPublic, OfferPublic, Product } from "../../api/types";
import { ApiError } from "../../lib/errors";
import { normalizePhone, todayIST } from "../../lib/format";
import { nextId } from "../db";
import type { Router, RouteCtx } from "../router";
import { QueryReader, bodyObject, fieldError, missing, unprocessable, wrongType } from "../validation";

const SORTS = ["price_asc", "price_desc", "newest"] as const;

const contains = (haystack: string, needle: string): boolean => haystack.toLowerCase().includes(needle.toLowerCase());

function visible(ctx: RouteCtx): Product[] {
  return ctx.db.products.filter((p) => !p.is_hidden);
}

/** Category + free-text filters shared by the list and the brand list. */
function inCategoryAndSearch(ctx: RouteCtx, p: Product, category?: string, q?: string): boolean {
  if (category) {
    const c = ctx.db.categories.find((x) => x.slug === category);
    if (!c || c.id !== p.category_id) return false;
  }
  return !q || contains(p.name, q) || contains(p.brand, q);
}

export function registerPublicRoutes(r: Router): void {
  r.register("GET", "/api/categories", ({ db }) =>
    [...db.categories].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id));

  r.register("GET", "/api/products", (ctx) => {
    const rd = new QueryReader(ctx.query);
    const category = rd.str("category");
    const q = rd.str("q");
    const brand = rd.str("brand");
    const minPrice = rd.decimal("min_price");
    const maxPrice = rd.decimal("max_price");
    const sort = rd.oneOf("sort", SORTS, "newest");
    const featured = rd.bool("featured");
    const limit = rd.int("limit", { def: 20, min: 1, max: 100 });
    const offset = rd.int("offset", { def: 0, min: 0 });
    rd.done();

    const rows = visible(ctx).filter(
      (p) =>
        inCategoryAndSearch(ctx, p, category, q) &&
        (!brand || p.brand.toLowerCase() === brand.toLowerCase()) &&
        (minPrice === undefined || Number(p.price) >= minPrice) &&
        (maxPrice === undefined || Number(p.price) <= maxPrice) &&
        (featured === undefined || p.is_featured === featured),
    );
    // Every order ends in the unique id so pages never overlap or skip rows.
    const byId = (a: Product, b: Product) => a.id - b.id;
    if (sort === "price_asc") rows.sort((a, b) => Number(a.price) - Number(b.price) || byId(a, b));
    else if (sort === "price_desc") rows.sort((a, b) => Number(b.price) - Number(a.price) || byId(a, b));
    else rows.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id));
    ctx.setTotal(rows.length);
    return rows.slice(offset, offset + limit);
  });

  // Registered next to /:slug on purpose: the router prefers the literal segment.
  r.register("GET", "/api/products/brands", (ctx) => {
    const rd = new QueryReader(ctx.query);
    const category = rd.str("category");
    const q = rd.str("q");
    rd.done();
    const brands = new Set(
      visible(ctx).filter((p) => p.brand !== "" && inCategoryAndSearch(ctx, p, category, q)).map((p) => p.brand),
    );
    return [...brands].sort();
  });

  r.register("GET", "/api/products/:slug", ({ db, params }) => {
    const p = db.products.find((x) => x.slug === params.slug && !x.is_hidden);
    if (!p) throw new ApiError(404, "Product not found");
    return p;
  });

  r.register("GET", "/api/offers", ({ db }) => {
    const today = todayIST();
    return db.offers
      .filter((o) => o.is_active && (!o.starts_on || o.starts_on <= today) && (!o.ends_on || o.ends_on >= today))
      .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
      .slice(0, 20)
      .map((o): OfferPublic => ({ id: o.id, title: o.title, image_url: o.image_url, link_url: o.link_url }));
  });

  r.register("GET", "/api/shop-profile", ({ db }) => db.profile);

  r.register("POST", "/api/bookings", ({ db, body }): BookingPublic => {
    const b = bodyObject(body);
    const errors = [];
    let name = "";
    if (b.name === undefined) errors.push(missing("name"));
    else if (typeof b.name !== "string") errors.push(wrongType("name", "string"));
    else {
      name = b.name.trim();
      if (b.name.length > 100) errors.push(fieldError(["body", "name"], "String should have at most 100 characters", "string_too_long"));
      else if (!name) errors.push(fieldError(["body", "name"], "Value error, Name required"));
    }
    let phone = "";
    if (b.phone === undefined) errors.push(missing("phone"));
    else if (typeof b.phone !== "string") errors.push(wrongType("phone", "string"));
    else {
      const n = normalizePhone(b.phone);
      if (n === null) errors.push(fieldError(["body", "phone"], "Value error, Invalid phone number"));
      else phone = n;
    }
    const pid = b.product_id ?? null;
    if (pid !== null && (typeof pid !== "number" || !Number.isInteger(pid))) errors.push(wrongType("product_id", "integer"));
    if (errors.length) throw unprocessable(errors);

    if (b.website) return { id: 0, status: "new", created_at: new Date().toISOString() }; // honeypot: pretend success
    let productName: string | null = null;
    if (pid !== null) {
      const p = db.products.find((x) => x.id === pid);
      if (!p || p.is_hidden) throw new ApiError(404, "Product not found");
      productName = p.name;
    }
    const booking = {
      id: nextId(db, "bookings"), status: "new" as const, created_at: new Date().toISOString(),
      product_id: pid as number | null, name, phone, note: "", handled_by: null, product_name: productName,
    };
    db.bookings.push(booking);
    return { id: booking.id, status: booking.status, created_at: booking.created_at };
  });
}

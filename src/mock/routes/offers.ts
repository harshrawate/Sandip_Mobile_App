import type { Offer } from "../../api/types";
import { ApiError } from "../../lib/errors";
import { classifyLink } from "../../lib/links";
import { nextId } from "../db";
import { ADMIN, STAFF, type Router } from "../router";
import { QueryReader, bodyObject, fieldError, unprocessable, wrongType, type FieldError } from "../validation";
import { uploadedImage } from "./products";

const byOrder = (a: Offer, b: Offer): number => a.sort_order - b.sort_order || a.id - b.id;
const sorted = (offers: Offer[]): Offer[] => [...offers].sort(byOrder);

/** Same rules as backend `clean_link`: blank is no link, else `/path` or http(s) with a host. Returns `undefined` + an error otherwise. */
function cleanLink(v: unknown, errors: FieldError[]): string | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string") {
    errors.push(wrongType("link_url", "string"));
    return undefined;
  }
  const t = v.trim();
  if (!t) return null;
  if (classifyLink(t) === null) {
    errors.push(fieldError(["body", "link_url"], t.startsWith("/") || /^https?:/i.test(t) || /[\s\\\u0000-\u001f]/.test(t) || t.length > 500 ? "Value error, Invalid link" : "Value error, Link must start with / or http(s)://"));
    return undefined;
  }
  return t;
}

/** `date` field: blank/null is no date; otherwise a real YYYY-MM-DD calendar date. */
function isRealDate(v: string): boolean {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function cleanDate(field: string, v: unknown, errors: FieldError[]): string | null | undefined {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || !isRealDate(v)) {
    errors.push(fieldError(["body", field], "Input should be a valid date or datetime, invalid date format", "date_from_datetime_parsing"));
    return undefined;
  }
  return v;
}

function cleanTitle(v: unknown, errors: FieldError[]): string | undefined {
  if (typeof v !== "string") {
    errors.push(wrongType("title", "string"));
    return undefined;
  }
  if (v.length > 80) errors.push(fieldError(["body", "title"], "String should have at most 80 characters", "string_too_long"));
  else if (!v.trim()) errors.push(fieldError(["body", "title"], "Value error, Title is required"));
  else return v.trim();
  return undefined;
}

const window = (start: string | null | undefined, end: string | null | undefined): boolean => !(start && end && end < start);

/** Mirrors the admin side of backend/app/routers/offers.py (+ schemas/offer.py). */
export function registerOfferRoutes(r: Router): void {
  r.register(
    "GET",
    "/api/admin/offers",
    (ctx) => {
      const rd = new QueryReader(ctx.query);
      const limit = rd.int("limit", { def: 20, min: 1, max: 100 });
      const offset = rd.int("offset", { def: 0, min: 0 });
      rd.done();
      ctx.setTotal(ctx.db.offers.length);
      return sorted(ctx.db.offers).slice(offset, offset + limit);
    },
    { roles: STAFF },
  );

  // Multipart like the real endpoint: text fields in `fields`, the image as the `file` part.
  r.register(
    "POST",
    "/api/admin/offers",
    ({ db, body }): Offer => {
      const f = (body as { fields?: Record<string, string> } | null)?.fields ?? {};
      const errors: FieldError[] = [];
      const title = f.title === undefined ? (errors.push(fieldError(["body", "title"], "Field required", "missing")), undefined) : cleanTitle(f.title, errors);
      const link_url = cleanLink(f.link_url, errors);
      const starts_on = cleanDate("starts_on", f.starts_on, errors);
      const ends_on = cleanDate("ends_on", f.ends_on, errors);
      if (!errors.length && !window(starts_on, ends_on)) errors.push(fieldError(["body"], "Value error, ends_on must not be before starts_on"));
      const active = (f.is_active ?? "true").toLowerCase();
      if (!["true", "1", "yes", "on", "false", "0", "no", "off"].includes(active)) errors.push(fieldError(["body", "is_active"], "Input should be a valid boolean, unable to interpret input", "bool_parsing"));
      if (errors.length) throw new ApiError(422, errors.map((e) => `${e.loc[e.loc.length - 1]}: ${e.msg}`).join("; "));
      const file = uploadedImage(body);
      const next = db.offers.length ? Math.max(...db.offers.map((o) => o.sort_order)) + 1 : 0;
      const offer: Offer = {
        id: nextId(db, "offers"),
        title: title as string,
        image_url: file.uri,
        link_url: link_url ?? null,
        starts_on: starts_on ?? null,
        ends_on: ends_on ?? null,
        is_active: ["true", "1", "yes", "on"].includes(active),
        sort_order: next,
        created_at: new Date().toISOString(),
      };
      db.offers.push(offer);
      return offer;
    },
    { roles: STAFF },
  );

  r.register(
    "POST",
    "/api/admin/offers/reorder",
    ({ db, body }) => {
      const b = bodyObject(body);
      const ids = b.ids;
      if (!Array.isArray(ids) || ids.length < 1 || ids.length > 1000 || ids.some((i) => typeof i !== "number" || !Number.isInteger(i))) {
        throw unprocessable([fieldError(["body", "ids"], "Input should be a valid list of 1 to 1000 integers", "list_type")]);
      }
      const have = new Set(db.offers.map((o) => o.id));
      if (new Set(ids).size !== ids.length || ids.length !== have.size || ids.some((i: number) => !have.has(i))) {
        throw new ApiError(422, "ids must list every offer exactly once");
      }
      ids.forEach((id: number, i) => {
        (db.offers.find((o) => o.id === id) as Offer).sort_order = i;
      });
      return null;
    },
    { roles: STAFF },
  );

  r.register(
    "POST",
    "/api/admin/offers/:id/move",
    ({ db, params, body }): Offer[] => {
      const dir = bodyObject(body).direction;
      if (dir !== "up" && dir !== "down") throw unprocessable([fieldError(["body", "direction"], "String should match pattern '^(up|down)$'", "string_pattern_mismatch")]);
      if (!db.offers.some((o) => o.id === Number(params.id))) throw new ApiError(404, "Offer not found");
      const list = sorted(db.offers);
      const i = list.findIndex((o) => o.id === Number(params.id));
      const j = dir === "up" ? i - 1 : i + 1;
      if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
      list.forEach((o, n) => (o.sort_order = n));
      return list;
    },
    { roles: STAFF },
  );

  r.register(
    "PATCH",
    "/api/admin/offers/:id",
    ({ db, params, body }): Offer => {
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      const upd: Partial<Offer> = {};
      if (b.title !== undefined && b.title !== null) upd.title = cleanTitle(b.title, errors);
      if (b.link_url !== undefined) upd.link_url = cleanLink(b.link_url, errors);
      if (b.starts_on !== undefined) upd.starts_on = cleanDate("starts_on", b.starts_on, errors);
      if (b.ends_on !== undefined) upd.ends_on = cleanDate("ends_on", b.ends_on, errors);
      if (b.is_active !== undefined && b.is_active !== null) {
        if (typeof b.is_active === "boolean") upd.is_active = b.is_active;
        else errors.push(wrongType("is_active", "boolean"));
      }
      if (b.sort_order !== undefined && b.sort_order !== null) {
        if (typeof b.sort_order !== "number" || !Number.isInteger(b.sort_order)) errors.push(wrongType("sort_order", "integer"));
        else if (b.sort_order < 0 || b.sort_order > 100000) errors.push(fieldError(["body", "sort_order"], "Input should be between 0 and 100000", "greater_than_equal"));
        else upd.sort_order = b.sort_order;
      }
      if (!errors.length && !window(upd.starts_on, upd.ends_on)) errors.push(fieldError(["body"], "Value error, ends_on must not be before starts_on"));
      if (errors.length) throw unprocessable(errors);
      const o = db.offers.find((x) => x.id === Number(params.id));
      if (!o) throw new ApiError(404, "Offer not found");
      const start = "starts_on" in upd ? upd.starts_on : o.starts_on;
      const end = "ends_on" in upd ? upd.ends_on : o.ends_on;
      if (!window(start, end)) throw new ApiError(422, "ends_on must not be before starts_on");
      for (const [k, v] of Object.entries(upd)) if (v !== undefined) (o as unknown as Record<string, unknown>)[k] = v;
      return o;
    },
    { roles: STAFF },
  );

  r.register(
    "POST",
    "/api/admin/offers/:id/image",
    ({ db, params, body }): Offer => {
      const o = db.offers.find((x) => x.id === Number(params.id));
      if (!o) throw new ApiError(404, "Offer not found");
      o.image_url = uploadedImage(body).uri;
      return o;
    },
    { roles: STAFF },
  );

  r.register(
    "DELETE",
    "/api/admin/offers/:id",
    ({ db, params }) => {
      const i = db.offers.findIndex((o) => o.id === Number(params.id));
      if (i < 0) throw new ApiError(404, "Offer not found");
      db.offers.splice(i, 1);
      return null;
    },
    { roles: ADMIN },
  );
}

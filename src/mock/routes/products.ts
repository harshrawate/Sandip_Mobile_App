import type { Product } from "../../api/types";
import type { UploadFile } from "../../api/client";
import { ApiError } from "../../lib/errors";
import { nextId } from "../db";
import { ADMIN, STAFF, type Router } from "../router";
import { QueryReader, bodyObject, fieldError, missing, unprocessable, wrongType, type FieldError } from "../validation";

const slugify = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "product";
const contains = (hay: string, needle: string): boolean => hay.toLowerCase().includes(needle.toLowerCase());

/** The one uploaded file of a multipart body; 422 like the backend when it is missing or not an image. */
export function uploadedImage(body: unknown): UploadFile {
  const files = (body as { files?: UploadFile[] } | null)?.files;
  const file = files?.find((f) => f.name === "file");
  if (!file) throw unprocessable([fieldError(["body", "file"], "Field required", "missing")]);
  if (!file.mime?.startsWith("image/")) throw new ApiError(422, "File is not a valid image");
  return file;
}

/** Decimal(max_digits=12, decimal_places=2, ge=0) as FastAPI would parse it; returns the fixed 2-decimal string. */
export function money(field: string, v: unknown, errors: FieldError[]): string | undefined {
  const raw = typeof v === "number" ? String(v) : v;
  if (typeof raw !== "string" || !/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(raw.trim())) {
    errors.push(fieldError(["body", field], "Input should be a valid decimal", "decimal_parsing"));
    return undefined;
  }
  const t = raw.trim();
  const [int, frac = ""] = t.replace(/^[+-]/, "").split(".");
  if (t.startsWith("-") && Number(t) !== 0) {
    errors.push(fieldError(["body", field], "Input should be greater than or equal to 0", "greater_than_equal"));
    return undefined;
  }
  if (frac.length > 2) {
    errors.push(fieldError(["body", field], "Decimal input should have no more than 2 decimal places", "decimal_max_places"));
    return undefined;
  }
  if (int.replace(/^0+(?=\d)/, "").length + 2 > 12) {
    errors.push(fieldError(["body", field], "Decimal input should have no more than 12 digits in total", "decimal_max_digits"));
    return undefined;
  }
  return Number(t).toFixed(2);
}

export function text(b: Record<string, unknown>, field: string, max: number, errors: FieldError[], min = 0): string | undefined {
  const v = b[field];
  if (typeof v !== "string") {
    errors.push(wrongType(field, "string"));
    return undefined;
  }
  if (v.length < min) errors.push(fieldError(["body", field], `String should have at least ${min} character`, "string_too_short"));
  else if (v.length > max) errors.push(fieldError(["body", field], `String should have at most ${max} characters`, "string_too_long"));
  else return v;
  return undefined;
}

function flag(b: Record<string, unknown>, field: string, errors: FieldError[]): boolean | undefined {
  const v = b[field];
  if (typeof v === "boolean") return v;
  errors.push(wrongType(field, "boolean"));
  return undefined;
}

/** Mirrors the admin side of backend/app/routers/products.py (+ schemas/product.py). */
export function registerProductRoutes(r: Router): void {
  r.register(
    "GET",
    "/api/admin/products",
    (ctx) => {
      const rd = new QueryReader(ctx.query);
      const q = rd.str("q")?.trim();
      const limit = rd.int("limit", { def: 20, min: 1, max: 100 });
      const offset = rd.int("offset", { def: 0, min: 0 });
      rd.done();
      const rows = ctx.db.products.filter((p) => !q || contains(p.name, q) || contains(p.brand, q)).sort((a, b) => b.id - a.id);
      ctx.setTotal(rows.length);
      return rows.slice(offset, offset + limit);
    },
    { roles: STAFF },
  );

  r.register(
    "POST",
    "/api/admin/products",
    ({ db, body }): Product => {
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      const category_id = b.category_id;
      if (category_id === undefined) errors.push(missing("category_id"));
      else if (typeof category_id !== "number" || !Number.isInteger(category_id)) errors.push(wrongType("category_id", "integer"));
      let name: string | undefined;
      if (b.name === undefined) errors.push(missing("name"));
      else name = text(b, "name", 200, errors, 1);
      const brand = b.brand === undefined ? "" : text(b, "brand", 120, errors);
      let price: string | undefined;
      if (b.price === undefined) errors.push(missing("price"));
      else price = money("price", b.price, errors);
      const mrp = b.mrp === undefined || b.mrp === null ? null : (money("mrp", b.mrp, errors) ?? null);
      let description = "";
      if (b.description !== undefined) {
        if (typeof b.description === "string") description = b.description;
        else errors.push(wrongType("description", "string"));
      }
      let specs: Record<string, unknown> = {};
      if (b.specs !== undefined) {
        if (b.specs && typeof b.specs === "object" && !Array.isArray(b.specs)) specs = b.specs as Record<string, unknown>;
        else errors.push(wrongType("specs", "dictionary"));
      }
      const is_available = b.is_available === undefined ? true : flag(b, "is_available", errors);
      const is_featured = b.is_featured === undefined ? false : flag(b, "is_featured", errors);
      const is_hidden = b.is_hidden === undefined ? false : flag(b, "is_hidden", errors);
      if (!errors.length && mrp !== null && price !== undefined && Number(mrp) < Number(price)) {
        errors.push(fieldError(["body"], "Value error, mrp must be >= price"));
      }
      if (errors.length) throw unprocessable(errors);
      if (!db.categories.some((c) => c.id === category_id)) throw new ApiError(422, "Unknown category");

      const base = slugify(name as string);
      let slug = base;
      for (let n = 2; db.products.some((p) => p.slug === slug); n++) slug = `${base}-${n}`;
      const product: Product = {
        id: nextId(db, "products"),
        category_id: category_id as number,
        name: name as string,
        slug,
        brand: brand ?? "",
        price: price as string,
        mrp,
        description,
        specs,
        is_available: is_available ?? true,
        is_featured: is_featured ?? false,
        is_hidden: is_hidden ?? false,
        created_at: new Date().toISOString(),
        images: [],
      };
      db.products.push(product);
      return product;
    },
    { roles: STAFF },
  );

  r.register(
    "PATCH",
    "/api/admin/products/:id",
    ({ db, params, body }): Product => {
      const id = Number(params.id);
      if (!Number.isInteger(id)) throw unprocessable([fieldError(["path", "product_id"], "Input should be a valid integer, unable to parse string as an integer", "int_parsing")]);
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      const upd: Partial<Product> = {};
      // Like the backend, a null for anything but `mrp` means "leave unchanged".
      const given = (k: string) => b[k] !== undefined && b[k] !== null;
      if (given("category_id")) {
        if (typeof b.category_id !== "number" || !Number.isInteger(b.category_id)) errors.push(wrongType("category_id", "integer"));
        else upd.category_id = b.category_id;
      }
      if (given("name")) upd.name = text(b, "name", 200, errors, 1);
      if (given("brand")) upd.brand = text(b, "brand", 120, errors);
      if (given("price")) upd.price = money("price", b.price, errors);
      if (b.mrp !== undefined) upd.mrp = b.mrp === null ? null : (money("mrp", b.mrp, errors) ?? null);
      if (given("description")) {
        if (typeof b.description === "string") upd.description = b.description;
        else errors.push(wrongType("description", "string"));
      }
      if (given("specs")) {
        if (typeof b.specs === "object" && !Array.isArray(b.specs)) upd.specs = b.specs as Record<string, unknown>;
        else errors.push(wrongType("specs", "dictionary"));
      }
      for (const k of ["is_available", "is_featured", "is_hidden"] as const) if (given(k)) upd[k] = flag(b, k, errors);
      if (errors.length) throw unprocessable(errors);

      const p = db.products.find((x) => x.id === id);
      if (!p) throw new ApiError(404, "Product not found");
      if (upd.category_id !== undefined && !db.categories.some((c) => c.id === upd.category_id)) throw new ApiError(422, "Unknown category");
      const newPrice = upd.price ?? p.price;
      const newMrp = "mrp" in upd ? upd.mrp : p.mrp;
      if (newMrp !== null && newMrp !== undefined && Number(newMrp) < Number(newPrice)) throw new ApiError(422, "mrp must be >= price");
      for (const [k, v] of Object.entries(upd)) if (v !== undefined) (p as unknown as Record<string, unknown>)[k] = v;
      return p;
    },
    { roles: STAFF },
  );

  r.register(
    "DELETE",
    "/api/admin/products/:id",
    ({ db, params }) => {
      const i = db.products.findIndex((p) => p.id === Number(params.id));
      if (i < 0) throw new ApiError(404, "Product not found");
      db.products.splice(i, 1);
      return null;
    },
    { roles: ADMIN },
  );

  r.register(
    "POST",
    "/api/admin/products/:id/images",
    ({ db, params, body }): Product => {
      const p = db.products.find((x) => x.id === Number(params.id));
      if (!p) throw new ApiError(404, "Product not found");
      const file = uploadedImage(body);
      const next = p.images.length ? Math.max(...p.images.map((i) => i.sort_order)) + 1 : 0;
      // The picked local URI stands in for the stored file until the app reloads.
      p.images.push({ id: nextId(db, "product_images"), url: file.uri, sort_order: next });
      return p;
    },
    { roles: STAFF },
  );

  r.register(
    "DELETE",
    "/api/admin/products/:id/images/:imageId",
    ({ db, params }) => {
      const p = db.products.find((x) => x.id === Number(params.id));
      const i = p ? p.images.findIndex((img) => img.id === Number(params.imageId)) : -1;
      if (!p || i < 0) throw new ApiError(404, "Image not found");
      p.images.splice(i, 1);
      return null;
    },
    { roles: ADMIN },
  );
}

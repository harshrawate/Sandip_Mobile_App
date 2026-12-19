import type { Customer } from "../../api/types";
import { ApiError } from "../../lib/errors";
import { normalizePhone } from "../../lib/format";
import { nextId, type Db } from "../db";
import { ADMIN, STAFF, type Router } from "../router";
import { QueryReader, bodyObject, fieldError, missing, unprocessable, wrongType, type FieldError } from "../validation";
import { money, text } from "./products";

const contains = (hay: string, needle: string): boolean => hay.toLowerCase().includes(needle.toLowerCase());
const cents = (v: string): number => Math.round(Number(v) * 100);
const fromCents = (n: number): string => (n / 100).toFixed(2);

const phoneField = (v: unknown, errors: FieldError[]): string | undefined => {
  if (typeof v !== "string") {
    errors.push(wrongType("phone", "string"));
    return undefined;
  }
  const p = normalizePhone(v);
  if (p === null) errors.push(fieldError(["body", "phone"], "Value error, Invalid phone number"));
  return p ?? undefined;
};

function customerId(raw: string): number {
  if (!/^\d+$/.test(raw)) throw unprocessable([fieldError(["path", "customer_id"], "Input should be a valid integer, unable to parse string as an integer", "int_parsing")]);
  return Number(raw);
}

function find(db: Db, id: number): Customer {
  const c = db.customers.find((x) => x.id === id);
  if (!c) throw new ApiError(404, "Customer not found");
  return c;
}

/** Like the backend's `add_dues`: adds `amount` (may be negative) to a customer's dues, clamped at 0. */
export function addDues(db: Db, id: number, amount: number): Customer {
  const c = find(db, id);
  c.dues = fromCents(Math.max(0, cents(c.dues) + Math.round(amount * 100)));
  return c;
}

/** Mirrors backend/app/routers/customers.py. */
export function registerCustomerRoutes(r: Router): void {
  r.register(
    "GET",
    "/api/admin/customers",
    (ctx) => {
      const rd = new QueryReader(ctx.query);
      const q = rd.str("q")?.trim();
      const sort = rd.oneOf("sort", ["dues_desc", "name"] as const, "name");
      const limit = rd.int("limit", { def: 20, min: 1, max: 100 });
      const offset = rd.int("offset", { def: 0, min: 0 });
      rd.done();
      const byName = (a: Customer, b: Customer) => a.name.localeCompare(b.name) || a.id - b.id;
      const rows = ctx.db.customers
        .filter((c) => !q || contains(c.name, q) || contains(c.phone, q))
        .sort(sort === "dues_desc" ? (a, b) => cents(b.dues) - cents(a.dues) || byName(a, b) : byName);
      ctx.setTotal(rows.length);
      return rows.slice(offset, offset + limit);
    },
    { roles: STAFF },
  );

  r.register(
    "POST",
    "/api/admin/customers",
    ({ db, body }): Customer => {
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      let name: string | undefined;
      if (b.name === undefined) errors.push(missing("name"));
      else name = text(b, "name", 100, errors, 1);
      let phone: string | undefined;
      if (b.phone === undefined) errors.push(missing("phone"));
      else phone = phoneField(b.phone, errors);
      const address = b.address === undefined ? "" : typeof b.address === "string" ? b.address : (errors.push(wrongType("address", "string")), "");
      const note = b.note === undefined ? "" : typeof b.note === "string" ? b.note : (errors.push(wrongType("note", "string")), "");
      const dues = b.dues === undefined ? "0.00" : money("dues", b.dues, errors);
      if (errors.length) throw unprocessable(errors);
      const c: Customer = {
        id: nextId(db, "customers"),
        name: name as string,
        phone: phone as string,
        address,
        dues: dues as string,
        note,
        created_at: new Date().toISOString(),
      };
      db.customers.push(c);
      return c;
    },
    { roles: STAFF },
  );

  r.register(
    "PATCH",
    "/api/admin/customers/:id",
    ({ db, params, body }): Customer => {
      const id = customerId(params.id);
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      const upd: Partial<Customer> = {};
      // Like the backend, null means "leave unchanged".
      const given = (k: string) => b[k] !== undefined && b[k] !== null;
      if (given("name")) upd.name = text(b, "name", 100, errors, 1);
      if (given("phone")) upd.phone = phoneField(b.phone, errors);
      if (given("dues")) upd.dues = money("dues", b.dues, errors);
      for (const k of ["address", "note"] as const) {
        if (!given(k)) continue;
        if (typeof b[k] === "string") upd[k] = b[k] as string;
        else errors.push(wrongType(k, "string"));
      }
      if (errors.length) throw unprocessable(errors);
      const c = find(db, id);
      for (const [k, v] of Object.entries(upd)) if (v !== undefined) (c as unknown as Record<string, unknown>)[k] = v;
      return c;
    },
    { roles: STAFF },
  );

  r.register(
    "DELETE",
    "/api/admin/customers/:id",
    ({ db, params }) => {
      const id = customerId(params.id);
      const c = find(db, id);
      if (db.invoices.some((i) => i.customer_id === id)) throw new ApiError(409, "This customer has invoices and cannot be deleted");
      db.customers.splice(db.customers.indexOf(c), 1);
      return null;
    },
    { roles: ADMIN },
  );

  r.register(
    "POST",
    "/api/admin/customers/:id/payment",
    ({ db, params, body }): Customer => {
      const id = customerId(params.id);
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      let amount: string | undefined;
      if (b.amount === undefined) errors.push(missing("amount"));
      else {
        amount = money("amount", b.amount, errors);
        if (amount !== undefined && cents(amount) <= 0) {
          errors.push(fieldError(["body", "amount"], "Input should be greater than 0", "greater_than"));
        }
      }
      if (errors.length) throw unprocessable(errors);
      const c = find(db, id);
      if (cents(amount as string) > cents(c.dues)) throw new ApiError(422, "Payment is more than the dues");
      c.dues = fromCents(cents(c.dues) - cents(amount as string));
      return c;
    },
    { roles: STAFF },
  );
}

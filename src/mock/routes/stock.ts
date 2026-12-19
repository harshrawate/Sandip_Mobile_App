import type { StockEntry, StockReport } from "../../api/types";
import { ApiError } from "../../lib/errors";
import { istBounds } from "../clock";
import { nextId, type Db } from "../db";
import { ADMIN, STAFF, type Router } from "../router";
import { QueryReader, bodyObject, fieldError, missing, unprocessable, wrongType, type FieldError } from "../validation";
import { money } from "./products";

const DAY_MS = 86_400_000;
const contains = (hay: string, needle: string): boolean => hay.toLowerCase().includes(needle.toLowerCase());
const cents = (v: string): number => Math.round(Number(v) * 100);
const fromCents = (n: number): string => (n / 100).toFixed(2);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PERIODS = ["day", "week", "month"] as const;
type Period = (typeof PERIODS)[number];

/** Strict YYYY-MM-DD (real calendar date) to a UTC-midnight timestamp, or null. */
function dayMs(s: string): number | null {
  if (!DATE_RE.test(s)) return null;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s ? null : t;
}
const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

function queryDate(rd: QueryReader, errors: FieldError[], name: string): string | undefined {
  const v = rd.str(name);
  if (v === undefined) return undefined;
  if (dayMs(v) === null) {
    errors.push(fieldError(["query", name], "Input should be a valid date or datetime, invalid character in year", "date_from_datetime_parsing"));
    return undefined;
  }
  return v;
}

/** Inclusive first and last day of the day / Monday-Sunday week / month containing `d`. */
export function periodBounds(period: Period, d: string): { start: string; end: string } {
  const ms = dayMs(d) as number;
  if (period === "day") return { start: d, end: d };
  if (period === "week") {
    const back = (new Date(ms).getUTCDay() + 6) % 7; // Monday = 0
    return { start: iso(ms - back * DAY_MS), end: iso(ms + (6 - back) * DAY_MS) };
  }
  const dt = new Date(ms);
  return { start: iso(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), 1)), end: iso(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)) };
}

/** Newest date first, then newest id (backend `_ORDER`). */
const byDateThenId = (a: StockEntry, b: StockEntry): number => (a.entry_date < b.entry_date ? 1 : a.entry_date > b.entry_date ? -1 : b.id - a.id);

function find(db: Db, raw: string): StockEntry {
  if (!/^\d+$/.test(raw)) throw unprocessable([fieldError(["path", "entry_id"], "Input should be a valid integer, unable to parse string as an integer", "int_parsing")]);
  const e = db.stock.find((x) => x.id === Number(raw));
  if (!e) throw new ApiError(404, "Stock entry not found");
  return e;
}

/** Typo guard like the backend: at most one day ahead of today in IST. */
function checkDate(d: string): void {
  if ((dayMs(d) as number) > (dayMs(istBounds(Date.now()).today) as number) + DAY_MS) throw new ApiError(422, "Date is too far in the future");
}

function checkProduct(db: Db, id: number | null | undefined): void {
  if (id != null && !db.products.some((p) => p.id === id)) throw new ApiError(422, "Product not found");
}

function str(b: Record<string, unknown>, k: string, max: number, errors: FieldError[], min: number): string | undefined {
  const v = b[k];
  if (typeof v !== "string") {
    errors.push(wrongType(k, "string"));
    return undefined;
  }
  const t = v.trim();
  if (t.length < min) errors.push(fieldError(["body", k], `String should have at least ${min} character`, "string_too_short"));
  else if (t.length > max) errors.push(fieldError(["body", k], `String should have at most ${max} characters`, "string_too_long"));
  else return t;
  return undefined;
}

function quantity(v: unknown, errors: FieldError[]): number | undefined {
  if (typeof v !== "number" || !Number.isInteger(v)) {
    errors.push(wrongType("quantity", "integer"));
    return undefined;
  }
  if (v <= 0) errors.push(fieldError(["body", "quantity"], "Input should be greater than 0", "greater_than"));
  else if (v > 1_000_000) errors.push(fieldError(["body", "quantity"], "Input should be less than or equal to 1000000", "less_than_equal"));
  else return v;
  return undefined;
}

function entryDate(v: unknown, errors: FieldError[]): string | undefined {
  if (typeof v !== "string" || dayMs(v) === null) {
    errors.push(fieldError(["body", "entry_date"], "Input should be a valid date or datetime, invalid character in year", "date_from_datetime_parsing"));
    return undefined;
  }
  return v;
}

function productId(v: unknown, errors: FieldError[]): number | null | undefined {
  if (v === null) return null;
  if (typeof v !== "number" || !Number.isInteger(v)) {
    errors.push(wrongType("product_id", "integer"));
    return undefined;
  }
  return v;
}

const sum = (rows: StockEntry[], f: (e: StockEntry) => number): number => rows.reduce((n, e) => n + f(e), 0);

/** Mirrors backend/app/routers/stock.py. List and report are staff; create is staff; edit and delete are admin only. */
export function registerStockRoutes(r: Router): void {
  r.register(
    "GET",
    "/api/admin/stock",
    (ctx) => {
      const rd = new QueryReader(ctx.query);
      const errors: FieldError[] = [];
      const from = queryDate(rd, errors, "date_from");
      const to = queryDate(rd, errors, "date_to");
      const q = rd.str("q")?.trim();
      const limit = rd.int("limit", { def: 20, min: 1, max: 100 });
      const offset = rd.int("offset", { def: 0, min: 0 });
      try {
        rd.done();
      } catch (e) {
        if (!errors.length) throw e;
        throw unprocessable([...((e as ApiError).detail as FieldError[]), ...errors]);
      }
      if (errors.length) throw unprocessable(errors);
      const rows = ctx.db.stock
        .filter((e) => (!from || e.entry_date >= from) && (!to || e.entry_date <= to) && (!q || contains(e.item_name, q) || contains(e.supplier, q)))
        .sort(byDateThenId);
      ctx.setTotal(rows.length);
      return rows.slice(offset, offset + limit);
    },
    { roles: STAFF },
  );

  // Registered with more literal segments than "/:id", so "report" is never read as an id.
  r.register(
    "GET",
    "/api/admin/stock/report",
    (ctx): StockReport => {
      const rd = new QueryReader(ctx.query);
      const errors: FieldError[] = [];
      const raw = rd.str("period");
      let period: Period = "day";
      if (raw === undefined) errors.push(fieldError(["query", "period"], "Field required", "missing"));
      else if ((PERIODS as readonly string[]).includes(raw)) period = raw as Period;
      else errors.push(fieldError(["query", "period"], "Input should be 'day', 'week' or 'month'", "literal_error"));
      const date = queryDate(rd, errors, "date");
      const limit = rd.int("limit", { def: 20, min: 1, max: 100 });
      const offset = rd.int("offset", { def: 0, min: 0 });
      try {
        rd.done();
      } catch (e) {
        throw unprocessable([...errors, ...((e as ApiError).detail as FieldError[])]);
      }
      if (errors.length) throw unprocessable(errors);
      const { start, end } = periodBounds(period, date ?? istBounds(Date.now()).today);
      const inPeriod = ctx.db.stock.filter((e) => e.entry_date >= start && e.entry_date <= end).sort(byDateThenId);
      ctx.setTotal(inPeriod.length);
      // Totals cover the whole period; only `entries` is paged.
      return {
        from: start,
        to: end,
        total_items: sum(inPeriod, (e) => e.quantity),
        total_value: fromCents(sum(inPeriod, (e) => e.quantity * cents(e.unit_cost))),
        entries: inPeriod.slice(offset, offset + limit),
      };
    },
    { roles: STAFF },
  );

  r.register(
    "POST",
    "/api/admin/stock",
    ({ db, body, user }): StockEntry => {
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      let date: string | undefined;
      if (b.entry_date === undefined) errors.push(missing("entry_date"));
      else date = entryDate(b.entry_date, errors);
      let item: string | undefined;
      if (b.item_name === undefined) errors.push(missing("item_name"));
      else item = str(b, "item_name", 200, errors, 1);
      let qty: number | undefined;
      if (b.quantity === undefined) errors.push(missing("quantity"));
      else qty = quantity(b.quantity, errors);
      const pid = b.product_id === undefined ? null : productId(b.product_id, errors);
      const cost = b.unit_cost === undefined ? "0.00" : money("unit_cost", b.unit_cost, errors);
      const supplier = b.supplier === undefined ? "" : str(b, "supplier", 200, errors, 0);
      const note = b.note === undefined ? "" : typeof b.note === "string" ? b.note : (errors.push(wrongType("note", "string")), "");
      if (errors.length) throw unprocessable(errors);
      checkDate(date as string);
      checkProduct(db, pid);
      const e: StockEntry = {
        id: nextId(db, "stock"),
        entry_date: date as string,
        item_name: item as string,
        product_id: pid ?? null,
        quantity: qty as number,
        unit_cost: cost as string,
        supplier: supplier as string,
        note,
        created_by: user?.id ?? null,
        created_at: new Date().toISOString(),
      };
      db.stock.push(e);
      return e;
    },
    { roles: STAFF },
  );

  r.register(
    "PATCH",
    "/api/admin/stock/:id",
    ({ db, params, body }): StockEntry => {
      const b = bodyObject(body);
      const e = find(db, params.id);
      const errors: FieldError[] = [];
      // Like the backend, null means "leave unchanged" (except product_id, where null unlinks).
      const given = (k: string) => b[k] !== undefined && b[k] !== null;
      const upd: Partial<StockEntry> = {};
      if (given("entry_date")) upd.entry_date = entryDate(b.entry_date, errors);
      if (given("item_name")) upd.item_name = str(b, "item_name", 200, errors, 1);
      if (given("quantity")) upd.quantity = quantity(b.quantity, errors);
      if (given("unit_cost")) upd.unit_cost = money("unit_cost", b.unit_cost, errors);
      if (given("supplier")) upd.supplier = str(b, "supplier", 200, errors, 0);
      if (given("note")) {
        if (typeof b.note === "string") upd.note = b.note;
        else errors.push(wrongType("note", "string"));
      }
      if (b.product_id !== undefined) upd.product_id = productId(b.product_id, errors);
      if (errors.length) throw unprocessable(errors);
      if (upd.entry_date) checkDate(upd.entry_date);
      if (upd.product_id != null) checkProduct(db, upd.product_id);
      for (const [k, v] of Object.entries(upd)) if (v !== undefined) (e as unknown as Record<string, unknown>)[k] = v;
      return e;
    },
    { roles: ADMIN },
  );

  r.register(
    "DELETE",
    "/api/admin/stock/:id",
    ({ db, params }) => {
      const e = find(db, params.id);
      db.stock.splice(db.stock.indexOf(e), 1);
      return null;
    },
    { roles: ADMIN },
  );
}

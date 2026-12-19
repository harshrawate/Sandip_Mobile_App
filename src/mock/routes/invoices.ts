import type { Invoice, InvoiceItem, InvoiceSummary } from "../../api/types";
import { ApiError } from "../../lib/errors";
import { computeTotals, fromPaise, toPaise } from "../../lib/invoiceMath";
import { istBounds } from "../clock";
import { nextId, type Db } from "../db";
import { buildInvoicePdf, pdfUri } from "../pdf";
import { ADMIN, STAFF, fileResult, type Router } from "../router";
import { QueryReader, bodyObject, fieldError, missing, unprocessable, wrongType, type FieldError } from "../validation";
import { addDues } from "./customers";
import { money } from "./products";

const DAY_MS = 86_400_000;
const MAX_PAISE = 999_999_999_999n; // 9,999,999,999.99: what NUMERIC(12,2) holds
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const contains = (hay: string, needle: string): boolean => hay.toLowerCase().includes(needle.toLowerCase());

/** Strict YYYY-MM-DD (real calendar date) to a UTC-midnight timestamp, or null. */
function dayMs(s: string): number | null {
  if (!DATE_RE.test(s)) return null;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s ? null : t;
}

const badDate = (loc: (string | number)[]): FieldError =>
  fieldError(loc, "Input should be a valid date or datetime, invalid character in year", "date_from_datetime_parsing");

function queryDate(rd: QueryReader, errors: FieldError[], name: string): string | undefined {
  const v = rd.str(name);
  if (v === undefined) return undefined;
  if (dayMs(v) === null) {
    errors.push(badDate(["query", name]));
    return undefined;
  }
  return v;
}

function invoiceId(raw: string): number {
  if (!/^\d+$/.test(raw)) throw unprocessable([fieldError(["path", "invoice_id"], "Input should be a valid integer, unable to parse string as an integer", "int_parsing")]);
  return Number(raw);
}

function find(db: Db, raw: string): Invoice {
  const id = invoiceId(raw);
  const inv = db.invoices.find((x) => x.id === id);
  if (!inv) throw new ApiError(404, "Invoice not found");
  return inv;
}

/** The invoice as the API shows it: customer name, phone and address are read live, like the backend's join. */
function detail(db: Db, inv: Invoice): Invoice {
  const c = db.customers.find((x) => x.id === inv.customer_id);
  return c ? { ...inv, customer_name: c.name, customer_phone: c.phone, customer_address: c.address } : inv;
}

function summary(db: Db, inv: Invoice): InvoiceSummary {
  const { items: _items, customer_address: _address, ...rest } = detail(db, inv);
  return rest;
}

/** Runs `check` and re-roots its error locations under `prefix` (money() reports `["body", field]`). */
function nested(errors: FieldError[], prefix: (string | number)[], check: (sink: FieldError[]) => void): void {
  const sink: FieldError[] = [];
  check(sink);
  for (const e of sink) errors.push({ ...e, loc: [...prefix, ...e.loc.slice(1)] });
}

interface ItemIn {
  description: string;
  quantity: number;
  unit_price: string;
  tax_rate: string;
}

function parseItem(raw: unknown, index: number, errors: FieldError[]): ItemIn | undefined {
  const at = ["body", "items", index];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push(fieldError(at, "Input should be a valid dictionary or object to extract fields from", "model_attributes_type"));
    return undefined;
  }
  const b = raw as Record<string, unknown>;
  const before = errors.length;
  let description = "";
  if (b.description === undefined) errors.push(fieldError([...at, "description"], "Field required", "missing"));
  else if (typeof b.description !== "string") errors.push(fieldError([...at, "description"], "Input should be a valid string", "string_type"));
  else {
    description = b.description.trim();
    if (description.length < 1) errors.push(fieldError([...at, "description"], "String should have at least 1 character", "string_too_short"));
    else if (description.length > 200) errors.push(fieldError([...at, "description"], "String should have at most 200 characters", "string_too_long"));
  }
  let quantity = 0;
  if (b.quantity === undefined) errors.push(fieldError([...at, "quantity"], "Field required", "missing"));
  else if (typeof b.quantity !== "number" || !Number.isInteger(b.quantity)) errors.push(fieldError([...at, "quantity"], "Input should be a valid integer", "int_type"));
  else if (b.quantity <= 0) errors.push(fieldError([...at, "quantity"], "Input should be greater than 0", "greater_than"));
  else if (b.quantity > 100_000) errors.push(fieldError([...at, "quantity"], "Input should be less than or equal to 100000", "less_than_equal"));
  else quantity = b.quantity;
  let unit: string | undefined;
  if (b.unit_price === undefined) errors.push(fieldError([...at, "unit_price"], "Field required", "missing"));
  else nested(errors, at, (s) => void (unit = money("unit_price", b.unit_price, s)));
  let rate = "0.00";
  if (b.tax_rate !== undefined) {
    let r: string | undefined;
    nested(errors, at, (s) => void (r = money("tax_rate", b.tax_rate, s)));
    if (r !== undefined) {
      if (Number(r) > 100) errors.push(fieldError([...at, "tax_rate"], "Input should be less than or equal to 100", "less_than_equal"));
      else rate = r;
    }
  }
  return errors.length > before ? undefined : { description, quantity, unit_price: unit as string, tax_rate: rate };
}

/** Mirrors backend/app/routers/invoices.py (+ invoice_math.py). Create and read are staff; cancel is admin only. */
export function registerInvoiceRoutes(r: Router): void {
  r.register(
    "GET",
    "/api/admin/invoices",
    (ctx) => {
      const rd = new QueryReader(ctx.query);
      const errors: FieldError[] = [];
      const customer = rd.int("customer_id", { def: -1 });
      const rawStatus = rd.str("status");
      let status: string | undefined;
      if (rawStatus !== undefined) {
        if (rawStatus === "active" || rawStatus === "cancelled") status = rawStatus;
        else errors.push(fieldError(["query", "status"], "Input should be 'active' or 'cancelled'", "enum"));
      }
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
      const rows = ctx.db.invoices
        .map((i) => summary(ctx.db, i))
        .filter(
          (i) =>
            (customer === -1 || i.customer_id === customer) &&
            (!status || i.status === status) &&
            (!from || i.date >= from) &&
            (!to || i.date <= to) &&
            (!q || contains(i.number, q) || contains(i.customer_name, q)),
        )
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
      ctx.setTotal(rows.length);
      return rows.slice(offset, offset + limit);
    },
    { roles: STAFF },
  );

  r.register(
    "POST",
    "/api/admin/invoices",
    ({ db, body, user }): Invoice => {
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      let customerId = 0;
      if (b.customer_id === undefined) errors.push(missing("customer_id"));
      else if (typeof b.customer_id !== "number" || !Number.isInteger(b.customer_id)) errors.push(wrongType("customer_id", "integer"));
      else customerId = b.customer_id;
      let date: string | undefined;
      if (b.date !== undefined && b.date !== null) {
        if (typeof b.date === "string" && dayMs(b.date) !== null) date = b.date;
        else errors.push(badDate(["body", "date"]));
      }
      const items: ItemIn[] = [];
      if (b.items === undefined) errors.push(missing("items"));
      else if (!Array.isArray(b.items)) errors.push(wrongType("items", "list"));
      else if (b.items.length < 1) errors.push(fieldError(["body", "items"], "List should have at least 1 item after validation, not 0", "too_short"));
      else if (b.items.length > 100) errors.push(fieldError(["body", "items"], "List should have at most 100 items after validation, not " + b.items.length, "too_long"));
      else {
        b.items.forEach((raw, i) => {
          const it = parseItem(raw, i, errors);
          if (it) items.push(it);
        });
      }
      const discount = b.discount === undefined ? "0.00" : money("discount", b.discount, errors);
      const paid = b.amount_paid === undefined ? "0.00" : money("amount_paid", b.amount_paid, errors);
      let addToDues = false;
      if (b.add_remainder_to_dues !== undefined) {
        if (typeof b.add_remainder_to_dues === "boolean") addToDues = b.add_remainder_to_dues;
        else errors.push(wrongType("add_remainder_to_dues", "boolean"));
      }
      if (errors.length) throw unprocessable(errors);

      const today = istBounds(Date.now()).today;
      const day = date ?? today;
      if ((dayMs(day) as number) > (dayMs(today) as number) + DAY_MS) throw new ApiError(422, "Date is too far in the future");

      const discountP = toPaise(discount as string) as bigint;
      const paidP = toPaise(paid as string) as bigint;
      const t = computeTotals(
        items.map((it) => ({ quantity: it.quantity, unitPaise: toPaise(it.unit_price) as bigint, rateHundredths: toPaise(it.tax_rate) as bigint })),
        discountP,
      );
      if (discountP > t.subtotal + t.tax) throw new ApiError(422, "Discount is more than the invoice amount");
      if (t.subtotal + t.tax > MAX_PAISE) throw new ApiError(422, "Invoice amount is too large");
      if (paidP > t.total) throw new ApiError(422, "Amount paid is more than the total");

      const remainder = t.total - paidP;
      const duesAdded = addToDues && remainder > 0n ? remainder : 0n;
      const customer = db.customers.find((c) => c.id === customerId);
      if (!customer) throw new ApiError(404, "Customer not found");
      if (duesAdded > 0n) {
        if ((toPaise(customer.dues) as bigint) + duesAdded > MAX_PAISE) throw new ApiError(422, "Customer dues would be too large");
        addDues(db, customerId, Number(duesAdded) / 100);
      }
      const id = nextId(db, "invoices");
      const lineSubs = items.map((it) => BigInt(it.quantity) * (toPaise(it.unit_price) as bigint));
      const inv: Invoice = {
        id,
        number: `INV-${String(id).padStart(4, "0")}`,
        customer_id: customer.id,
        customer_name: customer.name,
        customer_phone: customer.phone,
        customer_address: customer.address,
        date: day,
        subtotal: fromPaise(t.subtotal),
        discount: fromPaise(discountP),
        tax_total: fromPaise(t.tax),
        total: fromPaise(t.total),
        amount_paid: fromPaise(paidP),
        add_remainder_to_dues: addToDues,
        dues_added: fromPaise(duesAdded),
        status: "active",
        created_by: user?.id ?? null,
        created_at: new Date().toISOString(),
        cancelled_at: null,
        items: items.map(
          (it, pos): InvoiceItem => ({
            id: nextId(db, "invoice_items"),
            description: it.description,
            quantity: it.quantity,
            unit_price: it.unit_price,
            tax_rate: it.tax_rate,
            line_subtotal: fromPaise(lineSubs[pos]),
            line_tax: fromPaise(t.lineTax[pos]),
            position: pos,
          }),
        ),
      };
      db.invoices.push(inv);
      return detail(db, inv);
    },
    { roles: STAFF },
  );

  r.register("GET", "/api/admin/invoices/:id", ({ db, params }): Invoice => detail(db, find(db, params.id)), { roles: STAFF });

  r.register(
    "GET",
    "/api/admin/invoices/:id/pdf",
    ({ db, params }) => {
      const inv = detail(db, find(db, params.id));
      const shop = { name: db.profile.shop_name, address: db.profile.address, phone: db.profile.phone, gstin: db.shopGstin };
      return fileResult(pdfUri(buildInvoicePdf(inv, shop), `${inv.number}.pdf`), `${inv.number}.pdf`);
    },
    { roles: STAFF },
  );

  r.register(
    "POST",
    "/api/admin/invoices/:id/cancel",
    ({ db, params }): Invoice => {
      const inv = find(db, params.id);
      if (inv.status === "cancelled") throw new ApiError(409, "Invoice is already cancelled");
      if (Number(inv.dues_added) > 0) addDues(db, inv.customer_id, -Number(inv.dues_added)); // clamped at 0
      inv.status = "cancelled";
      inv.cancelled_at = new Date().toISOString();
      return detail(db, inv);
    },
    { roles: ADMIN },
  );
}

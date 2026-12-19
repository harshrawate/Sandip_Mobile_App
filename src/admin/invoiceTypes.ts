import type { Invoice } from "../api/types";
import { computeTotals, fromPaise, toPaise } from "../lib/invoiceMath";
import { isIsoDate, isMoney } from "../lib/validators";

export type { Invoice, InvoiceItem, InvoiceSummary } from "../api/types";

/** GST rates offered in the form. */
export const GST_RATES = ["0", "5", "12", "18", "28"] as const;
export const MAX_QTY = 100_000;
/** 9,999,999,999.99: the largest amount the backend stores. */
export const MAX_PAISE = 999_999_999_999n;
export const MAX_ITEMS = 100;

export interface Row {
  key: number;
  description: string;
  quantity: string;
  unit_price: string;
  gst: string;
  /** Price was filled from a catalog product (it may already include GST). */
  fromProduct?: boolean;
}

export const newRow = (key: number): Row => ({ key, description: "", quantity: "1", unit_price: "", gst: "0" });
export const isBlank = (r: Row): boolean => !r.description.trim() && !r.unit_price.trim();
/** Whole number 1..100000; the length check keeps absurd input from ever reaching Number(). */
export const qtyOk = (v: string): boolean => /^\d+$/.test(v) && v.length <= 6 && Number(v) > 0 && Number(v) <= MAX_QTY;

/** YYYY-MM-DD -> 19 Dec 2026 without going through a UTC Date. */
export function showDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1];
  return `${d} ${mon} ${y}`;
}

/** Unpaid part of an invoice, never negative. */
export function balanceDue(total: string, paid: string): string {
  const d = (toPaise(total) ?? 0n) - (toPaise(paid) ?? 0n);
  return fromPaise(d > 0n ? d : 0n);
}

export interface FormTotals {
  subtotal: bigint;
  tax: bigint;
  discount: bigint;
  /** Total clamped at 0. */
  total: bigint;
  paid: bigint;
  balance: bigint;
  overDiscount: boolean;
}

/** Live totals for the form. Rows that are blank or not valid yet are left out, so this never throws. */
export function formTotals(rows: Row[], discountText: string, paidText: string): FormTotals {
  const valid = rows.filter((r) => !isBlank(r) && toPaise(r.unit_price) !== null && qtyOk(r.quantity));
  const t = computeTotals(
    valid.map((r) => ({ quantity: Number(r.quantity), unitPaise: toPaise(r.unit_price) as bigint, rateHundredths: BigInt(r.gst) * 100n })),
    0n,
  );
  const discount = toPaise(discountText.trim() || "0") ?? 0n;
  const raw = t.subtotal + t.tax - discount;
  const total = raw < 0n ? 0n : raw;
  const paid = toPaise(paidText.trim() || "0") ?? 0n;
  return { subtotal: t.subtotal, tax: t.tax, discount, total, paid, balance: total > paid ? total - paid : 0n, overDiscount: raw < 0n };
}

export interface FormInput {
  customerId: number | null;
  date: string;
  rows: Row[];
  discount: string;
  paid: string;
  addToDues: boolean;
}

/** Same checks as the backend (customer, date, items, amounts); returns the first problem in plain words, or "". */
export function validateInvoice(f: FormInput): string {
  if (f.customerId === null) return "Choose a customer.";
  if (!isIsoDate(f.date.trim())) return "Enter a real date like 2026-12-19.";
  const used = f.rows.filter((r) => !isBlank(r));
  if (used.length === 0) return "Add at least one item.";
  if (used.length > MAX_ITEMS) return `An invoice can have at most ${MAX_ITEMS} items.`;
  for (const [i, r] of used.entries()) {
    const n = i + 1;
    if (!r.description.trim()) return `Item ${n}: enter a description.`;
    if (r.description.trim().length > 200) return `Item ${n}: description can be at most 200 characters.`;
    if (!qtyOk(r.quantity)) return `Item ${n}: quantity must be a whole number from 1 to ${MAX_QTY}.`;
    const price = toPaise(r.unit_price);
    if (price === null) return `Item ${n}: price must be a plain amount like 500 or 500.50 (no ₹, commas or spaces).`;
    if (price > MAX_PAISE) return `Item ${n}: price is too large.`;
  }
  const t = formTotals(f.rows, f.discount, f.paid);
  if (t.subtotal + t.tax > MAX_PAISE) return "The invoice amount is too large.";
  if (f.discount.trim() && !isMoney(f.discount)) return "Discount must be a plain amount like 50 or 50.50.";
  if (f.paid.trim() && !isMoney(f.paid)) return "Amount paid must be a plain amount like 500 or 500.50.";
  if (t.discount > t.subtotal + t.tax) return "Discount cannot be more than the subtotal plus GST.";
  if (t.paid > t.total) return "Amount paid cannot be more than the total.";
  return "";
}

/** Request body of POST /api/admin/invoices (call only after `validateInvoice` returned ""). */
export function invoiceBody(f: FormInput) {
  return {
    customer_id: f.customerId as number,
    date: f.date.trim(),
    items: f.rows
      .filter((r) => !isBlank(r))
      .map((r) => ({ description: r.description.trim(), quantity: Number(r.quantity), unit_price: r.unit_price.trim(), tax_rate: r.gst })),
    discount: f.discount.trim() || "0",
    amount_paid: f.paid.trim() || "0",
    add_remainder_to_dues: f.addToDues,
  };
}

export const isCancelled = (inv: Pick<Invoice, "status">): boolean => inv.status === "cancelled";

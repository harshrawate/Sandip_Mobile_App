import { balanceDue, formTotals, invoiceBody, newRow, validateInvoice, type FormInput, type Row } from "./invoiceTypes";
import { fromPaise } from "../lib/invoiceMath";

const row = (over: Partial<Row> = {}): Row => ({ ...newRow(1), description: "Charger", unit_price: "500", ...over });
const form = (over: Partial<FormInput> = {}): FormInput => ({ customerId: 1, date: "2026-12-19", rows: [row()], discount: "", paid: "", addToDues: false, ...over });

describe("invoice form logic", () => {
  it("totals match the backend: 2 x 500 at 18% is 1180.00", () => {
    const t = formTotals([row({ quantity: "2", gst: "18" })], "", "");
    expect([t.subtotal, t.tax, t.total].map(fromPaise)).toEqual(["1000.00", "180.00", "1180.00"]);
  });

  it("rounds tax per line, half up", () => {
    const t = formTotals([row({ unit_price: "0.05", gst: "28" }), row({ key: 2, unit_price: "0.05", gst: "28" })], "", "");
    expect(fromPaise(t.tax)).toBe("0.02"); // 0.014 -> 0.01 per line
    expect(fromPaise(formTotals([row({ unit_price: "0.50", gst: "5" })], "", "").tax)).toBe("0.03"); // 0.025 -> 0.03
  });

  it("clamps the total at 0 and flags an over-discount", () => {
    const t = formTotals([row()], "600", "");
    expect(t.overDiscount).toBe(true);
    expect(t.total).toBe(0n);
    expect(validateInvoice(form({ discount: "600" }))).toMatch(/Discount cannot be more/);
  });

  it("ignores half-typed rows instead of throwing", () => {
    expect(formTotals([row({ unit_price: "1." }), row({ key: 2, quantity: "x" })], "abc", "").total).toBe(0n);
  });

  it.each([
    ["₹500", { unit_price: "₹500" }, /price must be a plain amount/],
    ["1,000", { unit_price: "1,000" }, /price must be a plain amount/],
    ["1.234", { unit_price: "1.234" }, /price must be a plain amount/],
    ["400-digit quantity", { quantity: "9".repeat(400) }, /quantity must be a whole number from 1 to 100000/],
    ["quantity 100001", { quantity: "100001" }, /quantity must be a whole number from 1 to 100000/],
    ["quantity 0", { quantity: "0" }, /quantity must be/],
    ["400-digit price", { unit_price: "9".repeat(400) }, /price is too large/],
  ])("gives a readable error for %s and never throws", (_n, over, msg) => {
    expect(validateInvoice(form({ rows: [row(over)] }))).toMatch(msg);
    expect(() => formTotals([row(over)], "", "")).not.toThrow();
  });

  it("blocks no customer, no items, bad date, paid above total, amounts over the cap", () => {
    expect(validateInvoice(form({ customerId: null }))).toBe("Choose a customer.");
    expect(validateInvoice(form({ rows: [newRow(1)] }))).toBe("Add at least one item.");
    expect(validateInvoice(form({ date: "19-12-2026" }))).toMatch(/real date/);
    expect(validateInvoice(form({ paid: "501" }))).toBe("Amount paid cannot be more than the total.");
    expect(validateInvoice(form({ paid: "500" }))).toBe("");
    expect(validateInvoice(form({ rows: [row({ unit_price: "9999999999.99", quantity: "2" })] }))).toBe("The invoice amount is too large.");
    expect(validateInvoice(form({ discount: "5,0" }))).toMatch(/Discount must be/);
  });

  it("builds the request body from the used rows", () => {
    const f = form({ rows: [row({ quantity: "2", gst: "18", description: " Charger " }), newRow(2)], discount: "10", paid: "100", addToDues: true });
    expect(invoiceBody(f)).toEqual({
      customer_id: 1,
      date: "2026-12-19",
      items: [{ description: "Charger", quantity: 2, unit_price: "500", tax_rate: "18" }],
      discount: "10",
      amount_paid: "100",
      add_remainder_to_dues: true,
    });
  });

  it("balance due never goes negative", () => {
    expect(balanceDue("100.00", "30.00")).toBe("70.00");
    expect(balanceDue("100.00", "130.00")).toBe("0.00");
  });
});

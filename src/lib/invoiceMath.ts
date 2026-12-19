// Exact invoice math in integer paise (BigInt). Mirrors backend/app/invoice_math.py compute().
import { isMoney } from "./validators";

export { isMoney };

const MONEY = /^\d+(\.\d{1,2})?$/;

/** "12.5" -> 1250n. Returns null when not a valid amount with at most 2 decimals. */
export function toPaise(v: string): bigint | null {
  const s = v.trim();
  if (!MONEY.test(s)) return null;
  const [w, f = ""] = s.split(".");
  return BigInt(w) * 100n + BigInt(f.padEnd(2, "0"));
}

/** 118000n -> "1180.00" */
export function fromPaise(p: bigint): string {
  const neg = p < 0n;
  const a = neg ? -p : p;
  return `${neg ? "-" : ""}${a / 100n}.${String(a % 100n).padStart(2, "0")}`;
}

/** Round-half-up division for non-negative integers. */
function divHalfUp(n: bigint, d: bigint): bigint {
  return (2n * n + d) / (2n * d);
}

export interface LineIn {
  quantity: number;
  unitPaise: bigint;
  rateHundredths: bigint; // tax percent * 100, e.g. 18% -> 1800n
}

export interface Totals {
  subtotal: bigint;
  tax: bigint;
  total: bigint; // may be negative if the discount is too big; callers validate
  lineTax: bigint[];
}

export function computeTotals(lines: LineIn[], discount: bigint): Totals {
  let subtotal = 0n;
  let tax = 0n;
  const lineTax: bigint[] = [];
  for (const l of lines) {
    const sub = BigInt(l.quantity) * l.unitPaise;
    const t = divHalfUp(sub * l.rateHundredths, 10000n); // per-line rounding, like the backend
    subtotal += sub;
    tax += t;
    lineTax.push(t);
  }
  return { subtotal, tax, total: subtotal + tax - discount, lineTax };
}

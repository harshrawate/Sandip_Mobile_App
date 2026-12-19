const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

/** Format a Decimal string (e.g. "12999.00") as INR for display only. */
export function formatINR(value: string | number, digits = 0): string {
  if (digits === 0) return inr.format(Number(value));
  const f = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: digits, maximumFractionDigits: digits });
  return f.format(Number(value));
}

/** Whole-number discount percentage, or 0 when there is no real discount. */
export function discountPercent(price: string, mrp: string | null): number {
  if (mrp === null) return 0;
  const p = Number(price);
  const m = Number(mrp);
  if (!(m > p) || m <= 0) return 0;
  return Math.round(((m - p) / m) * 100);
}

/**
 * Mirrors backend/app/phone.py normalize_phone. Returns the 10-digit number
 * or null when invalid. ASCII digits only.
 */
export function normalizePhone(input: string): string | null {
  let s = (input ?? "").replace(/[\s\-()]/g, "");
  if (s.startsWith("+")) {
    s = s.slice(1);
    if (!s.startsWith("91")) return null;
    s = s.slice(2);
  } else if (s.startsWith("00")) {
    s = s.slice(2);
    if (!s.startsWith("91")) return null;
    s = s.slice(2);
  } else if (s.startsWith("91") && s.length === 12) {
    s = s.slice(2);
  } else if (s.startsWith("0")) {
    s = s.slice(1);
  }
  return /^[6-9][0-9]{9}$/.test(s) ? s : null;
}

/** Today's calendar date in India, as YYYY-MM-DD. */
export function todayIST(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

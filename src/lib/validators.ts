export const MONEY = /^\d+(\.\d{1,2})?$/;

/** True for a plain amount with at most 2 decimals (ASCII digits only; no symbols, commas or spaces inside). */
export const isMoney = (v: string): boolean => MONEY.test(v.trim());

/** True for a real calendar date written YYYY-MM-DD. */
export function isIsoDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

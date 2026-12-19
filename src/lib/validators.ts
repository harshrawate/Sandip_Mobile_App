const MONEY = /^\d+(\.\d{1,2})?$/;

/** True for a plain amount with at most 2 decimals (ASCII digits only; no symbols, commas or spaces inside). */
export const isMoney = (v: string): boolean => MONEY.test(v.trim());

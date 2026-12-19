/** India has no DST, so IST is a fixed +05:30 offset (same as the backend). */
export const IST_OFFSET_MS = 5.5 * 3_600_000;

export interface IstBounds {
  /** Start of the IST day containing `nowMs`, as a UTC instant (ms). */
  dayStartMs: number;
  /** IST calendar date, YYYY-MM-DD. */
  today: string;
  /** IST month, YYYY-MM; a plain date string starts with it when it is in this month. */
  month: string;
}

export function istBounds(nowMs: number): IstBounds {
  const shifted = nowMs + IST_OFFSET_MS;
  const dayStartMs = Math.floor(shifted / 86_400_000) * 86_400_000 - IST_OFFSET_MS;
  const today = new Date(shifted).toISOString().slice(0, 10);
  return { dayStartMs, today, month: today.slice(0, 7) };
}

/** Last day of the month before the IST month of `nowMs`, YYYY-MM-DD. */
export function lastMonthEnd(nowMs: number): string {
  const [y, m] = istBounds(nowMs).month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
}

import type { DashboardStats } from "../../api/types";
import { istBounds } from "../clock";
import { STAFF, type Router } from "../router";

/** Decimal string to integer hundredths, so sums never pick up float error. */
const cents = (v: string | number): number => Math.round(Number(v) * 100);
const money = (c: number): string => (c / 100).toFixed(2);

/** Mirrors backend/app/routers/dashboard.py (IST day/month, active invoices only). */
export function registerDashboardRoutes(r: Router): void {
  r.register(
    "GET",
    "/api/admin/dashboard",
    ({ db }): DashboardStats => {
      const { dayStartMs, month } = istBounds(Date.now());
      const latest = [...db.bookings].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id)).slice(0, 5);
      return {
        new_bookings_today: db.bookings.filter((b) => Date.parse(b.created_at) >= dayStartMs).length,
        bookings_waiting: db.bookings.filter((b) => b.status === "new").length,
        total_dues: money(db.customers.reduce((n, c) => n + cents(c.dues), 0)),
        stock_in_this_month: money(db.stock.filter((e) => e.entry_date.startsWith(month)).reduce((n, e) => n + Math.round(e.quantity * cents(e.unit_cost)), 0)),
        invoices_this_month: money(db.invoices.filter((i) => i.status === "active" && i.date.startsWith(month)).reduce((n, i) => n + cents(i.total), 0)),
        latest_bookings: latest.map((b) => ({ id: b.id, name: b.name, phone: b.phone, product_name: b.product_name, status: b.status, created_at: b.created_at })),
      };
    },
    { roles: STAFF },
  );
}

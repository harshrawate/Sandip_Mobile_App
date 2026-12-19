import { MockClient } from "./MockClient";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens, StockEntry, StockReport } from "../api/types";
import { DEMO_ADMIN, DEMO_STAFF } from "./seed";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

beforeEach(() => __resetTokensForTests());
afterEach(() => jest.restoreAllMocks());

async function signedIn(creds = DEMO_STAFF) {
  const api = new MockClient({ latencyMs: 0 });
  await saveTokens(await api.post<AuthTokens>("/api/auth/login", creds));
  return api;
}
const at = (iso: string) => jest.spyOn(Date, "now").mockReturnValue(Date.parse(iso));
const add = (api: MockClient, entry_date: string, item_name = "Item", quantity = 1, unit_cost = "10") =>
  api.post<StockEntry>("/api/admin/stock", { entry_date, item_name, quantity, unit_cost });

describe("mock admin stock", () => {
  it("needs sign-in", async () => {
    const anon = new MockClient({ latencyMs: 0 });
    await expect(anon.get("/api/admin/stock")).rejects.toMatchObject({ status: 401 });
    await expect(anon.get("/api/admin/stock/report", { period: "day" })).rejects.toMatchObject({ status: 401 });
  });

  it("lists newest date first, filters by dates and q, and pages", async () => {
    const api = await signedIn();
    const all = await api.getPage<StockEntry>("/api/admin/stock", {});
    expect(all.items.map((e) => e.id)).toEqual([2, 1, 3]); // same date: higher id first, older month last
    expect((await api.getPage<StockEntry>("/api/admin/stock", { q: "AIRDOPES" })).items.map((e) => e.id)).toEqual([2]);
    expect((await api.getPage<StockEntry>("/api/admin/stock", { q: "demo supplier" })).total).toBe(3);
    const only = await api.getPage<StockEntry>("/api/admin/stock", { date_from: all.items[0].entry_date, date_to: all.items[0].entry_date });
    expect(only.total).toBe(2);
    const p2 = await api.getPage<StockEntry>("/api/admin/stock", { limit: 1, offset: 1 });
    expect(p2.items.map((e) => e.id)).toEqual([1]);
    expect(p2.total).toBe(3);
    await expect(api.getPage("/api/admin/stock", { date_from: "nope" })).rejects.toMatchObject({ status: 422 });
  });

  it("creates with defaults and trims text", async () => {
    const api = await signedIn();
    const e = await api.post<StockEntry>("/api/admin/stock", { entry_date: "2026-12-18", item_name: "  Cable  ", quantity: 4, supplier: " Acme " });
    expect(e).toMatchObject({ item_name: "Cable", unit_cost: "0.00", supplier: "Acme", note: "", product_id: null, quantity: 4 });
    expect(e.created_by).toBeTruthy();
  });

  it("validates like the backend", async () => {
    const api = await signedIn();
    at("2026-12-19T06:00:00Z");
    const bad = (over: object) => api.post("/api/admin/stock", { entry_date: "2026-12-19", item_name: "X", quantity: 1, ...over });
    await expect(bad({ quantity: 0 })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ quantity: 1_000_001 })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ quantity: 1.5 })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ item_name: "   " })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ item_name: "x".repeat(201) })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ unit_cost: "-1" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ unit_cost: "1.234" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ entry_date: "19-12-2026" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ entry_date: "2026-12-22" })).rejects.toMatchObject({ status: 422, message: "Date is too far in the future" });
    await expect(bad({ entry_date: "2026-12-20" })).resolves.toBeTruthy(); // one day ahead is fine
    await expect(bad({ product_id: 99999 })).rejects.toMatchObject({ status: 422, message: "Product not found" });
    await expect(api.post("/api/admin/stock", { item_name: "X", quantity: 1 })).rejects.toMatchObject({ status: 422 });
  });

  it("links an existing product", async () => {
    const api = await signedIn();
    const p = api.db.products[0];
    const e = await api.post<StockEntry>("/api/admin/stock", { entry_date: "2026-12-18", item_name: p.name, quantity: 1, product_id: p.id });
    expect(e.product_id).toBe(p.id);
  });

  it("only admin edits and deletes (employee gets 403)", async () => {
    const staff = await signedIn();
    await expect(staff.patch("/api/admin/stock/1", { note: "x" })).rejects.toMatchObject({ status: 403 });
    await expect(staff.del("/api/admin/stock/1")).rejects.toMatchObject({ status: 403 });
    const admin = await signedIn(DEMO_ADMIN);
    const patched = await admin.patch<StockEntry>("/api/admin/stock/1", { note: "hi", quantity: 7, unit_cost: "3.5" });
    expect(patched).toMatchObject({ note: "hi", quantity: 7, unit_cost: "3.50", item_name: "Mi 20W Fast Charger" });
    expect((await admin.patch<StockEntry>("/api/admin/stock/1", { supplier: null })).supplier).toBe("Demo Supplier"); // null = unchanged
    const p = admin.db.products[0];
    expect((await admin.patch<StockEntry>("/api/admin/stock/1", { product_id: p.id })).product_id).toBe(p.id);
    expect((await admin.patch<StockEntry>("/api/admin/stock/1", { product_id: null })).product_id).toBeNull(); // null unlinks
    await expect(admin.patch("/api/admin/stock/1", { quantity: 0 })).rejects.toMatchObject({ status: 422 });
    await expect(admin.patch("/api/admin/stock/999", { note: "x" })).rejects.toMatchObject({ status: 404 });
    await admin.del("/api/admin/stock/1");
    expect(admin.db.stock.some((e) => e.id === 1)).toBe(false);
    await expect(admin.del("/api/admin/stock/1")).rejects.toMatchObject({ status: 404 });
  });

  it("report: day, month and bad period", async () => {
    const api = await signedIn();
    at("2026-12-19T06:00:00Z");
    api.db.stock.length = 0; // seeded rows are dated by the real clock
    await add(api, "2026-12-19", "A", 2, "10.50");
    await add(api, "2026-12-01", "B", 3, "100");
    await add(api, "2026-11-30", "C", 9, "9");
    const day = await api.getWithTotal<StockReport>("/api/admin/stock/report", { period: "day", date: "2026-12-19" });
    expect(day.data).toMatchObject({ from: "2026-12-19", to: "2026-12-19", total_items: 2, total_value: "21.00" });
    const month = await api.getWithTotal<StockReport>("/api/admin/stock/report", { period: "month", date: "2026-12-10" });
    expect(month.data).toMatchObject({ from: "2026-12-01", to: "2026-12-31", total_items: 2 + 3, total_value: "321.00" });
    // no date: today in IST
    expect((await api.get<StockReport>("/api/admin/stock/report", { period: "day" })).from).toBe("2026-12-19");
    await expect(api.get("/api/admin/stock/report", { period: "year" })).rejects.toMatchObject({ status: 422 });
    await expect(api.get("/api/admin/stock/report")).rejects.toMatchObject({ status: 422 });
  });

  it("report totals cover the whole period, not just the first page", async () => {
    const api = await signedIn();
    at("2026-12-19T06:00:00Z");
    api.db.stock.length = 0;
    for (let i = 0; i < 25; i++) await add(api, "2026-12-15", `Bulk ${i}`, 2, "1.10");
    const first = await api.getWithTotal<StockReport>("/api/admin/stock/report", { period: "week", date: "2026-12-15", limit: 10, offset: 0 });
    expect(first.data.entries).toHaveLength(10);
    expect(first.total).toBe(25);
    expect(first.data).toMatchObject({ total_items: 50, total_value: "55.00" });
    const last = await api.getWithTotal<StockReport>("/api/admin/stock/report", { period: "week", date: "2026-12-15", limit: 10, offset: 20 });
    expect(last.data.entries).toHaveLength(5);
    expect(last.data.total_value).toBe("55.00");
  });

  it("week is Monday to Sunday in IST around the Sunday 23:30 boundary", async () => {
    const api = await signedIn();
    at("2026-12-20T18:00:00Z"); // Sunday 23:30 IST
    const sun = await api.get<StockReport>("/api/admin/stock/report", { period: "week" });
    expect([sun.from, sun.to]).toEqual(["2026-12-14", "2026-12-20"]);
    jest.restoreAllMocks();
    at("2026-12-20T19:00:00Z"); // Monday 00:30 IST
    const mon = await api.get<StockReport>("/api/admin/stock/report", { period: "week" });
    expect([mon.from, mon.to]).toEqual(["2026-12-21", "2026-12-27"]);
    const sunDate = await api.get<StockReport>("/api/admin/stock/report", { period: "week", date: "2026-12-20" });
    expect([sunDate.from, sunDate.to]).toEqual(["2026-12-14", "2026-12-20"]);
    const monDate = await api.get<StockReport>("/api/admin/stock/report", { period: "week", date: "2026-12-14" });
    expect([monDate.from, monDate.to]).toEqual(["2026-12-14", "2026-12-20"]);
  });

  it("a new entry shows in the dashboard's stock-in this month", async () => {
    const api = await signedIn();
    const before = await api.get<{ stock_in_this_month: string }>("/api/admin/dashboard");
    const now = istToday(api);
    await add(api, now, "Dash", 2, "50");
    const after = await api.get<{ stock_in_this_month: string }>("/api/admin/dashboard");
    expect(Number(after.stock_in_this_month) - Number(before.stock_in_this_month)).toBe(100);
  });
});

function istToday(_api: MockClient): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

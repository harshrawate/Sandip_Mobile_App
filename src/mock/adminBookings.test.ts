import { MockClient } from "./MockClient";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens, Booking, DashboardStats } from "../api/types";
import { DEMO_ADMIN, DEMO_STAFF } from "./seed";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

beforeEach(() => __resetTokensForTests());
afterEach(() => jest.useRealTimers());

async function signedIn(creds = DEMO_STAFF) {
  const api = new MockClient({ latencyMs: 0 });
  await saveTokens(await api.post<AuthTokens>("/api/auth/login", creds));
  return api;
}

describe("mock dashboard", () => {
  it("anonymous 401, employee and admin allowed", async () => {
    const anon = new MockClient({ latencyMs: 0 });
    await expect(anon.get("/api/admin/dashboard")).rejects.toMatchObject({ status: 401 });
    await expect(anon.get("/api/admin/bookings")).rejects.toMatchObject({ status: 401 });
    const staff = await signedIn();
    await expect(staff.get("/api/admin/dashboard")).resolves.toBeTruthy();
    __resetTokensForTests();
    const admin = await signedIn(DEMO_ADMIN);
    await expect(admin.get("/api/admin/bookings")).resolves.toBeTruthy();
  });

  it("numbers match the seeded data", async () => {
    const api = await signedIn();
    const d = await api.get<DashboardStats>("/api/admin/dashboard");
    expect(d.total_dues).toBe("4250.50");
    expect(d.stock_in_this_month).toBe("9495.00");
    expect(d.invoices_this_month).toBe("20298.00");
    expect(d.new_bookings_today).toBe(3);
    expect(d.bookings_waiting).toBe(api.db.bookings.filter((b) => b.status === "new").length);
    expect(d.latest_bookings).toHaveLength(5);
    expect(d.latest_bookings[0]).toMatchObject({ id: api.db.bookings.length });
    const times = d.latest_bookings.map((b) => b.created_at);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it("uses IST day and month boundaries (18:30 UTC rollover)", async () => {
    // 2026-03-31 18:29:59Z is still 31 March 23:59:59 IST; one second later is 1 April IST.
    jest.useFakeTimers({ now: new Date("2026-03-31T18:29:59Z") });
    const api = await signedIn();
    api.db.bookings = [];
    api.db.stock = [];
    api.db.invoices = [];
    const mk = (id: number, created_at: string) =>
      api.db.bookings.push({ id, created_at, status: "new", product_id: null, name: "x", phone: "9876543210", note: "", handled_by: null, product_name: null });
    mk(1, "2026-03-30T18:30:00.000Z"); // 31 Mar 00:00 IST: today
    mk(2, "2026-03-30T18:29:59.000Z"); // 30 Mar 23:59 IST: yesterday
    api.db.stock.push(
      { id: 1, entry_date: "2026-03-01", item_name: "a", product_id: null, quantity: 2, unit_cost: "100.00", supplier: "", note: "", created_by: null, created_at: "" },
      { id: 2, entry_date: "2026-02-28", item_name: "b", product_id: null, quantity: 1, unit_cost: "500.00", supplier: "", note: "", created_by: null, created_at: "" },
    );
    let d = await api.get<DashboardStats>("/api/admin/dashboard");
    expect(d.new_bookings_today).toBe(1);
    expect(d.stock_in_this_month).toBe("200.00");

    jest.setSystemTime(new Date("2026-03-31T18:30:00Z")); // 1 April 00:00 IST
    d = await api.get<DashboardStats>("/api/admin/dashboard");
    expect(d.new_bookings_today).toBe(0);
    expect(d.stock_in_this_month).toBe("0.00");
  });
});

describe("mock admin bookings", () => {
  it("filters by status, pages with a total and orders newest first", async () => {
    const api = await signedIn();
    const all = await api.getPage<Booking>("/api/admin/bookings", { limit: 20, offset: 0 });
    expect(all.total).toBe(api.db.bookings.length);
    expect(all.items).toHaveLength(20);
    const rest = await api.getPage<Booking>("/api/admin/bookings", { limit: 20, offset: 20 });
    expect(rest.items.length).toBe(all.total - 20);
    expect(new Set([...all.items, ...rest.items].map((b) => b.id)).size).toBe(all.total);
    const closed = await api.getPage<Booking>("/api/admin/bookings", { status: "closed" });
    expect(closed.total).toBe(api.db.bookings.filter((b) => b.status === "closed").length);
    expect(closed.items.every((b) => b.status === "closed")).toBe(true);
    await expect(api.getPage("/api/admin/bookings", { status: "nope" })).rejects.toMatchObject({ status: 422 });
  });

  it("patches status and note, 404 and 422 on bad input", async () => {
    const api = await signedIn();
    const b = await api.patch<Booking>("/api/admin/bookings/1", { status: "visited", note: "came in" });
    expect(b).toMatchObject({ id: 1, status: "visited", note: "came in", handled_by: 2 });
    expect(api.db.bookings.find((x) => x.id === 1)?.status).toBe("visited");
    await expect(api.patch("/api/admin/bookings/9999", { status: "new" })).rejects.toMatchObject({ status: 404 });
    await expect(api.patch("/api/admin/bookings/1", { status: "bogus" })).rejects.toMatchObject({ status: 422 });
  });
});

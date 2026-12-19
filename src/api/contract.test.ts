import type { ApiClient } from "./client";
import { MockClient } from "../mock/MockClient";
import { ApiError, errorMessage } from "../lib/errors";
import { __resetTokensForTests, getAccessToken, getRefreshToken, saveTokens, setAccessToken } from "./tokenStore";
import type { AuthTokens, BookingPublic, Category, OfferPublic, Product, ShopProfile } from "./types";

const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockStore.set(k, v),
  deleteItemAsync: async (k: string) => void mockStore.delete(k),
}));

/** Backend contract every ApiClient must meet; HttpClient could run it against a mocked fetch. */
export function describeContract(name: string, make: () => ApiClient) {
  describe(`${name} public contract`, () => {
    let api: ApiClient;
    beforeEach(() => {
      __resetTokensForTests();
      mockStore.clear();
      api = make();
    });

    it("lists categories in sort order", async () => {
      const cats = await api.get<Category[]>("/api/categories");
      expect(cats.map((c) => c.slug)).toEqual(["mobiles", "accessories", "home-appliances"]);
    });

    it("excludes hidden products from the list, brands and detail", async () => {
      const all = await api.getPage<Product>("/api/products", { limit: 100 });
      expect(all.total).toBe(11);
      expect(all.items.every((p) => !p.is_hidden)).toBe(true);
      expect(all.items.find((p) => p.slug === "shockproof-back-cover")).toBeUndefined();
      expect(await api.get<string[]>("/api/products/brands")).not.toContain("Spigen");
      await expect(api.get("/api/products/shockproof-back-cover")).rejects.toMatchObject({ status: 404, message: "Product not found" });
    });

    it("pages do not overlap and total is the whole filtered count", async () => {
      const seen: number[] = [];
      for (const offset of [0, 4, 8]) {
        const page = await api.getPage<Product>("/api/products", { limit: 4, offset });
        expect(page.total).toBe(11);
        seen.push(...page.items.map((p) => p.id));
      }
      expect(seen).toHaveLength(11);
      expect(new Set(seen).size).toBe(11);
      const mobiles = await api.getPage<Product>("/api/products", { category: "mobiles", limit: 2 });
      expect(mobiles.total).toBe(5);
      expect(mobiles.items).toHaveLength(2);
    });

    it("breaks price ties by id so paging is stable", async () => {
      const asc = await api.getPage<Product>("/api/products", { sort: "price_asc", limit: 100 });
      const prices = asc.items.map((p) => Number(p.price));
      expect(prices).toEqual([...prices].sort((a, b) => a - b));
      const desc = await api.getPage<Product>("/api/products", { sort: "price_desc", limit: 100 });
      expect(Number(desc.items[0].price)).toBe(69900);
    });

    it("filters by q, brand, price range and featured", async () => {
      const byQ = await api.getPage<Product>("/api/products", { q: "SAMSUNG" });
      expect(byQ.items.map((p) => p.brand)).toEqual(expect.arrayContaining(["Samsung"]));
      expect(byQ.total).toBe(2);
      expect((await api.getPage<Product>("/api/products", { brand: "samsung" })).total).toBe(2);
      const range = await api.getPage<Product>("/api/products", { min_price: 1000, max_price: 20000 });
      expect(range.items.every((p) => Number(p.price) >= 1000 && Number(p.price) <= 20000)).toBe(true);
      const featured = await api.getPage<Product>("/api/products", { featured: true });
      expect(featured.items.map((p) => p.slug).sort()).toEqual(["apple-iphone-15", "samsung-galaxy-m35-5g"]);
      expect((await api.getPage<Product>("/api/products", { featured: false })).total).toBe(9);
    });

    it("rejects bad query values with a readable 422", async () => {
      await expect(api.get("/api/products", { limit: 0 })).rejects.toMatchObject({ status: 422 });
      await expect(api.get("/api/products", { limit: 101 })).rejects.toMatchObject({ status: 422 });
      const e = await api.get("/api/products", { sort: "cheapest" }).catch((x) => x);
      expect(errorMessage(e)).toBe("query > sort: Input should be 'price_asc', 'price_desc' or 'newest'");
    });

    it("brand list covers the whole category and is not shadowed by the slug route", async () => {
      expect(await api.get<string[]>("/api/products/brands", { category: "mobiles" })).toEqual(["Apple", "Realme", "Redmi", "Samsung", "Vivo"]);
      const everyBrand = await api.get<string[]>("/api/products/brands");
      expect(everyBrand).toEqual([...everyBrand].sort());
      expect(new Set(everyBrand).size).toBe(everyBrand.length);
      const p = await api.get<Product>("/api/products/apple-iphone-15");
      expect(p).toMatchObject({ name: "Apple iPhone 15", price: "69900", mrp: "79900" });
    });

    it("serves public offers with only the public fields", async () => {
      const offers = await api.get<OfferPublic[]>("/api/offers");
      expect(offers).toHaveLength(3);
      expect(Object.keys(offers[0]).sort()).toEqual(["id", "image_url", "link_url", "title"]);
    });

    it("serves the shop profile with a placeholder owner", async () => {
      const p = await api.get<ShopProfile>("/api/shop-profile");
      expect(p.owner_name).toContain("placeholder");
      expect(p.shop_name).not.toBe("");
    });

    it("creates a booking and returns only id, status and created_at", async () => {
      const b = await api.post<BookingPublic>("/api/bookings", { name: "  Asha ", phone: "+91 98765 43210" });
      expect(Object.keys(b).sort()).toEqual(["created_at", "id", "status"]);
      expect(b.status).toBe("new");
    });

    it("rejects a bad booking phone with a readable 422 and unknown products with 404", async () => {
      const e = (await api.post("/api/bookings", { name: "A", phone: "12345" }).catch((x) => x)) as ApiError;
      expect(e).toBeInstanceOf(ApiError);
      expect(e.status).toBe(422);
      expect(errorMessage(e)).toBe("phone: Value error, Invalid phone number");
      await expect(api.post("/api/bookings", { name: "A", phone: "9876543210", product_id: 999 })).rejects.toMatchObject({ status: 404 });
      await expect(api.post("/api/bookings", { name: "A", phone: "9876543210", product_id: 8 })).rejects.toMatchObject({ status: 404 }); // hidden
      expect(errorMessage(await api.post("/api/bookings", {}).catch((x) => x))).toBe("name: Field required; phone: Field required");
    });
  });

  describe(`${name} auth contract`, () => {
    let api: ApiClient;
    beforeEach(() => {
      __resetTokensForTests();
      mockStore.clear();
      api = make();
    });

    it("logs in the demo admin and staff and reads /me", async () => {
      const t = await api.post<AuthTokens>("/api/auth/login", { email: " Admin@Demo.local ", password: "admin12345" });
      expect(t.user).toEqual({ id: 1, name: "Demo Admin", email: "admin@demo.local", role: "admin", is_active: true });
      setAccessToken(t.access_token);
      expect((await api.get<{ role: string }>("/api/auth/me")).role).toBe("admin");
      const s = await api.post<AuthTokens>("/api/auth/login", { email: "staff@demo.local", password: "staff12345" });
      expect(s.user.role).toBe("employee");
    });

    it("answers a wrong password or unknown email with 401", async () => {
      await expect(api.post("/api/auth/login", { email: "admin@demo.local", password: "nope" })).rejects.toMatchObject({
        status: 401,
        message: "Invalid email or password",
      });
      await expect(api.post("/api/auth/login", { email: "x@demo.local", password: "admin12345" })).rejects.toMatchObject({ status: 401 });
      expect(errorMessage(await api.post("/api/auth/login", { email: "a@b.c" }).catch((x) => x))).toBe("password: Field required");
    });

    it("rejects an invalid refresh token", async () => {
      await expect(api.post("/api/auth/refresh", { refresh_token: "garbage" })).rejects.toMatchObject({
        status: 401,
        message: "Invalid refresh token",
      });
    });

    it("answers /me without a token with 401", async () => {
      await expect(api.get("/api/auth/me")).rejects.toMatchObject({ status: 401 });
    });
  });
}

describeContract("MockClient", () => new MockClient({ latencyMs: 0 }));

describe("MockClient token expiry and roles", () => {
  beforeEach(() => {
    __resetTokensForTests();
    mockStore.clear();
  });

  it("expired access token gives 401, then refresh + retry succeeds", async () => {
    const api = new MockClient({ latencyMs: 0 });
    const t = await api.post<AuthTokens>("/api/auth/login", { email: "admin@demo.local", password: "admin12345" });
    await saveTokens({ access_token: `mock-access-1-${Date.now() - 1000}`, refresh_token: t.refresh_token });
    // The raw call (one HTTP request) is refused...
    await expect(api.dispatch("GET", "/api/auth/me")).rejects.toMatchObject({ status: 401 });
    // ...the client refreshes and retries transparently.
    expect(await api.get<{ id: number }>("/api/auth/me")).toMatchObject({ id: 1 });
    expect(getAccessToken()).not.toBeNull();
    expect(getAccessToken()).toMatch(/^mock-access-1-\d+$/);
    expect(await getRefreshToken()).toBe(mockStore.get("refresh_token"));
  });

  it("a short accessTtlMs makes tokens expire", async () => {
    const api = new MockClient({ latencyMs: 0, accessTtlMs: 200 });
    const t = await api.post<AuthTokens>("/api/auth/login", { email: "admin@demo.local", password: "admin12345" });
    await saveTokens(t);
    await new Promise((r) => setTimeout(r, 300));
    await expect(api.dispatch("GET", "/api/auth/me")).rejects.toMatchObject({ status: 401 });
    expect((await api.get<{ id: number }>("/api/auth/me")).id).toBe(1);
  });

  it("ends the session when the refresh token is rejected", async () => {
    const api = new MockClient({ latencyMs: 0 });
    await saveTokens({ access_token: `mock-access-1-${Date.now() - 1}`, refresh_token: `mock-refresh-1-${Date.now() - 1}` });
    await expect(api.get("/api/auth/me")).rejects.toMatchObject({ status: 401 });
    expect(getAccessToken()).toBeNull();
    expect(mockStore.has("refresh_token")).toBe(false);
  });

  describe("role enforcement on a stub admin route", () => {
    let api: MockClient;
    beforeEach(() => {
      api = new MockClient({ latencyMs: 0 });
      api.register("GET", "/api/admin/stub", () => ({ ok: true }), { roles: ["admin"] });
    });
    const signIn = async (email: string, password: string) => {
      const t = await api.post<AuthTokens>("/api/auth/login", { email, password });
      await saveTokens(t);
    };

    it("anonymous -> 401, employee -> 403, admin -> 200", async () => {
      await expect(api.get("/api/admin/stub")).rejects.toMatchObject({ status: 401 });
      await signIn("staff@demo.local", "staff12345");
      await expect(api.get("/api/admin/stub")).rejects.toMatchObject({ status: 403, message: "Forbidden" });
      await signIn("admin@demo.local", "admin12345");
      expect(await api.get("/api/admin/stub")).toEqual({ ok: true });
    });

    it("inactive user -> 401", async () => {
      await signIn("admin@demo.local", "admin12345");
      api.db.users[0].is_active = false;
      await expect(api.dispatch("GET", "/api/admin/stub")).rejects.toMatchObject({ status: 401 });
    });
  });
});

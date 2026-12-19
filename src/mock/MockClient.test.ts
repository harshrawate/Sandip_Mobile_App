import { Asset } from "expo-asset";
import { MockClient } from "./MockClient";
import { Router } from "./router";
import { DEMO_IMAGE_FILES, demoAsset, demoUrl } from "./images";
import { createSeededDb } from "./seed";
import { resolveMediaUrl } from "../api/client";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens, OfferPublic, Product } from "../api/types";
import * as fs from "fs";
import * as path from "path";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

beforeEach(() => __resetTokensForTests());
afterEach(() => jest.useRealTimers());

describe("seed data", () => {
  it("has the demo content", () => {
    const db = createSeededDb();
    expect(db.categories).toHaveLength(3);
    expect(db.products).toHaveLength(12);
    expect(db.products.filter((p) => p.is_hidden)).toHaveLength(1);
    expect(db.products.filter((p) => p.is_featured).length).toBeGreaterThan(0);
    expect(db.products.filter((p) => p.mrp && Number(p.mrp) > Number(p.price)).length).toBeGreaterThan(5);
    expect(db.offers).toHaveLength(3);
    expect(db.users.map((u) => u.role)).toEqual(["admin", "employee"]);
    expect(new Set(db.products.map((p) => p.slug)).size).toBe(12);
  });

  it("every image the seed names is bundled and exists on disk", () => {
    const db = createSeededDb();
    const urls = [
      ...db.products.flatMap((p) => p.images.map((i) => i.url)),
      ...db.offers.map((o) => o.image_url),
      db.profile.owner_photo_url as string,
    ];
    for (const u of urls) {
      expect(demoAsset(u)).toBeDefined();
      expect(fs.existsSync(path.join(__dirname, "../../assets/demo", u.replace("asset://demo/", "")))).toBe(true);
    }
    expect(DEMO_IMAGE_FILES).toHaveLength(16);
  });
});

describe("asset:// media urls", () => {
  it("resolves bundled images through expo-asset (real jest-expo asset module)", () => {
    const uri = resolveMediaUrl(demoUrl("offer-1.png"));
    expect(uri).not.toMatch(/^asset:\/\/demo\//);
    expect(uri).toBeTruthy(); // jest-expo stubs the asset uri
  });

  it("resolves a web-style asset module (object with uri)", () => {
    const spy = jest.spyOn(Asset, "fromModule").mockReturnValue({ uri: "/assets/offer-1.hash.png" } as Asset);
    expect(resolveMediaUrl(demoUrl("offer-1.png"))).toBe("/assets/offer-1.hash.png");
    spy.mockRestore();
  });

  it("falls back to the raw path for unknown names or a failing resolver", () => {
    expect(resolveMediaUrl("asset://demo/missing.png")).toBe("asset://demo/missing.png");
    const spy = jest.spyOn(Asset, "fromModule").mockImplementation(() => {
      throw new Error("boom");
    });
    expect(resolveMediaUrl(demoUrl("offer-1.png"))).toBe("asset://demo/offer-1.png");
    spy.mockRestore();
  });
});

describe("Router", () => {
  it("prefers literal segments, decodes params, reports 405 vs 404", () => {
    const r = new Router();
    const h = () => null;
    r.register("GET", "/api/products/:slug", h);
    r.register("GET", "/api/products/brands", h);
    r.register("POST", "/api/x", h);
    expect((r.match("GET", "/api/products/brands") as { route: { pattern: string } }).route.pattern).toBe("/api/products/brands");
    expect((r.match("GET", "/api/products/a%20b") as { params: Record<string, string> }).params).toEqual({ slug: "a b" });
    expect(r.match("GET", "/api/x")).toBe("method");
    expect(r.match("GET", "/api/nope")).toBeNull();
  });
});

describe("MockClient", () => {
  it("returns 404 and 405 like a server", async () => {
    const api = new MockClient({ latencyMs: 0 });
    await expect(api.get("/api/nope")).rejects.toMatchObject({ status: 404 });
    await expect(api.post("/api/categories", {})).rejects.toMatchObject({ status: 405 });
  });

  it("returns copies so callers cannot mutate the database", async () => {
    const api = new MockClient({ latencyMs: 0 });
    const p = await api.get<Product>("/api/products/apple-iphone-15");
    p.name = "changed";
    expect((await api.get<Product>("/api/products/apple-iphone-15")).name).toBe("Apple iPhone 15");
  });

  it("stores bookings with increasing ids and resets to seed", async () => {
    const api = new MockClient({ latencyMs: 0 });
    const seeded = api.db.bookings.length;
    const a = await api.post<{ id: number }>("/api/bookings", { name: "A", phone: "9876543210", product_id: 1 });
    const b = await api.post<{ id: number }>("/api/bookings", { name: "B", phone: "9876543210" });
    expect(a.id).toBe(seeded + 1);
    expect(b.id).toBe(a.id + 1);
    expect(api.db.bookings.find((x) => x.id === a.id)).toMatchObject({ phone: "9876543210", product_name: "Samsung Galaxy M35 5G" });
    api.reset();
    expect(api.db.bookings).toHaveLength(seeded);
    expect((await api.post<{ id: number }>("/api/bookings", { name: "C", phone: "9876543210" })).id).toBe(seeded + 1);
  });

  it("pages stably through products tied on price and created_at", async () => {
    const api = new MockClient({ latencyMs: 0 });
    const src = api.db.products[0];
    for (let i = 0; i < 4; i++) {
      api.db.products.push({ ...src, id: 100 + i, slug: `tie-${i}`, name: `Tie ${i}`, price: "500", created_at: "2026-06-01T00:00:00.000Z" });
    }
    for (const sort of ["price_asc", "price_desc", "newest"]) {
      const seen: number[] = [];
      let total = 0;
      for (let offset = 0; offset < 20; offset += 3) {
        const page = await api.getPage<Product>("/api/products", { sort, limit: 3, offset });
        total = page.total;
        seen.push(...page.items.map((p) => p.id));
      }
      expect(total).toBe(15);
      expect(seen).toHaveLength(15);
      expect(new Set(seen).size).toBe(15);
    }
    const ties = (await api.getPage<Product>("/api/products", { sort: "price_asc", limit: 100 })).items.filter((p) => p.price === "500");
    expect(ties.map((p) => p.id)).toEqual([100, 101, 102, 103]); // id ascending
    const newest = (await api.getPage<Product>("/api/products", { sort: "newest", limit: 100 })).items.filter((p) => p.id >= 100);
    expect(newest.map((p) => p.id)).toEqual([103, 102, 101, 100]); // id descending
  });

  it("applies the simulated latency", async () => {
    jest.useFakeTimers();
    const api = new MockClient({ latencyMs: 300 });
    let done = false;
    const p = api.get("/api/categories").then(() => (done = true));
    await jest.advanceTimersByTimeAsync(299);
    expect(done).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await p;
    expect(done).toBe(true);
  });

  it("filters offers by the IST date window, boundaries inclusive", async () => {
    // 19:00 UTC on 19 Dec is already 20 Dec 00:30 in India.
    jest.useFakeTimers().setSystemTime(new Date("2026-12-19T19:00:00Z"));
    const api = new MockClient({ latencyMs: 0 });
    const [o1, o2, o3] = api.db.offers;
    o1.ends_on = "2026-12-19"; // ended yesterday in IST -> hidden
    o2.starts_on = "2026-12-20"; // starts today in IST -> shown
    o3.ends_on = "2026-12-20"; // last day -> shown
    expect((await api.get<OfferPublic[]>("/api/offers")).map((o) => o.id)).toEqual([2, 3]);
    o2.starts_on = "2026-12-21"; // starts tomorrow -> hidden
    o3.is_active = false;
    expect(await api.get<OfferPublic[]>("/api/offers")).toEqual([]);
  });
});

describe("admin stub routes", () => {
  it("ping allows staff, admin-only rejects employees with 403 and anonymous with 401", async () => {
    const c = new MockClient();
    await expect(c.get("/api/admin/ping")).rejects.toMatchObject({ status: 401 });
    await saveTokens(await c.post<AuthTokens>("/api/auth/login", { email: "staff@demo.local", password: "staff12345" }));
    await expect(c.get("/api/admin/ping")).resolves.toEqual({ ok: true });
    await expect(c.get("/api/admin/admin-only")).rejects.toMatchObject({ status: 403 });
  });
});

import { Image } from "react-native";
import { MockClient } from "./MockClient";
import { Router } from "./router";
import { DEMO_IMAGE_FILES, demoAsset, demoUrl } from "./images";
import { createSeededDb } from "./seed";
import { resolveMediaUrl } from "../api/client";
import { __resetTokensForTests } from "../api/tokenStore";
import type { OfferPublic, Product } from "../api/types";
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
  it("resolves bundled images and leaves unknown names alone", () => {
    jest.spyOn(Image, "resolveAssetSource").mockReturnValue({ uri: "file:///bundle/x.png", width: 1, height: 1, scale: 1 });
    expect(resolveMediaUrl(demoUrl("offer-1.png"))).toBe("file:///bundle/x.png");
    expect(resolveMediaUrl("asset://demo/missing.png")).toBe("asset://demo/missing.png");
    jest.restoreAllMocks();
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
    const a = await api.post<{ id: number }>("/api/bookings", { name: "A", phone: "9876543210", product_id: 1 });
    const b = await api.post<{ id: number }>("/api/bookings", { name: "B", phone: "9876543210" });
    expect(b.id).toBe(a.id + 1);
    expect(api.db.bookings[0]).toMatchObject({ phone: "9876543210", product_name: "Samsung Galaxy M35 5G" });
    api.reset();
    expect(api.db.bookings).toHaveLength(0);
    expect((await api.post<{ id: number }>("/api/bookings", { name: "C", phone: "9876543210" })).id).toBe(1);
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

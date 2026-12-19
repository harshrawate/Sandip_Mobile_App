import { MockClient } from "./MockClient";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens, Offer, OfferPublic, Product } from "../api/types";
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

const goodProduct = { category_id: 1, name: "New Phone", brand: "Acme", price: "999.50", mrp: "1200", description: "d", specs: {}, is_available: true, is_featured: false, is_hidden: false };
const offerForm = (fields: Record<string, string>, withFile = true) => ({
  fields,
  files: withFile ? [{ name: "file", uri: "file:///local/o.jpg", mime: "image/jpeg" }] : [],
});

describe("mock admin products", () => {
  it("needs sign-in; staff may list, create, patch", async () => {
    const anon = new MockClient({ latencyMs: 0 });
    await expect(anon.get("/api/admin/products")).rejects.toMatchObject({ status: 401 });
    const api = await signedIn();
    const page = await api.getPage<Product>("/api/admin/products", { limit: 5 });
    expect(page.total).toBe(api.db.products.length);
    expect(page.items[0].id).toBeGreaterThan(page.items[1].id);
    const p = await api.post<Product>("/api/admin/products", goodProduct);
    expect(p).toMatchObject({ name: "New Phone", slug: "new-phone", price: "999.50", mrp: "1200.00", images: [] });
    const again = await api.post<Product>("/api/admin/products", goodProduct);
    expect(again.slug).toBe("new-phone-2");
    const patched = await api.patch<Product>(`/api/admin/products/${p.id}`, { is_hidden: true, mrp: null });
    expect(patched).toMatchObject({ is_hidden: true, mrp: null, name: "New Phone" });
  });

  it("searches hidden products too, by name or brand", async () => {
    const api = await signedIn();
    const hidden = api.db.products.find((x) => x.is_hidden)!;
    const r = await api.getPage<Product>("/api/admin/products", { q: hidden.name.slice(0, 5) });
    expect(r.items.some((x) => x.id === hidden.id)).toBe(true);
  });

  it("validates like the backend", async () => {
    const api = await signedIn();
    const bad = (over: object) => api.post("/api/admin/products", { ...goodProduct, ...over });
    await expect(bad({ name: "" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ price: "1,000" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ price: "₹500" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ price: "10.123" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ price: "-1" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ mrp: "500" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ category_id: 999 })).rejects.toMatchObject({ status: 422, message: "Unknown category" });
    await expect(bad({ brand: "x".repeat(121) })).rejects.toMatchObject({ status: 422 });
    await expect(api.patch("/api/admin/products/1", { price: "99999999" })).rejects.toMatchObject({ status: 422 });
    await expect(api.patch("/api/admin/products/9999", { name: "x" })).rejects.toMatchObject({ status: 404 });
  });

  it("employee delete is 403, admin delete works", async () => {
    const staff = await signedIn();
    const id = staff.db.products[0].id;
    await expect(staff.del(`/api/admin/products/${id}`)).rejects.toMatchObject({ status: 403 });
    await expect(staff.del(`/api/admin/products/${id}/images/1`)).rejects.toMatchObject({ status: 403 });
    expect(staff.db.products.some((p) => p.id === id)).toBe(true);
    __resetTokensForTests();
    const admin = await signedIn(DEMO_ADMIN);
    await admin.del(`/api/admin/products/${id}`);
    expect(admin.db.products.some((p) => p.id === id)).toBe(false);
    await expect(admin.del(`/api/admin/products/${id}`)).rejects.toMatchObject({ status: 404 });
  });

  it("uploads images (local URI kept) and removes them as admin", async () => {
    const staff = await signedIn();
    const p = await staff.post<Product>("/api/admin/products", goodProduct);
    const up = await staff.upload<Product>(`/api/admin/products/${p.id}/images`, { files: [{ name: "file", uri: "file:///x/a.jpg", mime: "image/jpeg" }] });
    expect(up.images).toEqual([{ id: expect.any(Number), url: "file:///x/a.jpg", sort_order: 0 }]);
    const up2 = await staff.upload<Product>(`/api/admin/products/${p.id}/images`, { files: [{ name: "file", uri: "file:///x/b.jpg", mime: "image/jpeg" }] });
    expect(up2.images.map((i) => i.sort_order)).toEqual([0, 1]);
    await expect(staff.upload(`/api/admin/products/${p.id}/images`, { files: [{ name: "file", uri: "file:///x/c.txt", mime: "text/plain" }] })).rejects.toMatchObject({ status: 422 });
    await expect(staff.upload(`/api/admin/products/${p.id}/images`, { files: [] })).rejects.toMatchObject({ status: 422 });
    await saveTokens(await staff.post<AuthTokens>("/api/auth/login", DEMO_ADMIN));
    const admin = staff;
    await admin.del(`/api/admin/products/${p.id}/images/${up.images[0].id}`);
    expect(admin.db.products.find((x) => x.id === p.id)!.images).toHaveLength(1);
    await expect(admin.del(`/api/admin/products/${p.id}/images/9999`)).rejects.toMatchObject({ status: 404 });
  });
});

describe("mock admin offers", () => {
  it("lists in order, creates with a file, appends sort_order", async () => {
    const api = await signedIn();
    const list = await api.getPage<Offer>("/api/admin/offers");
    expect(list.items.map((o) => o.sort_order)).toEqual([0, 1, 2]);
    const o = await api.upload<Offer>("/api/admin/offers", offerForm({ title: " Diwali ", link_url: "/c/mobiles", starts_on: "", ends_on: "", is_active: "true" }));
    expect(o).toMatchObject({ title: "Diwali", link_url: "/c/mobiles", image_url: "file:///local/o.jpg", sort_order: 3, is_active: true, starts_on: null });
  });

  it("rejects javascript: links, missing image, long title, bad dates", async () => {
    const api = await signedIn();
    const mk = (f: Record<string, string>, file = true) => api.upload("/api/admin/offers", offerForm({ title: "T", ...f }, file));
    await expect(mk({ link_url: "javascript:alert(1)" })).rejects.toMatchObject({ status: 422 });
    await expect(mk({ link_url: "//evil.com" })).rejects.toMatchObject({ status: 422 });
    await expect(mk({ link_url: "ftp://x.y" })).rejects.toMatchObject({ status: 422 });
    await expect(mk({}, false)).rejects.toMatchObject({ status: 422 });
    await expect(mk({ title: "x".repeat(81) })).rejects.toMatchObject({ status: 422 });
    await expect(mk({ title: "   " })).rejects.toMatchObject({ status: 422 });
    await expect(mk({ starts_on: "2026-13-40" })).rejects.toMatchObject({ status: 422 });
    await expect(mk({ starts_on: "2026-05-10", ends_on: "2026-05-09" })).rejects.toMatchObject({ status: 422 });
    await expect(api.patch("/api/admin/offers/1", { link_url: "javascript:alert(1)" })).rejects.toMatchObject({ status: 422 });
    await expect(api.patch("/api/admin/offers/1", { starts_on: "2099-01-02", ends_on: "2099-01-01" })).rejects.toMatchObject({ status: 422 });
    expect(api.db.offers).toHaveLength(3);
  });

  it("patch toggles and clears link; window check uses stored dates", async () => {
    const api = await signedIn();
    const o = await api.patch<Offer>("/api/admin/offers/1", { is_active: false, link_url: null });
    expect(o).toMatchObject({ is_active: false, link_url: null });
    await api.patch("/api/admin/offers/1", { ends_on: "2026-05-01" });
    await expect(api.patch("/api/admin/offers/1", { starts_on: "2026-05-02" })).rejects.toMatchObject({ status: 422 });
  });

  it("offer starting tomorrow (IST) is not public; ending today is", async () => {
    // 2026-03-31 18:29Z is still 31 March in IST; 18:31Z is 1 April.
    jest.useFakeTimers({ now: new Date("2026-03-31T18:29:00Z") });
    const api = await signedIn();
    const mk = (title: string, f: Record<string, string>) => api.upload<Offer>("/api/admin/offers", offerForm({ title, ...f }));
    await mk("Tomorrow", { starts_on: "2026-04-01" });
    await mk("EndsToday", { ends_on: "2026-03-31" });
    let pub = await api.get<OfferPublic[]>("/api/offers");
    expect(pub.map((o) => o.title)).toEqual(expect.arrayContaining(["EndsToday"]));
    expect(pub.map((o) => o.title)).not.toContain("Tomorrow");
    jest.setSystemTime(new Date("2026-03-31T18:31:00Z"));
    pub = await api.get<OfferPublic[]>("/api/offers");
    expect(pub.map((o) => o.title)).toContain("Tomorrow");
    expect(pub.map((o) => o.title)).not.toContain("EndsToday");
  });

  it("move up/down swaps neighbours, edges are no-ops, reorder needs every id", async () => {
    const api = await signedIn();
    const moved = await api.post<Offer[]>("/api/admin/offers/2/move", { direction: "up" });
    expect(moved.map((o) => o.id)).toEqual([2, 1, 3]);
    expect(moved.map((o) => o.sort_order)).toEqual([0, 1, 2]);
    expect((await api.post<Offer[]>("/api/admin/offers/2/move", { direction: "up" })).map((o) => o.id)).toEqual([2, 1, 3]);
    expect((await api.post<Offer[]>("/api/admin/offers/3/move", { direction: "down" })).map((o) => o.id)).toEqual([2, 1, 3]);
    await expect(api.post("/api/admin/offers/2/move", { direction: "left" })).rejects.toMatchObject({ status: 422 });
    await expect(api.post("/api/admin/offers/99/move", { direction: "up" })).rejects.toMatchObject({ status: 404 });
    await expect(api.post("/api/admin/offers/reorder", { ids: [1, 2] })).rejects.toMatchObject({ status: 422 });
    await api.post("/api/admin/offers/reorder", { ids: [3, 2, 1] });
    expect((await api.getPage<Offer>("/api/admin/offers")).items.map((o) => o.id)).toEqual([3, 2, 1]);
  });

  it("replaces the image; employee delete is 403, admin delete works", async () => {
    const staff = await signedIn();
    const o = await staff.upload<Offer>("/api/admin/offers/1/image", { files: [{ name: "file", uri: "file:///new.png", mime: "image/png" }] });
    expect(o.image_url).toBe("file:///new.png");
    await expect(staff.del("/api/admin/offers/1")).rejects.toMatchObject({ status: 403 });
    expect(staff.db.offers).toHaveLength(3);
    __resetTokensForTests();
    const admin = await signedIn(DEMO_ADMIN);
    await admin.del("/api/admin/offers/1");
    expect(admin.db.offers).toHaveLength(2);
    await expect(admin.del("/api/admin/offers/1")).rejects.toMatchObject({ status: 404 });
  });
});

import { MockClient } from "./MockClient";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens, ShopProfile } from "../api/types";
import { DEMO_ADMIN, DEMO_STAFF } from "./seed";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

beforeEach(() => __resetTokensForTests());

async function signedIn(creds = DEMO_ADMIN) {
  const api = new MockClient({ latencyMs: 0 });
  await saveTokens(await api.post<AuthTokens>("/api/auth/login", creds));
  return api;
}
const URL = "/api/admin/shop-profile";

describe("mock admin shop profile", () => {
  it("is admin-only: 401 anonymous, 403 employee on every route", async () => {
    await expect(new MockClient({ latencyMs: 0 }).get(URL)).rejects.toMatchObject({ status: 401 });
    const api = await signedIn(DEMO_STAFF);
    await expect(api.get(URL)).rejects.toMatchObject({ status: 403 });
    await expect(api.patch(URL, { tagline: "x" })).rejects.toMatchObject({ status: 403 });
    await expect(api.put(URL, { tagline: "x" })).rejects.toMatchObject({ status: 403 });
    await expect(api.upload(`${URL}/owner-photo`, { files: [{ name: "file", uri: "file:///a.jpg", mime: "image/jpeg" }] })).rejects.toMatchObject({ status: 403 });
    await expect(api.del(`${URL}/owner-photo`)).rejects.toMatchObject({ status: 403 });
  });

  it("reads the profile; patch and put change only sent fields and show on the public route", async () => {
    const api = await signedIn();
    const before = await api.get<ShopProfile>(URL);
    const out = await api.patch<ShopProfile>(URL, { tagline: "  New tagline  ", hours: "9-5" });
    expect(out).toMatchObject({ ...before, tagline: "New tagline", hours: "9-5" });
    expect((await api.put<ShopProfile>(URL, { shop_name: "Renamed" })).tagline).toBe("New tagline");
    expect(await api.get<ShopProfile>("/api/shop-profile")).toMatchObject({ shop_name: "Renamed", tagline: "New tagline" });
    // null is ignored; empty string clears; empty owner_role falls back to Owner
    expect((await api.patch<ShopProfile>(URL, { tagline: null, hours: "" })).hours).toBe("");
    expect((await api.get<ShopProfile>(URL)).tagline).toBe("New tagline");
    expect((await api.patch<ShopProfile>(URL, { owner_role: "" })).owner_role).toBe("Owner");
  });

  it("normalises phone and whatsapp; rejects invalid ones", async () => {
    const api = await signedIn();
    const out = await api.patch<ShopProfile>(URL, { phone: "+91 98765-43210", whatsapp: "09123456780" });
    expect(out).toMatchObject({ phone: "9876543210", whatsapp: "9123456780" });
    expect((await api.patch<ShopProfile>(URL, { whatsapp: "" })).whatsapp).toBe("");
    await expect(api.patch(URL, { phone: "12345" })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("Invalid phone number") });
    await expect(api.patch(URL, { whatsapp: "abc" })).rejects.toMatchObject({ status: 422 });
  });

  it("accepts only http(s) map links", async () => {
    const api = await signedIn();
    expect((await api.patch<ShopProfile>(URL, { map_url: "https://maps.example.com/?q=shop" })).map_url).toBe("https://maps.example.com/?q=shop");
    expect((await api.patch<ShopProfile>(URL, { map_url: "http://maps.example.com" })).map_url).toBe("http://maps.example.com");
    for (const bad of ["javascript:alert(1)", "ftp://x.y/z", "https://", "not a url", "https://a b.com", "data:text/html,x"]) {
      await expect(api.patch(URL, { map_url: bad })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("Map link must be an http(s) URL") });
    }
    expect((await api.patch<ShopProfile>(URL, { map_url: "" })).map_url).toBe("");
  });

  it("enforces length limits, control characters, unknown fields and types", async () => {
    const api = await signedIn();
    await expect(api.patch(URL, { shop_name: "x".repeat(121) })).rejects.toMatchObject({ status: 422 });
    await expect(api.patch(URL, { about_text: "x".repeat(3001) })).rejects.toMatchObject({ status: 422 });
    await expect(api.patch(URL, { tagline: "bad\u0007char" })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("Invalid characters") });
    await expect(api.patch(URL, { owner_photo_url: "x" })).rejects.toMatchObject({ status: 422 });
    await expect(api.patch(URL, { hours: 5 })).rejects.toMatchObject({ status: 422 });
    expect((await api.patch<ShopProfile>(URL, { about_text: "line one\nline two" })).about_text).toBe("line one\nline two");
  });

  it("owner photo upload replaces the photo (public too); delete removes it; non-image is 422", async () => {
    const api = await signedIn();
    const up = await api.upload<ShopProfile>(`${URL}/owner-photo`, { files: [{ name: "file", uri: "file:///new-owner.jpg", mime: "image/jpeg" }] });
    expect(up.owner_photo_url).toBe("file:///new-owner.jpg");
    expect((await api.get<ShopProfile>("/api/shop-profile")).owner_photo_url).toBe("file:///new-owner.jpg");
    await expect(api.upload(`${URL}/owner-photo`, { files: [{ name: "file", uri: "file:///a.txt", mime: "text/plain" }] })).rejects.toMatchObject({ status: 422 });
    await expect(api.upload(`${URL}/owner-photo`, { files: [] })).rejects.toMatchObject({ status: 422 });
    await api.del(`${URL}/owner-photo`);
    expect((await api.get<ShopProfile>("/api/shop-profile")).owner_photo_url).toBeNull();
  });
});

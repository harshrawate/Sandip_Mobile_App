import { HttpClient } from "./httpClient";
import { __resetApiForTests, getApi, resolveMediaUrl } from "./client";
import { MockClient } from "../mock/MockClient";
import { ApiError } from "../lib/errors";
import {
  __resetTokensForTests,
  getAccessToken,
  getRefreshToken,
  saveTokens,
  setAuthHandlers,
} from "./tokenStore";

const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockStore.set(k, v),
  deleteItemAsync: async (k: string) => void mockStore.delete(k),
}));

const BASE = "https://api.example.com";
const user = { id: 1, name: "A", email: "a@b.c", role: "admin", is_active: true };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

let fetchMock: jest.Mock;
beforeEach(() => {
  mockStore.clear();
  __resetTokensForTests();
  __resetApiForTests();
  delete process.env.EXPO_PUBLIC_API_URL;
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});

function auth(headers: unknown): string | undefined {
  return (headers as Record<string, string>).Authorization;
}

describe("HttpClient", () => {
  it("attaches bearer token and builds the query string", async () => {
    await saveTokens({ access_token: "acc", refresh_token: "ref" });
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    await new HttpClient(BASE).get("/api/x", { q: "a b", limit: 5, skip: undefined, empty: "", flag: false });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/api/x?q=a+b&limit=5&flag=false`);
    expect(auth(init.headers)).toBe("Bearer acc");
  });

  it("two parallel calls with an expired token do exactly one refresh and both succeed", async () => {
    await saveTokens({ access_token: "old", refresh_token: "r1" });
    let refreshCalls = 0;
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith("/api/auth/refresh")) {
        refreshCalls++;
        expect(JSON.parse(init.body as string)).toEqual({ refresh_token: "r1" });
        return json(200, { access_token: "new", refresh_token: "r2", user });
      }
      return auth(init.headers) === "Bearer new" ? json(200, { path: url }) : json(401, { detail: "expired" });
    });
    const api = new HttpClient(BASE);
    const [a, b] = await Promise.all([api.get<{ path: string }>("/api/a"), api.get<{ path: string }>("/api/b")]);
    expect(a.path).toBe(`${BASE}/api/a`);
    expect(b.path).toBe(`${BASE}/api/b`);
    expect(refreshCalls).toBe(1);
    expect(getAccessToken()).toBe("new");
    expect(await getRefreshToken()).toBe("r2");
  });

  it("failed refresh logs out exactly once and rejects every request", async () => {
    await saveTokens({ access_token: "old", refresh_token: "r1" });
    const onLogout = jest.fn();
    setAuthHandlers({ onLogout });
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith("/api/auth/refresh") ? json(401, { detail: "Invalid refresh token" }) : json(401, { detail: "expired" }),
    );
    const api = new HttpClient(BASE);
    const results = await Promise.allSettled([api.get("/api/a"), api.get("/api/b")]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect((results[0] as PromiseRejectedResult).reason).toBeInstanceOf(ApiError);
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
    expect(await getRefreshToken()).toBeNull();
    expect(mockStore.size).toBe(0);
  });

  it("turns a 422 detail array into readable text", async () => {
    fetchMock.mockResolvedValue(
      json(422, {
        detail: [
          { loc: ["body", "price"], msg: "Input should be >= 0" },
          { loc: ["body", "items", 0, "quantity"], msg: "Field required" },
        ],
      }),
    );
    const err = await new HttpClient(BASE).post("/api/x", {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(422);
    expect((err as ApiError).message).toBe("price: Input should be >= 0; items > 0 > quantity: Field required");
  });

  it("uses a string detail as the message and reports network failure as ApiError(0)", async () => {
    fetchMock.mockResolvedValueOnce(json(409, { detail: "Taken" }));
    await expect(new HttpClient(BASE).get("/api/x")).rejects.toMatchObject({ status: 409, message: "Taken" });
    fetchMock.mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(new HttpClient(BASE).get("/api/x")).rejects.toMatchObject({ status: 0 });
  });

  it("returns undefined for 204 and sends JSON bodies", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(new HttpClient(BASE).del("/api/x/1")).resolves.toBeUndefined();
    fetchMock.mockResolvedValue(json(200, {}));
    await new HttpClient(BASE).patch("/api/x/1", { a: 1 });
    const init = fetchMock.mock.calls[1][1];
    expect(init.method).toBe("PATCH");
    expect(init.body).toBe('{"a":1}');
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
  });

  describe("getPage", () => {
    it("reads the total from X-Total-Count", async () => {
      fetchMock.mockResolvedValue(json(200, [{ id: 1 }, { id: 2 }], { "X-Total-Count": "57" }));
      const page = await new HttpClient(BASE).getPage("/api/x", { limit: 2, offset: 4 });
      expect(page).toEqual({ items: [{ id: 1 }, { id: 2 }], total: 57 });
    });

    it("falls back to shown + 1 when the header is missing and the page is full", async () => {
      fetchMock.mockResolvedValue(json(200, [{ id: 1 }, { id: 2 }]));
      const api = new HttpClient(BASE);
      expect((await api.getPage("/api/x", { limit: 2, offset: 4 })).total).toBe(7);
      fetchMock.mockResolvedValue(json(200, [{ id: 1 }]));
      expect((await api.getPage("/api/x", { limit: 2, offset: 4 })).total).toBe(5);
    });

    it("getWithTotal falls back using the report's entries", async () => {
      fetchMock.mockResolvedValue(json(200, { entries: [{ id: 1 }, { id: 2 }] }));
      const r = await new HttpClient(BASE).getWithTotal("/api/x", { limit: 2 });
      expect(r.total).toBe(3);
    });
  });
});

describe("resolveMediaUrl / getApi", () => {
  it("joins relative paths to the API base and leaves absolute, data and file URIs alone", () => {
    process.env.EXPO_PUBLIC_API_URL = "https://api.example.com/";
    expect(resolveMediaUrl("/uploads/a.webp")).toBe("https://api.example.com/uploads/a.webp");
    expect(resolveMediaUrl("https://cdn.x/a.png")).toBe("https://cdn.x/a.png");
    expect(resolveMediaUrl("data:image/png;base64,AAA")).toBe("data:image/png;base64,AAA");
    expect(resolveMediaUrl("file:///a/b.jpg")).toBe("file:///a/b.jpg");
    expect(resolveMediaUrl(null)).toBeNull();
  });

  it("leaves paths alone with no API base (demo data)", () => {
    expect(resolveMediaUrl("/uploads/a.webp")).toBe("/uploads/a.webp");
  });

  it("getApi is memoised, mock without URL, http with URL, and resettable", () => {
    const a = getApi();
    expect(a).toBeInstanceOf(MockClient);
    expect(getApi()).toBe(a);
    process.env.EXPO_PUBLIC_API_URL = BASE;
    expect(getApi()).toBe(a);
    __resetApiForTests();
    expect(getApi()).toBeInstanceOf(HttpClient);
  });
});

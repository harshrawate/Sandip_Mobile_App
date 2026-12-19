import type { ApiClient, QueryParams, UploadForm } from "../api/client";
import {
  getRefreshToken,
  getAccessToken,
  logoutOnce,
  notifyTokens,
  saveTokens,
} from "../api/tokenStore";
import type { AuthTokens, Paged } from "../api/types";
import { ApiError } from "../lib/errors";
import { DEFAULT_ACCESS_TTL_MS, DEFAULT_REFRESH_TTL_MS, authenticate, tryAuthenticate, type TokenTtl } from "./auth";
import type { Db } from "./db";
import { registerAllRoutes } from "./routes";
import { Router, isFileResult, type HttpMethod, type RouteHandler, type RouteOptions } from "./router";
import { createSeededDb } from "./seed";

export interface MockClientOptions {
  /** Simulated network delay per request; tests pass 0. */
  latencyMs?: number;
  /** How long a fake access token stays valid (default 15 minutes). */
  accessTtlMs?: number;
  refreshTtlMs?: number;
}

// A 401 here is a real answer; refreshing would loop (same list as HttpClient).
const NO_REFRESH_PATHS = ["/api/auth/login", "/api/auth/refresh"];

// JSON round trip, like the wire: Blobs/Files/Dates in a body are NOT preserved, so routes must not expect them
// (uploads pass file URIs instead).
const clone = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

/**
 * In-memory stand-in for the backend: same paths, shapes, errors and role rules, plus the same
 * 401 -> refresh -> retry behaviour as `HttpClient`, so the app runs without a server.
 * The mock and its seed data ship in production builds by design (demo mode when EXPO_PUBLIC_API_URL is unset).
 */
export class MockClient implements ApiClient {
  readonly db: Db = createSeededDb();
  readonly router = new Router();
  private latencyMs: number;
  private ttl: TokenTtl;
  private refreshing: Promise<"ok" | "rejected"> | null = null;

  constructor(opts: MockClientOptions = {}) {
    this.latencyMs = opts.latencyMs ?? 300;
    this.ttl = {
      accessTtlMs: opts.accessTtlMs ?? DEFAULT_ACCESS_TTL_MS,
      refreshTtlMs: opts.refreshTtlMs ?? DEFAULT_REFRESH_TTL_MS,
    };
    registerAllRoutes(this.router, () => this.ttl);
  }

  /** Add a route (tests and later route modules). Same as `router.register`. */
  register(method: HttpMethod, pattern: string, handler: RouteHandler, opts?: RouteOptions): void {
    this.router.register(method, pattern, handler, opts);
  }

  /** Put the database back to the seed data (id sequences included). */
  reset(): void {
    Object.assign(this.db, createSeededDb());
  }

  /**
   * One request without the refresh/retry layer: what a single HTTP call to the backend would answer.
   * Throws `ApiError` for non-2xx. `total` is the X-Total-Count equivalent when the route set one.
   */
  async dispatch(method: HttpMethod, path: string, body?: unknown, params?: QueryParams): Promise<{ data: unknown; total?: number }> {
    if (this.latencyMs > 0) await new Promise((r) => setTimeout(r, this.latencyMs));
    const [pathname, search = ""] = path.split("?");
    const query: Record<string, string> = {};
    new URLSearchParams(search).forEach((v, k) => (query[k] = v));
    for (const [k, v] of Object.entries(params ?? {})) {
      if (v !== undefined && v !== null && v !== "") query[k] = String(v);
    }

    const m = this.router.match(method, pathname);
    if (m === null) throw new ApiError(404, "Not Found");
    if (m === "method") throw new ApiError(405, "Method Not Allowed");
    const { route, params: pathParams } = m;

    const token = getAccessToken();
    let user = null;
    if (route.roles) {
      user = authenticate(this.db, token);
      if (route.roles.length > 0 && !route.roles.includes(user.role)) throw new ApiError(403, "Forbidden");
    } else {
      user = tryAuthenticate(this.db, token);
    }

    let total: number | undefined;
    const data = await route.handler({
      params: pathParams,
      query,
      body: clone(body),
      user,
      db: this.db,
      setTotal: (n) => {
        total = n;
      },
    });
    return { data: clone(data), total };
  }

  private async doRefresh(): Promise<"ok" | "rejected"> {
    const rt = await getRefreshToken();
    if (!rt) return "rejected";
    try {
      const { data } = await this.dispatch("POST", "/api/auth/refresh", { refresh_token: rt });
      const t = data as AuthTokens;
      await saveTokens(t);
      notifyTokens(t);
      return "ok";
    } catch {
      return "rejected";
    }
  }

  private refreshOnce(): Promise<"ok" | "rejected"> {
    this.refreshing ??= this.doRefresh()
      .then(async (r) => {
        if (r === "rejected") await logoutOnce();
        return r;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  private async request(method: HttpMethod, path: string, body?: unknown, params?: QueryParams) {
    try {
      return await this.dispatch(method, path, body, params);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401 || NO_REFRESH_PATHS.includes(path.split("?")[0])) throw e;
      if ((await this.refreshOnce()) === "rejected") throw e;
      try {
        return await this.dispatch(method, path, body, params);
      } catch (e2) {
        if (e2 instanceof ApiError && e2.status === 401) await logoutOnce();
        throw e2;
      }
    }
  }

  async get<T>(path: string, params?: QueryParams): Promise<T> {
    return (await this.request("GET", path, undefined, params)).data as T;
  }

  async getWithTotal<T>(path: string, params?: QueryParams): Promise<{ data: T; total: number }> {
    const { data, total } = await this.request("GET", path, undefined, params);
    const len = Array.isArray(data) ? data.length : 0;
    // Like HttpClient with a missing X-Total-Count header, a route that never calls setTotal falls back to the page length.
    return { data: data as T, total: total ?? len };
  }

  async getPage<T>(path: string, params?: QueryParams): Promise<Paged<T>> {
    const { data, total } = await this.getWithTotal<T[]>(path, params);
    return { items: data, total };
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return (await this.request("POST", path, body)).data as T;
  }
  async patch<T>(path: string, body?: unknown): Promise<T> {
    return (await this.request("PATCH", path, body)).data as T;
  }
  async put<T>(path: string, body?: unknown): Promise<T> {
    return (await this.request("PUT", path, body)).data as T;
  }
  async del(path: string): Promise<void> {
    await this.request("DELETE", path);
  }

  /** Routes receive the `UploadForm` as their body (file URIs are kept, nothing is copied). */
  async upload<T>(path: string, form: UploadForm): Promise<T> {
    return (await this.request("POST", path, form)).data as T;
  }

  /** Answers 404 until a route returns `fileResult(...)` (the invoice PDF route does, Task 15). */
  async download(path: string): Promise<{ uri: string; filename: string }> {
    const { data } = await this.request("GET", path);
    if (!isFileResult(data)) throw new ApiError(404, "Not Found");
    return { uri: data.uri, filename: data.filename };
  }
}

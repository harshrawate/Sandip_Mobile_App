import { Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import { ApiError } from "../lib/errors";
import type { ApiClient, QueryParams, UploadForm } from "./client";
import {
  getAccessToken,
  getRefreshToken,
  logoutOnce,
  notifyTokens,
  saveTokens,
} from "./tokenStore";
import type { AuthTokens, Paged } from "./types";

const NETWORK_MESSAGE = "Could not reach the server. Check your connection and try again.";

function queryString(params?: QueryParams): string {
  if (!params) return "";
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    q.append(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** FastAPI validation errors are `[{ loc: [...], msg }]`; render them as "field: message; ...". */
export function detailMessage(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const parts = detail.map((x: { loc?: unknown[]; msg?: unknown }) => {
      const where = (x.loc ?? []).filter((p) => p !== "body").join(" > ");
      return where ? `${where}: ${String(x.msg)}` : String(x.msg);
    });
    if (parts.length) return parts.join("; ");
  }
  return fallback;
}

type RefreshResult = { kind: "ok" } | { kind: "rejected" } | { kind: "transient"; error: ApiError };

// These never trigger a refresh (a 401 there is a real answer, and refreshing would loop).
const NO_REFRESH_PATHS = ["/api/auth/login", "/api/auth/refresh"];

export class HttpClient implements ApiClient {
  private refreshing: Promise<RefreshResult> | null = null;

  constructor(private readonly base: string) {
    this.base = base.replace(/\/+$/, "");
  }

  /** ok: new tokens saved. rejected: server refused the token (4xx except 408/429) or none stored. transient: offline/429/5xx. */
  private async doRefresh(): Promise<RefreshResult> {
    const rt = await getRefreshToken();
    if (!rt) return { kind: "rejected" };
    let res: Response;
    try {
      res = await fetch(`${this.base}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: rt }),
      });
    } catch {
      return { kind: "transient", error: new ApiError(0, NETWORK_MESSAGE) };
    }
    // A bad or revoked token ends the session; offline, 408, 429 and 5xx are transient.
    if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) return { kind: "rejected" };
    if (!res.ok) {
      return { kind: "transient", error: new ApiError(res.status, res.statusText || `Request failed (${res.status})`) };
    }
    try {
      const data = (await res.json()) as AuthTokens;
      await saveTokens(data);
      notifyTokens(data);
      return { kind: "ok" };
    } catch {
      return { kind: "transient", error: new ApiError(0, NETWORK_MESSAGE) };
    }
  }

  /** One shared in-flight refresh for all parallel 401s; only a rejected token ends the session. */
  private refreshOnce(): Promise<RefreshResult> {
    this.refreshing ??= this.doRefresh()
      .then(async (r) => {
        if (r.kind === "rejected") await logoutOnce();
        return r;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  private async send(method: string, path: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = {};
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    try {
      return await fetch(`${this.base}${path}`, { method, headers, body: payload });
    } catch {
      throw new ApiError(0, NETWORK_MESSAGE);
    }
  }

  private async requestRaw(method: string, path: string, body?: unknown): Promise<Response> {
    let res = await this.send(method, path, body);
    if (res.status === 401 && !NO_REFRESH_PATHS.includes(path.split("?")[0])) {
      const r = await this.refreshOnce();
      if (r.kind === "transient") throw r.error;
      if (r.kind === "ok") {
        res = await this.send(method, path, body);
        if (res.status === 401) await logoutOnce();
      }
    }
    if (!res.ok) {
      let msg = res.statusText || `Request failed (${res.status})`;
      let detail: unknown;
      try {
        const d = (await res.json()) as { detail?: unknown };
        detail = d?.detail;
        msg = detailMessage(detail, msg);
      } catch {
        /* body is not JSON */
      }
      throw new ApiError(res.status, msg, detail);
    }
    return res;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.requestRaw(method, path, body);
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  get<T>(path: string, params?: QueryParams): Promise<T> {
    return this.request<T>("GET", path + queryString(params));
  }

  async getWithTotal<T>(path: string, params?: QueryParams): Promise<{ data: T; total: number }> {
    const res = await this.requestRaw("GET", path + queryString(params));
    const data = (await res.json()) as T;
    const header = res.headers.get("X-Total-Count");
    const n = Number(header);
    if (header !== null && header !== "" && Number.isFinite(n)) return { data, total: n };
    // Header stripped by a proxy: assume one more row exists when the page came back full, so "Load more"
    // stays available instead of showing "of 0".
    const rows = Array.isArray(data) ? data : (data as { entries?: unknown[] } | null)?.entries;
    const len = Array.isArray(rows) ? rows.length : 0;
    const limit = Number(params?.limit ?? 0);
    const offset = Number(params?.offset ?? 0);
    return { data, total: offset + len + (limit > 0 && len >= limit ? 1 : 0) };
  }

  async getPage<T>(path: string, params?: QueryParams): Promise<Paged<T>> {
    const { data, total } = await this.getWithTotal<T[]>(path, params);
    return { items: data, total };
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("POST", path, body);
  }
  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("PATCH", path, body);
  }
  put<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("PUT", path, body);
  }
  async del(path: string): Promise<void> {
    await this.request<void>("DELETE", path);
  }

  async upload<T>(path: string, form: UploadForm): Promise<T> {
    const data = new FormData();
    for (const [k, v] of Object.entries(form.fields ?? {})) data.append(k, v);
    for (const f of form.files) {
      const filename = f.filename ?? (f.uri.split(/[\\/]/).pop() || "upload");
      if (Platform.OS === "web") {
        const blob = await (await fetch(f.uri)).blob();
        data.append(f.name, blob, filename);
      } else {
        // React Native reads the file from the URI when the request is sent.
        data.append(f.name, { uri: f.uri, name: filename, type: f.mime } as unknown as Blob);
      }
    }
    return this.request<T>("POST", path, data);
  }

  /** On web the returned uri is a blob: URL; the caller must `URL.revokeObjectURL` it when done. */
  async download(path: string): Promise<{ uri: string; filename: string }> {
    const res = await this.requestRaw("GET", path);
    const cd = res.headers.get("Content-Disposition") ?? "";
    const raw = /filename="?([^";]+)"?/i.exec(cd)?.[1] ?? (path.split("?")[0].split("/").pop() || "download");
    let filename = raw.replace(/[\\/]/g, "_");
    if (filename === "" || filename === "." || filename === "..") {
      const last = (path.split("?")[0].split("/").pop() ?? "").replace(/[\\/]/g, "_");
      filename = last && last !== "." && last !== ".." ? last : "download";
    }
    if (Platform.OS === "web") {
      return { uri: URL.createObjectURL(await res.blob()), filename };
    }
    const file = new File(Paths.cache, filename);
    file.create({ overwrite: true });
    file.write(new Uint8Array(await res.arrayBuffer()));
    return { uri: file.uri, filename };
  }
}

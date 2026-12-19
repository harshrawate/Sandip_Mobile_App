import { Asset } from "expo-asset";
import { HttpClient } from "./httpClient";
import { DEMO_SCHEME, demoAsset } from "../mock/images";
import { MockClient } from "../mock/MockClient";
import type { Paged } from "./types";

export type QueryValue = string | number | boolean | null | undefined;
export type QueryParams = Record<string, QueryValue>;

export interface UploadFile {
  /** Form field name the backend expects (`file`). */
  name: string;
  /** Local file URI (file://, content://, or a blob/data URI on web). */
  uri: string;
  mime: string;
  /** Defaults to the last path segment of `uri`. */
  filename?: string;
}

export interface UploadForm {
  fields?: Record<string, string>;
  files: UploadFile[];
}

/** The only thing screens talk to; `getApi()` hands out the mock or the real HTTP client. */
export interface ApiClient {
  get<T>(path: string, params?: QueryParams): Promise<T>;
  /** GET a paged list; `total` comes from X-Total-Count (or an estimate when the header is missing). */
  getPage<T>(path: string, params?: QueryParams): Promise<Paged<T>>;
  /** Like `getPage` for bodies that are not a bare array (e.g. the stock report's `entries`). */
  getWithTotal<T>(path: string, params?: QueryParams): Promise<{ data: T; total: number }>;
  post<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  del(path: string): Promise<void>;
  upload<T>(path: string, form: UploadForm): Promise<T>;
  /** Download a binary (e.g. invoice PDF) to a local file. */
  download(path: string): Promise<{ uri: string; filename: string }>;
}

/** API base URL, without a trailing slash; empty when running on demo data. */
export function apiBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
}

/** Join a relative `/uploads/...` path to the API base; absolute, data: and file: URIs pass through; `asset://demo/<name>` resolves to the bundled demo image. */
export function resolveMediaUrl(path: string): string;
export function resolveMediaUrl(path: string | null | undefined): string | null;
export function resolveMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith(DEMO_SCHEME)) {
    // Bundled demo image: resolve to a URI the Image component can load offline.
    // expo-asset works on native and web (react-native-web has no Image.resolveAssetSource).
    try {
      const asset = demoAsset(path);
      if (typeof asset === "number" || (asset && typeof asset === "object" && !Array.isArray(asset))) {
        const uri = Asset.fromModule(asset as number).uri;
        if (uri) return uri;
      }
    } catch {
      /* fall through to the raw path */
    }
    return path;
  }
  if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) return path;
  const base = apiBaseUrl();
  if (!base) return path;
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
}

let instance: ApiClient | null = null;

/** The app's API client: HttpClient when EXPO_PUBLIC_API_URL is set, otherwise the in-memory MockClient. */
export function getApi(): ApiClient {
  if (!instance) {
    const base = apiBaseUrl();
    instance = base ? new HttpClient(base) : new MockClient();
  }
  return instance;
}

/** True when the app runs on the in-memory demo backend (no EXPO_PUBLIC_API_URL). */
export function isMockMode(): boolean {
  return getApi() instanceof MockClient;
}

export function __resetApiForTests(): void {
  instance = null;
}

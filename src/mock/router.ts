import type { Role } from "../api/types";
import type { Db, DbUser } from "./db";

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/** What a route handler receives. */
export interface RouteCtx {
  /** Path params, e.g. `{ slug }` for `/api/products/:slug`. */
  params: Record<string, string>;
  /** Query string values (strings, like the wire). */
  query: Record<string, string>;
  /** Parsed JSON body, or the `UploadForm` for `upload()` calls. */
  body: unknown;
  /** The authenticated user; null for anonymous callers on public routes. */
  user: DbUser | null;
  db: Db;
  /** Sets the X-Total-Count equivalent returned through `getPage` / `getWithTotal`. */
  setTotal(total: number): void;
}

export type RouteHandler = (ctx: RouteCtx) => unknown | Promise<unknown>;

/** Returned by a handler to answer `download()` calls. */
export interface FileResult {
  __file: true;
  uri: string;
  filename: string;
}
export const fileResult = (uri: string, filename: string): FileResult => ({ __file: true, uri, filename });
export const isFileResult = (v: unknown): v is FileResult => !!v && typeof v === "object" && (v as FileResult).__file === true;

export interface RouteOptions {
  /**
   * Omitted: public route (anonymous allowed). Given: 401 unless signed in, then 403 unless the user's role
   * is listed. An empty list means "any signed-in user".
   */
  roles?: Role[];
}

export const STAFF: Role[] = ["admin", "employee"];
export const ADMIN: Role[] = ["admin"];
export const ANY_USER: Role[] = [];

export interface Route {
  method: HttpMethod;
  pattern: string;
  segments: string[];
  handler: RouteHandler;
  roles?: Role[];
}

export type Match = { route: Route; params: Record<string, string> };

/**
 * Route table. A route module is a function `(r: Router) => void` that calls `r.register(...)`;
 * adding one is one import + one call in `routes/index.ts`. Patterns use `:name` params; when several routes
 * match, the one with the most literal segments wins, so `/products/brands` beats `/products/:slug`.
 */
export class Router {
  private routes: Route[] = [];

  register(method: HttpMethod, pattern: string, handler: RouteHandler, opts: RouteOptions = {}): void {
    this.routes.push({ method, pattern, segments: split(pattern), handler, roles: opts.roles });
  }

  /** Best match for the method, `"method"` if the path exists only under other methods, else null. */
  match(method: HttpMethod, path: string): Match | "method" | null {
    const parts = split(path);
    let best: Match | null = null;
    let bestLiterals = -1;
    let pathExists = false;
    for (const route of this.routes) {
      const params = matchSegments(route.segments, parts);
      if (!params) continue;
      pathExists = true;
      if (route.method !== method) continue;
      const literals = route.segments.filter((s) => !s.startsWith(":")).length;
      if (literals > bestLiterals) {
        best = { route, params };
        bestLiterals = literals;
      }
    }
    return best ?? (pathExists ? "method" : null);
  }
}

function split(p: string): string[] {
  return p.split("/").filter(Boolean);
}

function matchSegments(pattern: string[], parts: string[]): Record<string, string> | null {
  if (pattern.length !== parts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i].startsWith(":")) {
      try {
        params[pattern[i].slice(1)] = decodeURIComponent(parts[i]);
      } catch {
        return null;
      }
    } else if (pattern[i] !== parts[i]) return null;
  }
  return params;
}

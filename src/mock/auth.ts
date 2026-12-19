import { ApiError } from "../lib/errors";
import type { Db, DbUser } from "./db";

// `mock-<kind>-<userId>-<expiresAtMs>[-<tokenVersion>]`; the version is left off while it is 0 (the backend's token_version claim).
const ACCESS = /^mock-access-(\d+)-(\d+)(?:-(\d+))?$/;
const REFRESH = /^mock-refresh-(\d+)-(\d+)(?:-(\d+))?$/;

export const DEFAULT_ACCESS_TTL_MS = 15 * 60 * 1000;
export const DEFAULT_REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface TokenTtl {
  accessTtlMs: number;
  refreshTtlMs: number;
}

const versionSuffix = (version: number): string => (version ? `-${version}` : "");
export const accessToken = (userId: number, ttl: TokenTtl, version = 0, now = Date.now()): string => `mock-access-${userId}-${now + ttl.accessTtlMs}${versionSuffix(version)}`;
export const refreshToken = (userId: number, ttl: TokenTtl, version = 0, now = Date.now()): string => `mock-refresh-${userId}-${now + ttl.refreshTtlMs}${versionSuffix(version)}`;

/** Claims of a well-formed, unexpired token of the given kind, else null. */
export function parseClaims(token: string, kind: "access" | "refresh", now = Date.now()): { id: number; version: number } | null {
  const m = (kind === "access" ? ACCESS : REFRESH).exec(token);
  if (!m || Number(m[2]) <= now) return null;
  return { id: Number(m[1]), version: Number(m[3] ?? 0) };
}

/** User id of a well-formed, unexpired token of the given kind, else null. */
export function parseToken(token: string, kind: "access" | "refresh", now = Date.now()): number | null {
  return parseClaims(token, kind, now)?.id ?? null;
}

/** The user a token of this kind belongs to: unexpired, known, active and issued at the user's current token_version. */
export function userForToken(db: Db, token: string | null, kind: "access" | "refresh"): DbUser | undefined {
  const c = token ? parseClaims(token, kind) : null;
  const user = c ? db.users.find((u) => u.id === c.id) : undefined;
  return user && c && user.is_active && user.token_version === c.version ? user : undefined;
}

/** Like the backend's `current_user`: 401 for no/bad/expired token, unknown user or inactive account. */
export function authenticate(db: Db, token: string | null): DbUser {
  const user = userForToken(db, token, "access");
  if (!user) throw new ApiError(401, "Not authenticated");
  return user;
}

/** Same check without throwing, for public routes that may personalise for a signed-in user. */
export function tryAuthenticate(db: Db, token: string | null): DbUser | null {
  try {
    return authenticate(db, token);
  } catch {
    return null;
  }
}

/** Public part of a stored user (never the password). */
export function publicUser(u: DbUser) {
  return { id: u.id, name: u.name, email: u.email, role: u.role, is_active: u.is_active };
}

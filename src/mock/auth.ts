import { ApiError } from "../lib/errors";
import type { Db, DbUser } from "./db";

const ACCESS = /^mock-access-(\d+)-(\d+)$/;
const REFRESH = /^mock-refresh-(\d+)-(\d+)$/;

export const DEFAULT_ACCESS_TTL_MS = 15 * 60 * 1000;
export const DEFAULT_REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface TokenTtl {
  accessTtlMs: number;
  refreshTtlMs: number;
}

export const accessToken = (userId: number, ttl: TokenTtl, now = Date.now()): string => `mock-access-${userId}-${now + ttl.accessTtlMs}`;
export const refreshToken = (userId: number, ttl: TokenTtl, now = Date.now()): string => `mock-refresh-${userId}-${now + ttl.refreshTtlMs}`;

/** User id of a well-formed, unexpired token of the given kind, else null. */
export function parseToken(token: string, kind: "access" | "refresh", now = Date.now()): number | null {
  const m = (kind === "access" ? ACCESS : REFRESH).exec(token);
  if (!m) return null;
  return Number(m[2]) > now ? Number(m[1]) : null;
}

/** Like the backend's `current_user`: 401 for no/bad/expired token, unknown user or inactive account. */
export function authenticate(db: Db, token: string | null): DbUser {
  const id = token ? parseToken(token, "access") : null;
  const user = id === null ? undefined : db.users.find((u) => u.id === id);
  if (!user || !user.is_active) throw new ApiError(401, "Not authenticated");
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

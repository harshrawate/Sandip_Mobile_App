import type { AuthTokens } from "../../api/types";
import { ApiError } from "../../lib/errors";
import { accessToken, parseToken, publicUser, refreshToken, type TokenTtl } from "../auth";
import type { DbUser } from "../db";
import { ANY_USER, type Router } from "../router";
import { bodyObject, missing, unprocessable, wrongType } from "../validation";

function tokensFor(u: DbUser, ttl: TokenTtl): AuthTokens {
  return { access_token: accessToken(u.id, ttl), refresh_token: refreshToken(u.id, ttl), user: publicUser(u) };
}

function requireString(b: Record<string, unknown>, field: string): string {
  if (b[field] === undefined) throw unprocessable([missing(field)]);
  if (typeof b[field] !== "string") throw unprocessable([wrongType(field, "string")]);
  return b[field] as string;
}

export function registerAuthRoutes(r: Router, ttl: () => TokenTtl): void {
  r.register("POST", "/api/auth/login", ({ db, body }) => {
    const b = bodyObject(body);
    const errors = [];
    if (b.email === undefined) errors.push(missing("email"));
    else if (typeof b.email !== "string") errors.push(wrongType("email", "string"));
    if (b.password === undefined) errors.push(missing("password"));
    else if (typeof b.password !== "string") errors.push(wrongType("password", "string"));
    if (errors.length) throw unprocessable(errors);
    const email = (b.email as string).trim().toLowerCase();
    const user = db.users.find((u) => u.email === email);
    if (!user || user.password !== b.password || !user.is_active) throw new ApiError(401, "Invalid email or password");
    return tokensFor(user, ttl());
  });

  r.register("POST", "/api/auth/refresh", ({ db, body }) => {
    const token = requireString(bodyObject(body), "refresh_token");
    const id = parseToken(token, "refresh");
    const user = id === null ? undefined : db.users.find((u) => u.id === id);
    if (!user || !user.is_active) throw new ApiError(401, "Invalid refresh token");
    return tokensFor(user, ttl());
  });

  r.register("GET", "/api/auth/me", ({ user }) => publicUser(user as DbUser), { roles: ANY_USER });
}

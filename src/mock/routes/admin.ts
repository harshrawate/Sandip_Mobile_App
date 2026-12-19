import { ADMIN, STAFF, type Router } from "../router";

/** Tiny role-gated stubs so the 403 path can be exercised before the real admin routes exist. */
export function registerAdminRoutes(r: Router): void {
  r.register("GET", "/api/admin/ping", () => ({ ok: true }), { roles: STAFF });
  r.register("GET", "/api/admin/admin-only", () => ({ ok: true }), { roles: ADMIN });
}

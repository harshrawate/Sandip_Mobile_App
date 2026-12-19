import { ApiError } from "../../lib/errors";
import type { DbUser, Db } from "../db";
import { nextId } from "../db";
import { publicUser } from "../auth";
import { ADMIN, type Router } from "../router";
import { bodyObject, fieldError, missing, unprocessable, type FieldError } from "../validation";
import { text } from "./products";

function userId(raw: string): number {
  if (!/^\d+$/.test(raw)) throw unprocessable([fieldError(["path", "user_id"], "Input should be a valid integer, unable to parse string as an integer", "int_parsing")]);
  return Number(raw);
}

/** Admins and employees only; customers-as-users (role "user") are not staff. */
function staff(db: Db, id: number): DbUser {
  const u = db.users.find((x) => x.id === id);
  if (!u || u.role === "user") throw new ApiError(404, "Employee not found");
  return u;
}

const emailTaken = (db: Db, email: string, exceptId?: number): boolean => db.users.some((u) => u.email === email && u.id !== exceptId);

/** Backend `normalize_email`, then the length rule of the schema. */
function email(b: Record<string, unknown>, errors: FieldError[]): string | undefined {
  const raw = text(b, "email", 255, errors, 3);
  return raw?.trim().toLowerCase();
}

function password(b: Record<string, unknown>, errors: FieldError[]): string | undefined {
  if (b.password === undefined) {
    errors.push(missing("password"));
    return undefined;
  }
  return text(b, "password", 128, errors, 8);
}

/** The deactivation guards of `PATCH /api/employees/{id}`: own account first, then the last active admin. */
export function assertCanDeactivate(db: Db, caller: DbUser, target: DbUser): void {
  if (target.id === caller.id) throw new ApiError(400, "You cannot deactivate your own account");
  if (target.role === "admin" && target.is_active) {
    // The caller is an active admin in every real request, so the last-admin case needs a caller that is not one
    // (the backend counts the other active admins in the table, caller included).
    const others =
      db.users.some((u) => u.role === "admin" && u.is_active && u.id !== target.id) ||
      (caller.role === "admin" && caller.is_active && caller.id !== target.id);
    if (!others) throw new ApiError(400, "Cannot deactivate the last active admin");
  }
}

/** Mirrors backend/app/routers/employees.py. */
export function registerEmployeeRoutes(r: Router): void {
  r.register("GET", "/api/employees", ({ db }) => db.users.filter((u) => u.role !== "user").sort((a, b) => a.id - b.id).map(publicUser), { roles: ADMIN });

  r.register(
    "POST",
    "/api/employees",
    ({ db, body }) => {
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      const name = b.name === undefined ? (errors.push(missing("name")), undefined) : text(b, "name", 120, errors, 1);
      const mail = b.email === undefined ? (errors.push(missing("email")), undefined) : email(b, errors);
      const pw = password(b, errors);
      if (errors.length) throw unprocessable(errors);
      if (emailTaken(db, mail as string)) throw new ApiError(409, "Email already in use");
      const u: DbUser = {
        id: nextId(db, "users"), name: name as string, email: mail as string, password: pw as string,
        role: "employee", is_active: true, token_version: 0,
      };
      db.users.push(u);
      return publicUser(u);
    },
    { roles: ADMIN },
  );

  r.register(
    "PATCH",
    "/api/employees/:id",
    ({ db, params, body, user }) => {
      const id = userId(params.id);
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      const given = (k: string) => b[k] !== undefined && b[k] !== null;
      const name = given("name") ? text(b, "name", 120, errors, 1) : undefined;
      const mail = given("email") ? email(b, errors) : undefined;
      let active: boolean | undefined;
      if (given("is_active")) {
        if (typeof b.is_active === "boolean") active = b.is_active;
        else errors.push(fieldError(["body", "is_active"], "Input should be a valid boolean", "bool_type"));
      }
      if (errors.length) throw unprocessable(errors);
      const target = staff(db, id);
      const caller = user as DbUser;
      if (active === false) assertCanDeactivate(db, caller, target);
      if (mail !== undefined && emailTaken(db, mail, target.id)) throw new ApiError(409, "Email already in use");
      if (name !== undefined) target.name = name;
      if (mail !== undefined) target.email = mail;
      if (active !== undefined) {
        if (!active && target.is_active) target.token_version += 1; // revoke tokens issued before deactivation
        target.is_active = active;
      }
      return publicUser(target);
    },
    { roles: ADMIN },
  );

  r.register(
    "POST",
    "/api/employees/:id/reset-password",
    ({ db, params, body }) => {
      const id = userId(params.id);
      const b = bodyObject(body);
      const errors: FieldError[] = [];
      const pw = password(b, errors);
      if (errors.length) throw unprocessable(errors);
      const target = staff(db, id);
      target.password = pw as string;
      target.token_version += 1; // sign the employee out everywhere
      return publicUser(target);
    },
    { roles: ADMIN },
  );
}

import { MockClient } from "./MockClient";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens, User } from "../api/types";
import { assertCanDeactivate } from "./routes/employees";
import { DEMO_ADMIN, DEMO_STAFF } from "./seed";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

beforeEach(() => __resetTokensForTests());

async function signedIn(creds = DEMO_ADMIN) {
  const api = new MockClient({ latencyMs: 0 });
  const t = await api.post<AuthTokens>("/api/auth/login", creds);
  await saveTokens(t);
  return { api, t };
}

describe("mock employees", () => {
  it("needs sign-in; employees get 403 on every route", async () => {
    const anon = new MockClient({ latencyMs: 0 });
    await expect(anon.get("/api/employees")).rejects.toMatchObject({ status: 401 });
    const { api } = await signedIn(DEMO_STAFF);
    await expect(api.get("/api/employees")).rejects.toMatchObject({ status: 403 });
    await expect(api.post("/api/employees", { name: "A", email: "a@b.c", password: "12345678" })).rejects.toMatchObject({ status: 403 });
    await expect(api.patch("/api/employees/2", { name: "A" })).rejects.toMatchObject({ status: 403 });
    await expect(api.post("/api/employees/2/reset-password", { password: "12345678" })).rejects.toMatchObject({ status: 403 });
  });

  it("lists admins and employees by id without passwords", async () => {
    const { api } = await signedIn();
    const list = await api.get<User[]>("/api/employees");
    expect(list.map((u) => u.id)).toEqual([1, 2]);
    expect(JSON.stringify(list)).not.toContain("password");
  });

  it("creates an active employee with a normalised email; validates; 409 on duplicate", async () => {
    const { api } = await signedIn();
    const u = await api.post<User>("/api/employees", { name: "New Hire", email: "  New@Shop.Test ", password: "longenough" });
    expect(u).toMatchObject({ name: "New Hire", email: "new@shop.test", role: "employee", is_active: true });
    expect(await api.post<AuthTokens>("/api/auth/login", { email: "new@shop.test", password: "longenough" })).toBeTruthy();
    await expect(api.post("/api/employees", { name: "Dup", email: "NEW@shop.test", password: "longenough" })).rejects.toMatchObject({ status: 409, message: "Email already in use" });
    await expect(api.post("/api/employees", { name: "X", email: "x@y.z", password: "short" })).rejects.toMatchObject({ status: 422 });
    await expect(api.post("/api/employees", { name: "", email: "x@y.z", password: "longenough" })).rejects.toMatchObject({ status: 422 });
    await expect(api.post("/api/employees", { name: "X", email: "ab", password: "longenough" })).rejects.toMatchObject({ status: 422 });
    await expect(api.post("/api/employees", { name: "X" })).rejects.toMatchObject({ status: 422 });
  });

  it("patch edits name and email only when sent; 404 unknown; 409 duplicate email", async () => {
    const { api } = await signedIn();
    expect(await api.patch<User>("/api/employees/2", { name: "Renamed" })).toMatchObject({ name: "Renamed", email: DEMO_STAFF.email });
    expect(await api.patch<User>("/api/employees/2", { email: "Other@Shop.test" })).toMatchObject({ email: "other@shop.test" });
    await expect(api.patch("/api/employees/2", { email: DEMO_ADMIN.email })).rejects.toMatchObject({ status: 409 });
    await expect(api.patch("/api/employees/99", { name: "A" })).rejects.toMatchObject({ status: 404, message: "Employee not found" });
  });

  it("blocks self-deactivation (400) but lets an admin deactivate another admin", async () => {
    const { api } = await signedIn();
    await expect(api.patch("/api/employees/1", { is_active: false })).rejects.toMatchObject({ status: 400, message: "You cannot deactivate your own account" });
    expect(api.db.users[0].is_active).toBe(true);
    const second = await api.post<User>("/api/employees", { name: "Second", email: "second@shop.test", password: "longenough" });
    api.db.users.find((u) => u.id === second.id)!.role = "admin";
    expect((await api.patch<User>(`/api/employees/${second.id}`, { is_active: false })).is_active).toBe(false);
    expect((await api.patch<User>(`/api/employees/${second.id}`, { is_active: true })).is_active).toBe(true);
  });

  it("last-admin guard: deactivating the only active admin is a 400 (guard mirrors the backend count of OTHER active admins)", () => {
    const db = new MockClient({ latencyMs: 0 }).db;
    const phantom = { id: 99, name: "P", email: "p@x.y", password: "x", role: "admin" as const, is_active: true, token_version: 0 };
    const [admin] = db.users;
    expect(() => assertCanDeactivate(db, phantom, admin)).not.toThrow(); // phantom is another active admin
    expect(() => assertCanDeactivate(db, { ...phantom, role: "employee" }, admin)).toThrow(expect.objectContaining({ status: 400, message: "Cannot deactivate the last active admin" }));
    expect(() => assertCanDeactivate(db, admin, admin)).toThrow(expect.objectContaining({ status: 400, message: "You cannot deactivate your own account" }));
    expect(() => assertCanDeactivate(db, admin, db.users[1])).not.toThrow(); // employees are never "last admin"
  });

  it("deactivation makes that user's tokens fail with 401 and blocks login; reactivation does not revive old tokens", async () => {
    const { api, t: adminTokens } = await signedIn();
    const staff = await api.post<AuthTokens>("/api/auth/login", DEMO_STAFF);
    await api.patch("/api/employees/2", { is_active: false });
    __resetTokensForTests();
    await saveTokens(staff);
    await expect(api.get("/api/auth/me")).rejects.toMatchObject({ status: 401 });
    await expect(api.post("/api/auth/refresh", { refresh_token: staff.refresh_token })).rejects.toMatchObject({ status: 401 });
    await expect(api.post("/api/auth/login", DEMO_STAFF)).rejects.toMatchObject({ status: 401 });
    __resetTokensForTests();
    await saveTokens(adminTokens);
    await api.patch("/api/employees/2", { is_active: true });
    expect(await api.post<AuthTokens>("/api/auth/login", DEMO_STAFF)).toBeTruthy();
    __resetTokensForTests();
    await saveTokens(staff); // pre-deactivation tokens stay dead (token_version bumped)
    await expect(api.get("/api/auth/me")).rejects.toMatchObject({ status: 401 });
  });

  it("reset-password changes the password and invalidates old access and refresh tokens", async () => {
    const { api, t: adminTokens } = await signedIn();
    const staff = await api.post<AuthTokens>("/api/auth/login", DEMO_STAFF);
    const out = await api.post<User>("/api/employees/2/reset-password", { password: "brandnewpass" });
    expect(out).toMatchObject({ id: 2, is_active: true });
    await expect(api.post("/api/auth/login", DEMO_STAFF)).rejects.toMatchObject({ status: 401 });
    const fresh = await api.post<AuthTokens>("/api/auth/login", { email: DEMO_STAFF.email, password: "brandnewpass" });
    await expect(api.post("/api/auth/refresh", { refresh_token: staff.refresh_token })).rejects.toMatchObject({ status: 401 });
    __resetTokensForTests();
    await saveTokens(staff);
    await expect(api.get("/api/auth/me")).rejects.toMatchObject({ status: 401 });
    __resetTokensForTests();
    await saveTokens(fresh);
    expect((await api.get<User>("/api/auth/me")).id).toBe(2);
    __resetTokensForTests();
    await saveTokens(adminTokens);
    await expect(api.post("/api/employees/99/reset-password", { password: "brandnewpass" })).rejects.toMatchObject({ status: 404 });
    await expect(api.post("/api/employees/2/reset-password", { password: "short" })).rejects.toMatchObject({ status: 422 });
  });
});

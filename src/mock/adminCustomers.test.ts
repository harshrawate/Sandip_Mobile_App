import { MockClient } from "./MockClient";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens, Customer } from "../api/types";
import { DEMO_ADMIN, DEMO_STAFF } from "./seed";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

beforeEach(() => __resetTokensForTests());

async function signedIn(creds = DEMO_STAFF) {
  const api = new MockClient({ latencyMs: 0 });
  await saveTokens(await api.post<AuthTokens>("/api/auth/login", creds));
  return api;
}

describe("mock admin customers", () => {
  it("needs sign-in", async () => {
    const anon = new MockClient({ latencyMs: 0 });
    await expect(anon.get("/api/admin/customers")).rejects.toMatchObject({ status: 401 });
  });

  it("lists by name, by highest dues, and searches name or phone", async () => {
    const api = await signedIn();
    const byName = await api.getPage<Customer>("/api/admin/customers", {});
    expect(byName.items.map((c) => c.name)).toEqual(["Asha Patil", "Meena Shah", "Ravi Kumar"]);
    const byDues = await api.getPage<Customer>("/api/admin/customers", { sort: "dues_desc" });
    expect(byDues.items.map((c) => c.dues)).toEqual(["2750.50", "1500.00", "0.00"]);
    expect((await api.getPage<Customer>("/api/admin/customers", { q: "RAVI" })).items).toHaveLength(1);
    expect((await api.getPage<Customer>("/api/admin/customers", { q: "98765432" })).total).toBe(3);
    await expect(api.getPage("/api/admin/customers", { sort: "bogus" })).rejects.toMatchObject({ status: 422 });
  });

  it("creates with normalised phone and 2-decimal dues", async () => {
    const api = await signedIn();
    const c = await api.post<Customer>("/api/admin/customers", { name: "New One", phone: "+91 98765-43210", dues: "100.5" });
    expect(c).toMatchObject({ name: "New One", phone: "9876543210", dues: "100.50", address: "", note: "" });
    const d = await api.post<Customer>("/api/admin/customers", { name: "Zero", phone: "9876543210" });
    expect(d.dues).toBe("0.00");
    expect(d.id).not.toBe(c.id);
  });

  it("validates like the backend", async () => {
    const api = await signedIn();
    const bad = (over: object) => api.post("/api/admin/customers", { name: "X", phone: "9876543210", ...over });
    await expect(bad({ phone: "12345" })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("Invalid phone number") });
    await expect(bad({ name: "" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ name: "x".repeat(101) })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ dues: "-1" })).rejects.toMatchObject({ status: 422 });
    await expect(bad({ dues: "1.234" })).rejects.toMatchObject({ status: 422 });
    await expect(api.post("/api/admin/customers", { name: "X" })).rejects.toMatchObject({ status: 422 });
  });

  it("patch changes only the sent fields", async () => {
    const api = await signedIn();
    const patched = await api.patch<Customer>("/api/admin/customers/1", { address: "New Address" });
    expect(patched).toMatchObject({ address: "New Address", dues: "1500.00", name: "Asha Patil" });
    await expect(api.patch("/api/admin/customers/1", { phone: "nope" })).rejects.toMatchObject({ status: 422 });
    await expect(api.patch("/api/admin/customers/99", { name: "A" })).rejects.toMatchObject({ status: 404 });
    expect((await api.patch<Customer>("/api/admin/customers/1", { dues: "10" })).dues).toBe("10.00");
  });

  it("payment subtracts; more than dues is 422; amount must be positive", async () => {
    const api = await signedIn();
    expect((await api.post<Customer>("/api/admin/customers/1/payment", { amount: "500.25" })).dues).toBe("999.75");
    await expect(api.post("/api/admin/customers/1/payment", { amount: "5000" })).rejects.toMatchObject({ status: 422, message: "Payment is more than the dues" });
    await expect(api.post("/api/admin/customers/1/payment", { amount: "0" })).rejects.toMatchObject({ status: 422 });
    await expect(api.post("/api/admin/customers/99/payment", { amount: "1" })).rejects.toMatchObject({ status: 404 });
    expect((await api.post<Customer>("/api/admin/customers/1/payment", { amount: "999.75" })).dues).toBe("0.00");
  });

  it("delete is admin-only, 409 with invoices, 404 unknown", async () => {
    const staff = await signedIn();
    await expect(staff.del("/api/admin/customers/2")).rejects.toMatchObject({ status: 403 });
    __resetTokensForTests();
    const api = await signedIn(DEMO_ADMIN);
    const withInvoice = api.db.invoices[0].customer_id;
    await expect(api.del(`/api/admin/customers/${withInvoice}`)).rejects.toMatchObject({ status: 409, message: "This customer has invoices and cannot be deleted" });
    const c = await api.post<Customer>("/api/admin/customers", { name: "Gone", phone: "9876543210" });
    await api.del(`/api/admin/customers/${c.id}`);
    await expect(api.del(`/api/admin/customers/${c.id}`)).rejects.toMatchObject({ status: 404 });
  });
});

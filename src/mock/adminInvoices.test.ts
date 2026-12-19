import { MockClient } from "./MockClient";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens, Customer, DashboardStats, Invoice, InvoiceSummary } from "../api/types";
import { DEMO_ADMIN, DEMO_STAFF } from "./seed";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
const mockFiles = new Map<string, Uint8Array>();
jest.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache/" },
  File: class {
    uri: string;
    constructor(dir: string, name: string) {
      this.uri = `${dir}${name}`;
    }
    create() {}
    write(b: Uint8Array) {
      mockFiles.set(this.uri, b);
    }
  },
}));

beforeEach(() => {
  __resetTokensForTests();
  mockFiles.clear();
});

async function signedIn(creds = DEMO_STAFF) {
  const api = new MockClient({ latencyMs: 0 });
  await saveTokens(await api.post<AuthTokens>("/api/auth/login", creds));
  return api;
}

const item = (over: object = {}) => ({ description: "Charger", quantity: 1, unit_price: "500", tax_rate: "0", ...over });
const body = (over: object = {}) => ({ customer_id: 2, date: undefined, items: [item()], discount: "0", amount_paid: "0", add_remainder_to_dues: false, ...over });
const dues = async (api: MockClient, id: number) => (await api.getPage<Customer>("/api/admin/customers", {})).items.find((c) => c.id === id)!.dues;

describe("mock invoices", () => {
  it("needs sign-in and a staff role", async () => {
    await expect(new MockClient({ latencyMs: 0 }).get("/api/admin/invoices")).rejects.toMatchObject({ status: 401 });
  });

  it("matches the backend math: 2 x 500 @ 18% = 1180.00; 0.05 @ 50% has tax 0.03", async () => {
    const api = await signedIn();
    const a = await api.post<Invoice>("/api/admin/invoices", body({ items: [item({ quantity: 2, tax_rate: "18" })] }));
    expect(a).toMatchObject({ subtotal: "1000.00", tax_total: "180.00", total: "1180.00", amount_paid: "0.00", discount: "0.00", status: "active" });
    expect(a.items[0]).toMatchObject({ line_subtotal: "1000.00", line_tax: "180.00", unit_price: "500.00", tax_rate: "18.00", position: 0 });
    const b = await api.post<Invoice>("/api/admin/invoices", body({ items: [item({ unit_price: "0.05", tax_rate: "50" })] }));
    expect(b).toMatchObject({ subtotal: "0.05", tax_total: "0.03", total: "0.08" });
  });

  it("numbers invoices INV-0001... and continues after the seeded ones", async () => {
    const api = await signedIn();
    expect((await api.post<Invoice>("/api/admin/invoices", body())).number).toBe("INV-0005");
    expect((await api.post<Invoice>("/api/admin/invoices", body())).number).toBe("INV-0006");
    expect(api.db.invoices[0].number).toBe("INV-0001");
  });

  it("adds the unpaid balance to dues only when asked, and refuses overpayment and over-discount", async () => {
    const api = await signedIn();
    await api.post("/api/admin/invoices", body({ amount_paid: "200" }));
    expect(await dues(api, 2)).toBe("0.00");
    const inv = await api.post<Invoice>("/api/admin/invoices", body({ amount_paid: "200", add_remainder_to_dues: true }));
    expect(inv.dues_added).toBe("300.00");
    expect(await dues(api, 2)).toBe("300.00");
    await expect(api.post("/api/admin/invoices", body({ amount_paid: "501" }))).rejects.toMatchObject({ status: 422, message: "Amount paid is more than the total" });
    await expect(api.post("/api/admin/invoices", body({ discount: "501" }))).rejects.toMatchObject({ status: 422, message: "Discount is more than the invoice amount" });
    await expect(api.post("/api/admin/invoices", body({ items: [item({ unit_price: "9999999999.99", quantity: 2 })] }))).rejects.toMatchObject({ status: 422, message: "Invoice amount is too large" });
    await expect(api.post("/api/admin/invoices", body({ customer_id: 999 }))).rejects.toMatchObject({ status: 404 });
    await expect(api.post("/api/admin/invoices", body({ date: "2099-01-01" }))).rejects.toMatchObject({ status: 422, message: "Date is too far in the future" });
  });

  it("validates items like the backend", async () => {
    const api = await signedIn();
    const bad = (items: unknown) => api.post("/api/admin/invoices", body({ items }));
    await expect(bad([])).rejects.toMatchObject({ status: 422 });
    await expect(bad([item({ quantity: 100001 })])).rejects.toMatchObject({ status: 422 });
    await expect(bad([item({ quantity: 0 })])).rejects.toMatchObject({ status: 422 });
    await expect(bad([item({ unit_price: "1.234" })])).rejects.toMatchObject({ status: 422 });
    await expect(bad([item({ unit_price: "₹500" })])).rejects.toMatchObject({ status: 422 });
    await expect(bad([item({ description: "  " })])).rejects.toMatchObject({ status: 422 });
    await expect(bad([item({ tax_rate: "101" })])).rejects.toMatchObject({ status: 422 });
    await expect(bad(Array.from({ length: 101 }, () => item()))).rejects.toMatchObject({ status: 422 });
  });

  it("lists newest first with status, date, search and paging filters", async () => {
    const api = await signedIn();
    const all = await api.getPage<InvoiceSummary>("/api/admin/invoices", {});
    expect(all.total).toBe(4);
    expect(all.items.map((i) => i.number)).toEqual(["INV-0003", "INV-0002", "INV-0001", "INV-0004"]);
    expect(all.items[0]).not.toHaveProperty("items");
    expect((await api.getPage<InvoiceSummary>("/api/admin/invoices", { status: "cancelled" })).items.map((i) => i.number)).toEqual(["INV-0003"]);
    expect((await api.getPage<InvoiceSummary>("/api/admin/invoices", { q: "ravi" })).total).toBe(1);
    expect((await api.getPage<InvoiceSummary>("/api/admin/invoices", { q: "inv-0004" })).total).toBe(1);
    expect((await api.getPage<InvoiceSummary>("/api/admin/invoices", { date_from: "2999-01-01" })).total).toBe(0);
    expect((await api.getPage<InvoiceSummary>("/api/admin/invoices", { limit: 1, offset: 1 })).items).toHaveLength(1);
    await expect(api.getPage("/api/admin/invoices", { status: "bogus" })).rejects.toMatchObject({ status: 422 });
    await expect(api.getPage("/api/admin/invoices", { date_from: "nope" })).rejects.toMatchObject({ status: 422 });
  });

  it("only admins cancel; cancel reverses dues with a clamp; a second cancel is 409", async () => {
    await expect((await signedIn()).post("/api/admin/invoices/1/cancel")).rejects.toMatchObject({ status: 403 });
    const admin = await signedIn(DEMO_ADMIN);
    const inv = await admin.post<Invoice>("/api/admin/invoices", body({ add_remainder_to_dues: true }));
    expect(await dues(admin, 2)).toBe("500.00");
    // dues paid down meanwhile: reversing clamps at 0
    admin.db.customers.find((c) => c.id === 2)!.dues = "100.00";
    const done = await admin.post<Invoice>(`/api/admin/invoices/${inv.id}/cancel`);
    expect(done.status).toBe("cancelled");
    expect(done.cancelled_at).not.toBeNull();
    expect(await dues(admin, 2)).toBe("0.00");
    await expect(admin.post(`/api/admin/invoices/${inv.id}/cancel`)).rejects.toMatchObject({ status: 409, message: "Invoice is already cancelled" });
  });

  it("dashboard counts only active invoices", async () => {
    const api = await signedIn();
    const before = (await api.get<DashboardStats>("/api/admin/dashboard")).invoices_this_month;
    const inv = await api.post<Invoice>("/api/admin/invoices", body());
    expect(Number((await api.get<DashboardStats>("/api/admin/dashboard")).invoices_this_month)).toBe(Number(before) + 500);
    inv.status = "cancelled";
    api.db.invoices.find((i) => i.id === inv.id)!.status = "cancelled";
    expect((await api.get<DashboardStats>("/api/admin/dashboard")).invoices_this_month).toBe(before);
  });

  it("serves a PDF that starts with %PDF and holds the invoice, GST, discount and total", async () => {
    const api = await signedIn();
    const inv = await api.post<Invoice>("/api/admin/invoices", body({ items: [item({ quantity: 2, tax_rate: "18" })], discount: "80", amount_paid: "100" }));
    const file = await api.download(`/api/admin/invoices/${inv.id}/pdf`);
    expect(file.filename).toBe(`${inv.number}.pdf`);
    const bytes = mockFiles.get(file.uri)!;
    const text = Array.from(bytes, (b) => String.fromCharCode(b)).join("").replace(/\\([()])/g, "$1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    for (const s of [inv.number, "Charger", "Tax (GST)", "180.00", "Discount (after tax)", "80.00", "1,100.00", "Balance due", "1,000.00"]) expect(text).toContain(s);
    expect(text).toContain("(INVOICE)");
    expect(text).not.toContain("TAX INVOICE");
  });

  it("titles the PDF TAX INVOICE only when the shop has a GSTIN", async () => {
    const api = await signedIn();
    api.db.shopGstin = "27ABCDE1234F1Z5";
    const file = await api.download("/api/admin/invoices/1/pdf");
    const text = Array.from(mockFiles.get(file.uri)!, (b) => String.fromCharCode(b)).join("");
    expect(text).toContain("TAX INVOICE");
    expect(text).toContain("GSTIN: 27ABCDE1234F1Z5");
    await expect(api.download("/api/admin/invoices/999/pdf")).rejects.toMatchObject({ status: 404 });
  });
});

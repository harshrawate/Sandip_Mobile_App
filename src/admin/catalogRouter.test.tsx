import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";
import AdminLayout from "../../app/admin/_layout";
import InvoiceDetail from "../../app/admin/invoices/[id]";
import Invoices from "../../app/admin/invoices/index";
import NewInvoice from "../../app/admin/invoices/new";
import Dashboard from "../../app/admin/index";
import Employees from "../../app/admin/employees";
import ShopProfileAdmin from "../../app/admin/shop-profile";
import CustomerForm from "../../app/admin/customers/[id]";
import Customers from "../../app/admin/customers/index";
import OfferForm from "../../app/admin/offers/[id]";
import Offers from "../../app/admin/offers/index";
import StockForm from "../../app/admin/stock/[id]";
import Stock from "../../app/admin/stock/index";
import ProductForm from "../../app/admin/products/[id]";
import Products from "../../app/admin/products/index";
import { ApiProvider } from "../api/ApiProvider";
import { __resetApiForTests, getApi } from "../api/client";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens } from "../api/types";
import { AuthProvider } from "../auth/AuthContext";
import type { MockClient } from "../mock/MockClient";
import { DEMO_ADMIN, DEMO_STAFF } from "../mock/seed";
import { markIntentionalLogout } from "./logoutIntent";

// Real expo-router here (no router mock): these cover what a mocked router cannot, i.e. tab screens that stay mounted.
const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockStore.set(k, v),
  deleteItemAsync: async (k: string) => void mockStore.delete(k),
}));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

function RootLayout() {
  const { Slot } = require("expo-router");
  return (
    <ApiProvider>
      <AuthProvider>
        <Slot />
      </AuthProvider>
    </ApiProvider>
  );
}
const stub = (t: string) => () => <Text>{t}</Text>;
const files = {
  _layout: RootLayout,
  "(public)/index": stub("Public home"),
  "admin/_layout": AdminLayout,
  "admin/login": stub("login"),
  "admin/index": Dashboard,
  "admin/more": stub("more"),
  "admin/bookings": stub("bookings"),
  "admin/customers/index": Customers,
  "admin/customers/[id]": CustomerForm,
  "admin/invoices/index": Invoices,
  "admin/invoices/new": NewInvoice,
  "admin/invoices/[id]": InvoiceDetail,
  "admin/stock/index": Stock,
  "admin/stock/[id]": StockForm,
  "admin/employees": Employees,
  "admin/shop-profile": ShopProfileAdmin,
  "admin/products/index": Products,
  "admin/products/[id]": ProductForm,
  "admin/offers/index": Offers,
  "admin/offers/[id]": OfferForm,
};

jest.setTimeout(30000);
const T = { timeout: 5000 };
let db: MockClient["db"];

beforeEach(async () => {
  markIntentionalLogout(false);
  mockStore.clear();
  __resetTokensForTests();
  __resetApiForTests();
  delete process.env.EXPO_PUBLIC_API_URL;
  const api = getApi() as MockClient;
  (api as unknown as { latencyMs: number }).latencyMs = 0;
  db = api.db;
  await saveTokens(await api.post<AuthTokens>("/api/auth/login", DEMO_STAFF));
  (ImagePicker.launchImageLibraryAsync as jest.Mock).mockReset();
});

const field = (label: string) => screen.findByLabelText(label, undefined, T);

describe("admin forms with the real router", () => {
  it("two product creates in a row make two products; back lands on the list", async () => {
    await renderRouter(files, { initialUrl: "/admin/products" });
    const before = db.products.length;
    for (const [name, price] of [["Alpha One", "100"], ["Beta Two", "200"]]) {
      await fireEvent.press(await screen.findByText("Add product", undefined, T));
      const nameField = await field("Name");
      expect(nameField.props.value).toBe(""); // fresh form, not the previous product
      await fireEvent.changeText(nameField, name);
      await fireEvent.changeText(screen.getByLabelText("Price"), price);
      await fireEvent.press(screen.getByText("Save"));
      await waitFor(() => expect(screen).toHavePathname("/admin/products"), T);
      await waitFor(() => expect(db.products.some((p) => p.name === name)).toBe(true), T);
    }
    expect(db.products).toHaveLength(before + 2);
    expect(db.products.find((p) => p.name === "Alpha One")!.price).toBe("100.00");
    expect(await screen.findByText("Products", undefined, T)).toBeTruthy();
  });

  it("re-opening a product drops unsaved edits and shows server data", async () => {
    await renderRouter(files, { initialUrl: "/admin/products" });
    const p = [...db.products].sort((a, b) => b.id - a.id)[0];
    await fireEvent.press(await screen.findByLabelText(`Edit ${p.name}`, undefined, T));
    await fireEvent.changeText(await screen.findByDisplayValue(p.name, undefined, T), "Unsaved junk");
    await fireEvent.press(screen.getByLabelText("Go back"));
    await waitFor(() => expect(screen).toHavePathname("/admin/products"), T);
    await fireEvent.press(await screen.findByLabelText(`Edit ${p.name}`, undefined, T));
    expect(await screen.findByDisplayValue(p.name, undefined, T)).toBeTruthy();
    expect(screen.queryByDisplayValue("Unsaved junk")).toBeNull();
  });

  it("two offer creates in a row make two offers; back lands on the list", async () => {
    await renderRouter(files, { initialUrl: "/admin/offers" });
    const before = db.offers.length;
    for (const title of ["Offer A", "Offer B"]) {
      (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file:///o.jpg", mimeType: "image/jpeg" }] });
      await fireEvent.press(await screen.findByText("Add offer", undefined, T));
      const t = await field("Title");
      expect(t.props.value).toBe("");
      await fireEvent.changeText(t, title);
      await fireEvent.press(screen.getByText("Choose from gallery"));
      await screen.findByLabelText("Photo 1 preview", undefined, T);
      await fireEvent.press(screen.getByText("Save"));
      await waitFor(() => expect(screen).toHavePathname("/admin/offers"), T);
      await waitFor(() => expect(db.offers.some((o) => o.title === title)).toBe(true), T);
    }
    expect(db.offers).toHaveLength(before + 2);
  });

  it("two customer creates in a row make two customers; back lands on the list", async () => {
    await renderRouter(files, { initialUrl: "/admin/customers" });
    const before = db.customers.length;
    for (const [name, phone] of [["Cust A", "9000000001"], ["Cust B", "9000000002"]]) {
      await fireEvent.press(await screen.findByText("Add customer", undefined, T));
      const n = await field("Name");
      expect(n.props.value).toBe("");
      await fireEvent.changeText(n, name);
      await fireEvent.changeText(screen.getByLabelText("Phone"), phone);
      await fireEvent.press(screen.getByText("Save"));
      await waitFor(() => expect(screen).toHavePathname("/admin/customers"), T);
      await waitFor(() => expect(db.customers.some((c) => c.name === name)).toBe(true), T);
    }
    expect(db.customers).toHaveLength(before + 2);
  });

  it("re-opening a customer drops unsaved edits and shows server data", async () => {
    await renderRouter(files, { initialUrl: "/admin/customers" });
    await fireEvent.press(await screen.findByLabelText("Edit Asha Patil", undefined, T));
    await fireEvent.changeText(await screen.findByDisplayValue("Asha Patil", undefined, T), "Unsaved junk");
    await fireEvent.press(screen.getByLabelText("Go back"));
    await waitFor(() => expect(screen).toHavePathname("/admin/customers"), T);
    await fireEvent.press(await screen.findByLabelText("Edit Asha Patil", undefined, T));
    expect(await screen.findByDisplayValue("Asha Patil", undefined, T)).toBeTruthy();
    expect(screen.queryByDisplayValue("Unsaved junk")).toBeNull();
  });

  it("dashboard total dues follows a payment made on the customer screen", async () => {
    const { router } = require("expo-router");
    await renderRouter(files, { initialUrl: "/admin" });
    expect(await screen.findByLabelText("Total dues: ₹4,251", undefined, T)).toBeTruthy(); // 1500 + 2750.50
    await act(async () => router.push("/admin/customers/1"));
    await screen.findByDisplayValue("1500.00", undefined, T);
    await fireEvent.changeText(screen.getByLabelText("Amount received"), "1000");
    await fireEvent.press(screen.getByText("Record payment"));
    await screen.findByText(/Dues now/, undefined, T);
    await act(async () => router.push("/admin"));
    expect(await screen.findByLabelText("Total dues: ₹3,251", undefined, T)).toBeTruthy();
  });

  it("two stock entries in a row make two entries; back lands on the list", async () => {
    await renderRouter(files, { initialUrl: "/admin/stock" });
    const before = db.stock.length;
    for (const name of ["Stock A", "Stock B"]) {
      await fireEvent.press(await screen.findByText("Add stock entry", undefined, T));
      const n = await field("Item name");
      expect(n.props.value).toBe(""); // fresh form, not the previous entry
      await fireEvent.changeText(n, name);
      await fireEvent.changeText(screen.getByLabelText("Quantity"), "3");
      await fireEvent.changeText(screen.getByLabelText("Unit cost"), "10");
      await fireEvent.press(screen.getByText("Save"));
      await waitFor(() => expect(screen).toHavePathname("/admin/stock"), T);
      await waitFor(() => expect(db.stock.some((e) => e.item_name === name)).toBe(true), T);
    }
    expect(db.stock).toHaveLength(before + 2);
    expect(await screen.findByText("Stock B", undefined, T)).toBeTruthy(); // list reloaded
  });

  it("re-opening a stock entry drops unsaved edits and shows server data", async () => {
    await saveTokens(await (getApi() as MockClient).post<AuthTokens>("/api/auth/login", DEMO_ADMIN));
    await renderRouter(files, { initialUrl: "/admin/stock" });
    await fireEvent.press(await screen.findByLabelText("Edit Mi 20W Fast Charger", undefined, T));
    await fireEvent.changeText(await screen.findByDisplayValue("Mi 20W Fast Charger", undefined, T), "Unsaved junk");
    await fireEvent.press(screen.getByLabelText("Go back"));
    await waitFor(() => expect(screen).toHavePathname("/admin/stock"), T);
    await fireEvent.press(await screen.findByLabelText("Edit Mi 20W Fast Charger", undefined, T));
    expect(await screen.findByDisplayValue("Mi 20W Fast Charger", undefined, T)).toBeTruthy();
    expect(screen.queryByDisplayValue("Unsaved junk")).toBeNull();
  });

  it("dashboard stock-in this month follows an entry added on the stock screen", async () => {
    const { router } = require("expo-router");
    await renderRouter(files, { initialUrl: "/admin" });
    expect(await screen.findByLabelText("Stock-in this month: ₹9,495", undefined, T)).toBeTruthy();
    await act(async () => router.push("/admin/stock/new"));
    await fireEvent.changeText(await field("Item name"), "Dash Item");
    await fireEvent.changeText(screen.getByLabelText("Quantity"), "5");
    await fireEvent.changeText(screen.getByLabelText("Unit cost"), "100");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(db.stock.some((e) => e.item_name === "Dash Item")).toBe(true), T);
    await act(async () => router.push("/admin"));
    expect(await screen.findByLabelText("Stock-in this month: ₹9,995", undefined, T)).toBeTruthy();
  });

  it("two invoice creates in a row make two invoices; the second starts empty; back lands on the list", async () => {
    await renderRouter(files, { initialUrl: "/admin/invoices" });
    const before = db.invoices.length;
    for (const [desc, n] of [["Item A", 5], ["Item B", 6]] as const) {
      await fireEvent.press(await screen.findByText("New invoice", undefined, T));
      const d = await field("Description 1");
      expect(d.props.value).toBe(""); // fresh form, not the previous invoice
      expect(screen.getByLabelText("Search customers").props.value).toBe("");
      await fireEvent.changeText(screen.getByLabelText("Search customers"), "Ravi");
      await fireEvent.press(await screen.findByLabelText("Choose Ravi Kumar", undefined, T));
      await fireEvent.changeText(d, desc);
      await fireEvent.changeText(screen.getByLabelText("Price (excl. GST) 1"), "100");
      await fireEvent.press(screen.getByText("Create invoice"));
      await waitFor(() => expect(screen).toHavePathname(`/admin/invoices/${n}`), T);
      expect(await screen.findByText(desc, undefined, T)).toBeTruthy();
      await fireEvent.press(screen.getByLabelText("Go back"));
      await waitFor(() => expect(screen).toHavePathname("/admin/invoices"), T);
    }
    expect(db.invoices).toHaveLength(before + 2);
    expect(await screen.findByLabelText("Open INV-0006", undefined, T)).toBeTruthy(); // list reloaded
  });

  it("dashboard invoices this month follows a created and a cancelled invoice", async () => {
    await saveTokens(await (getApi() as MockClient).post<AuthTokens>("/api/auth/login", DEMO_ADMIN));
    const { router } = require("expo-router");
    await renderRouter(files, { initialUrl: "/admin" });
    expect(await screen.findByLabelText("Invoices this month: ₹20,298", undefined, T)).toBeTruthy(); // 18999 + 1299
    await act(async () => router.push("/admin/invoices/new"));
    await fireEvent.changeText(await screen.findByLabelText("Search customers", undefined, T), "Ravi");
    await fireEvent.press(await screen.findByLabelText("Choose Ravi Kumar", undefined, T));
    await fireEvent.changeText(screen.getByLabelText("Description 1"), "Dash Item");
    await fireEvent.changeText(screen.getByLabelText("Price (excl. GST) 1"), "1000");
    await fireEvent.press(screen.getByText("Create invoice"));
    await waitFor(() => expect(screen).toHavePathname("/admin/invoices/5"), T);
    await act(async () => router.push("/admin"));
    expect(await screen.findByLabelText("Invoices this month: ₹21,298", undefined, T)).toBeTruthy();
    await act(async () => router.push("/admin/invoices/5"));
    await fireEvent.press(await screen.findByText("Cancel invoice", undefined, T));
    await fireEvent.press(screen.getByText("Yes, cancel invoice"));
    await screen.findByText("Invoice cancelled.", undefined, T);
    await act(async () => router.push("/admin"));
    expect(await screen.findByLabelText("Invoices this month: ₹20,298", undefined, T)).toBeTruthy();
  });
  it("two employee creates in a row make two employees; the second form starts empty; re-visit drops unsaved text", async () => {
    await saveTokens(await (getApi() as MockClient).post<AuthTokens>("/api/auth/login", DEMO_ADMIN));
    await renderRouter(files, { initialUrl: "/admin/employees" });
    const before = db.users.length;
    for (const [name, email] of [["Emp A", "emp.a@shop.test"], ["Emp B", "emp.b@shop.test"]]) {
      await fireEvent.press(await screen.findByText("Add employee", undefined, T));
      const n = await field("Name");
      expect(n.props.value).toBe("");
      expect(screen.getByLabelText("Password").props.value).toBe("");
      await fireEvent.changeText(n, name);
      await fireEvent.changeText(screen.getByLabelText("Email"), email);
      await fireEvent.changeText(screen.getByLabelText("Password"), "longenough");
      await fireEvent.press(screen.getByText("Save employee"));
      await waitFor(() => expect(db.users.some((u) => u.email === email)).toBe(true), T);
      await screen.findByText(`${name} was added.`, undefined, T);
    }
    expect(db.users).toHaveLength(before + 2);
    await fireEvent.press(screen.getByText("Add employee"));
    await fireEvent.changeText(await field("Name"), "Unsaved junk");
    const { router } = require("expo-router");
    await act(async () => router.push("/admin"));
    await act(async () => router.push("/admin/employees"));
    await screen.findByText("Emp B", undefined, T);
    expect(screen.queryByDisplayValue("Unsaved junk")).toBeNull();
  });

  it("employee role cannot open employees or shop profile (back on the dashboard)", async () => {
    await renderRouter(files, { initialUrl: "/admin/employees" });
    await waitFor(() => expect(screen).toHavePathname("/admin"), T);
    const { router } = require("expo-router");
    await act(async () => router.push("/admin/shop-profile"));
    await waitFor(() => expect(screen).toHavePathname("/admin"), T);
  });

  it("shop profile re-visit drops unsaved edits and shows saved server data", async () => {
    await saveTokens(await (getApi() as MockClient).post<AuthTokens>("/api/auth/login", DEMO_ADMIN));
    const { router } = require("expo-router");
    await renderRouter(files, { initialUrl: "/admin/shop-profile" });
    const shop = await field("Shop name");
    await fireEvent.changeText(shop, "Unsaved junk");
    await act(async () => router.push("/admin"));
    await act(async () => router.push("/admin/shop-profile"));
    await waitFor(() => expect(screen.getByLabelText("Shop name").props.value).toBe(db.profile.shop_name), T);
    await fireEvent.changeText(screen.getByLabelText("Shop name"), "Saved Name");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(db.profile.shop_name).toBe("Saved Name"), T);
    await act(async () => router.push("/admin"));
    await act(async () => router.push("/admin/shop-profile"));
    await waitFor(() => expect(screen.getByLabelText("Shop name").props.value).toBe("Saved Name"), T);
  });
});

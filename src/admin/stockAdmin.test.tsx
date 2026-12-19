import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import StockForm from "../../app/admin/stock/[id]";
import Stock from "../../app/admin/stock/index";
import { ApiProvider } from "../api/ApiProvider";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens } from "../api/types";
import { MockClient } from "../mock/MockClient";
import { DEMO_ADMIN, DEMO_STAFF } from "../mock/seed";
import { todayIST } from "../lib/format";
import * as catalogUi from "./catalogUi";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: require("react-native").View,
}));
let mockId = "new";
const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, replace: jest.fn(), canGoBack: () => true, push: mockPush }),
  useLocalSearchParams: () => ({ id: mockId }),
  useFocusEffect: (cb: () => void) => require("react").useEffect(cb, []),
}));
jest.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: { role: (globalThis as { __role?: string }).__role ?? "employee" } }) }));

async function setup(Screen: () => React.JSX.Element, creds = DEMO_STAFF, prep?: (api: MockClient) => void) {
  __resetTokensForTests();
  (globalThis as { __role?: string }).__role = creds === DEMO_ADMIN ? "admin" : "employee";
  const api = new MockClient({ latencyMs: 0 });
  prep?.(api);
  await saveTokens(await api.post<AuthTokens>("/api/auth/login", creds));
  await render(
    <ApiProvider client={api}>
      <Screen />
    </ApiProvider>,
  );
  return api;
}
const bulk = (api: MockClient, n: number, date: string) => {
  api.db.stock.length = 0;
  for (let i = 1; i <= n; i++) {
    api.db.stock.push({ id: i, entry_date: date, item_name: `Bulk ${String(i).padStart(2, "0")}`, product_id: null, quantity: 2, unit_cost: "10.00", supplier: "S", note: "", created_by: 1, created_at: "2026-12-01T00:00:00Z" });
  }
  api.db.seq.stock = n;
};

beforeEach(() => {
  mockId = "new";
  mockBack.mockClear();
  mockPush.mockClear();
});

describe("stock log", () => {
  it("lists entries newest first; employee can add but not edit or delete", async () => {
    await setup(Stock);
    expect(await screen.findByText("boAt Airdopes 141 Earbuds")).toBeTruthy();
    expect(screen.queryByLabelText("Edit boAt Airdopes 141 Earbuds")).toBeNull();
    expect(screen.queryByLabelText("Delete boAt Airdopes 141 Earbuds")).toBeNull();
    await fireEvent.press(screen.getByText("Add stock entry"));
    expect(mockPush).toHaveBeenCalledWith("/admin/stock/new");
  });

  it("searches the log by item or supplier", async () => {
    await setup(Stock);
    await screen.findByText("boAt Airdopes 141 Earbuds");
    await fireEvent.changeText(screen.getByLabelText("Search stock"), "charger");
    await waitFor(() => expect(screen.queryByText("boAt Airdopes 141 Earbuds")).toBeNull());
    expect(screen.getByText("Mi 20W Fast Charger")).toBeTruthy();
  });

  it("admin edit opens the form; delete confirms inline, removes the row and tells the dashboard", async () => {
    const spy = jest.spyOn(catalogUi, "notifyCatalogChanged");
    const api = await setup(Stock, DEMO_ADMIN);
    await fireEvent.press(await screen.findByLabelText("Edit Mi 20W Fast Charger"));
    expect(mockPush).toHaveBeenCalledWith("/admin/stock/1");
    await fireEvent.press(screen.getByLabelText("Delete Mi 20W Fast Charger"));
    expect(api.db.stock.some((e) => e.id === 1)).toBe(true); // asks first
    await fireEvent.press(screen.getByText("Yes, delete"));
    await waitFor(() => expect(screen.queryByText("Mi 20W Fast Charger")).toBeNull());
    expect(api.db.stock.some((e) => e.id === 1)).toBe(false);
    expect(spy).toHaveBeenCalled();
  });

  it("a change elsewhere keeps every loaded page on screen", async () => {
    const api = await setup(Stock, DEMO_ADMIN, (a) => bulk(a, 25, todayIST()));
    await screen.findByText("Bulk 25");
    await fireEvent.press(screen.getByText("Load more"));
    await screen.findByText("Showing 25 of 25"); // page 2 loaded (the list virtualises, so only count is checked)
    await act(async () => {
      await api.patch("/api/admin/stock/24", { item_name: "Renamed 24" });
      catalogUi.notifyCatalogChanged();
    });
    await screen.findByText("Renamed 24");
    expect(screen.getByText("Showing 25 of 25")).toBeTruthy();
  });
});

describe("stock report", () => {
  it("totals cover the whole period, not just the loaded page", async () => {
    await setup(Stock, DEMO_STAFF, (a) => bulk(a, 25, todayIST()));
    await fireEvent.press(await screen.findByLabelText("Report"));
    expect(await screen.findByLabelText("Total items: 50")).toBeTruthy(); // 25 x 2
    expect(screen.getByLabelText("Total value: ₹500.00")).toBeTruthy(); // 25 x 2 x 10
    expect(screen.getByText("Showing 20 of 25")).toBeTruthy();
  });

  it("switches Day / Week / Month", async () => {
    const api = await setup(Stock, DEMO_STAFF, (a) => {
      bulk(a, 1, todayIST());
      const first = `${todayIST().slice(0, 8)}01`;
      if (first !== todayIST()) a.db.stock.push({ ...a.db.stock[0], id: 2, entry_date: first, item_name: "Early month", quantity: 1, unit_cost: "5.00" });
    });
    await fireEvent.press(await screen.findByLabelText("Report"));
    await screen.findByLabelText("Total items: 2");
    await fireEvent.press(screen.getByLabelText("Month"));
    if (api.db.stock.length > 1) await screen.findByLabelText("Total items: 3");
    await fireEvent.press(screen.getByLabelText("Week"));
    await screen.findByLabelText(/^Total items: \d+$/);
  });
});

describe("stock form", () => {
  it("defaults the date to today and adds an entry; employee allowed", async () => {
    const spy = jest.spyOn(catalogUi, "notifyCatalogChanged");
    const api = await setup(StockForm);
    expect((await screen.findByLabelText("Date received")).props.value).toBe(todayIST());
    await fireEvent.changeText(screen.getByLabelText("Item name"), "  USB Cable ");
    await fireEvent.changeText(screen.getByLabelText("Quantity"), "12");
    await fireEvent.changeText(screen.getByLabelText("Unit cost"), "45.5");
    await fireEvent.changeText(screen.getByLabelText("Supplier"), "Acme");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(api.db.stock.find((e) => e.item_name === "USB Cable")).toMatchObject({ quantity: 12, unit_cost: "45.50", supplier: "Acme", product_id: null });
    expect(spy).toHaveBeenCalled();
  });

  it("validates before saving", async () => {
    const api = await setup(StockForm);
    const before = api.db.stock.length;
    await fireEvent.press(await screen.findByText("Save"));
    expect(await screen.findByText("Enter the item name.")).toBeTruthy();
    expect(screen.getByText("Quantity must be a whole number from 1 to 1,000,000.")).toBeTruthy();
    expect(screen.getByText("Unit cost must be an amount like 250 or 250.50.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Date received"), "2026-02-30");
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText("Enter a real date like 2026-12-19.")).toBeTruthy();
    expect(api.db.stock).toHaveLength(before);
  });

  it("links a product from the picker, fills an empty item name, and can clear it", async () => {
    const api = await setup(StockForm);
    const p = api.db.products[0];
    await fireEvent.changeText(await screen.findByLabelText("Linked product (optional)"), p.name.slice(0, 5));
    await fireEvent.press(await screen.findByLabelText(`Link ${p.name}`, undefined, { timeout: 3000 }));
    expect(screen.getByTestId("linked-product")).toHaveTextContent(p.name);
    expect(screen.getByLabelText("Item name").props.value).toBe(p.name);
    await fireEvent.press(screen.getByLabelText("Clear linked product"));
    expect(screen.queryByTestId("linked-product")).toBeNull();
  });

  it("admin edit sends only changed fields", async () => {
    mockId = "2";
    const api = await setup(StockForm, DEMO_ADMIN);
    const patch = jest.spyOn(api, "patch");
    expect(await screen.findByDisplayValue("boAt Airdopes 141 Earbuds")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Quantity"), "11");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(patch).toHaveBeenCalledWith("/api/admin/stock/2", { quantity: 11 });
    expect(api.db.stock.find((e) => e.id === 2)!.quantity).toBe(11);
  });

  it("employee cannot open an existing entry", async () => {
    mockId = "2";
    await setup(StockForm);
    expect(await screen.findByText("Only the owner can edit stock entries.")).toBeTruthy();
    expect(screen.queryByText("Save")).toBeNull();
  });

  it("a failed first save then retry does not create two entries", async () => {
    const api = await setup(StockForm);
    const before = api.db.stock.length;
    const post = jest.spyOn(api, "post").mockRejectedValueOnce(new Error("offline"));
    await fireEvent.changeText(await screen.findByLabelText("Item name"), "Retry Item");
    await fireEvent.changeText(screen.getByLabelText("Quantity"), "1");
    await fireEvent.changeText(screen.getByLabelText("Unit cost"), "1");
    await fireEvent.press(screen.getByText("Save"));
    await screen.findByRole("alert");
    post.mockRestore();
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(api.db.stock).toHaveLength(before + 1);
  });
});

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import InvoiceDetail from "../../app/admin/invoices/[id]";
import Invoices from "../../app/admin/invoices/index";
import NewInvoice from "../../app/admin/invoices/new";
import { ApiProvider } from "../api/ApiProvider";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens, Invoice } from "../api/types";
import { MockClient } from "../mock/MockClient";
import { DEMO_ADMIN, DEMO_STAFF } from "../mock/seed";
import { useCatalogChanged } from "./catalogUi";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
jest.mock("expo-linking", () => ({ openURL: jest.fn(async () => true) }));
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }));
jest.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache/" },
  File: class {
    uri: string;
    constructor(dir: string, name: string) {
      this.uri = `${dir}${name}`;
    }
    create() {}
    write() {}
  },
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: require("react-native").View,
}));
let mockId = "1";
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, replace: mockReplace, canGoBack: () => true, push: mockPush }),
  useLocalSearchParams: () => ({ id: mockId }),
  useFocusEffect: (cb: () => void) => require("react").useEffect(cb, []),
}));
jest.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: { role: (globalThis as { __role?: string }).__role ?? "employee" } }) }));

async function setup(Screen: () => React.JSX.Element, creds = DEMO_STAFF) {
  __resetTokensForTests();
  (globalThis as { __role?: string }).__role = creds === DEMO_ADMIN ? "admin" : "employee";
  const api = new MockClient({ latencyMs: 0 });
  await saveTokens(await api.post<AuthTokens>("/api/auth/login", creds));
  await render(
    <ApiProvider client={api}>
      <Screen />
    </ApiProvider>,
  );
  return api;
}

beforeEach(() => {
  mockId = "1";
  for (const f of [mockBack, mockReplace, mockPush, Linking.openURL, Sharing.shareAsync]) (f as jest.Mock).mockClear();
  (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(true);
  (Sharing.shareAsync as jest.Mock).mockResolvedValue(undefined);
});

describe("invoice list", () => {
  it("lists newest first, filters by status chip and search, opens a row", async () => {
    await setup(Invoices);
    const nums = async () => (await screen.findAllByLabelText(/^Open INV-/)).map((n) => n.props.accessibilityLabel.slice(5));
    expect(await nums()).toEqual(["INV-0003", "INV-0002", "INV-0001", "INV-0004"]);
    await fireEvent.press(screen.getByLabelText("Show Cancelled invoices"));
    await waitFor(async () => expect(await nums()).toEqual(["INV-0003"]));
    expect(screen.getAllByText("Cancelled").length).toBeGreaterThan(1); // chip and badge
    await fireEvent.press(screen.getByLabelText("Show All invoices"));
    await fireEvent.changeText(screen.getByLabelText("Search invoices"), "ravi");
    await waitFor(async () => expect(await nums()).toEqual(["INV-0002"]));
    await fireEvent.press(screen.getByLabelText("Open INV-0002"));
    expect(mockPush).toHaveBeenCalledWith("/admin/invoices/2");
    await fireEvent.press(screen.getByText("New invoice"));
    expect(mockPush).toHaveBeenCalledWith("/admin/invoices/new");
  });

  it("blocks a From date after the To date and applies a valid range", async () => {
    const api = await setup(Invoices);
    await screen.findByLabelText("Open INV-0001");
    const spy = jest.spyOn(api, "getPage");
    await fireEvent.changeText(screen.getByLabelText("From date"), "2026-12-31");
    await fireEvent.changeText(screen.getByLabelText("To date"), "2026-01-01");
    expect(await screen.findByText("The From date must be on or before the To date.")).toBeTruthy();
    expect(spy.mock.calls.some(([, p]) => p?.date_from === "2026-12-31" && p?.date_to === "2026-01-01")).toBe(false);
    await fireEvent.changeText(screen.getByLabelText("To date"), "2999-01-01");
    await waitFor(() => expect(screen.queryByText("The From date must be on or before the To date.")).toBeNull());
    expect(await screen.findByText("No invoices found")).toBeTruthy();
  });
});

const fill = async (opts: { price?: string; qty?: string; desc?: string } = {}) => {
  await fireEvent.changeText(screen.getByLabelText("Description 1"), opts.desc ?? "Charger");
  if (opts.qty) await fireEvent.changeText(screen.getByLabelText("Quantity 1"), opts.qty);
  await fireEvent.changeText(screen.getByLabelText("Price (excl. GST) 1"), opts.price ?? "500");
};
const pickCustomer = async (name = "Ravi") => {
  await fireEvent.changeText(screen.getByLabelText("Search customers"), name);
  await fireEvent.press(await screen.findByLabelText(/^Choose /));
};
const text = (id: string) => (screen.getByTestId(id).children as string[]).join("");

describe("new invoice form", () => {
  it("shows live totals in order with GST and discount", async () => {
    await setup(NewInvoice);
    await fill({ qty: "2" });
    await fireEvent.press(screen.getByLabelText("GST 18% for item 1"));
    expect(text("t-subtotal")).toBe("₹1,000.00");
    expect(text("t-gst")).toBe("₹180.00");
    expect(text("t-total")).toBe("₹1,180.00");
    await fireEvent.changeText(screen.getByLabelText("Discount"), "80");
    await fireEvent.changeText(screen.getByLabelText("Amount paid"), "100");
    expect(text("t-discount")).toBe("-₹80.00");
    expect(text("t-total")).toBe("₹1,100.00");
    expect(text("t-paid")).toBe("₹100.00");
    expect(text("t-balance")).toBe("₹1,000.00");
    const order = ["Subtotal", "GST", "Discount (after tax)", "Total", "Paid", "Balance due"];
    for (const l of order) expect(screen.getAllByText(l).length).toBeGreaterThan(0);
  });

  it("warns on over-discount and clamps the total at 0", async () => {
    await setup(NewInvoice);
    await fill();
    await fireEvent.changeText(screen.getByLabelText("Discount"), "900");
    expect(screen.getByText("Discount is more than the subtotal plus GST.")).toBeTruthy();
    expect(text("t-total")).toBe("₹0.00");
  });

  it("hints that a catalog price may include GST after a product pick with GST", async () => {
    await setup(NewInvoice);
    await fireEvent.changeText(screen.getByLabelText("Pick product 1"), "charger");
    await fireEvent.press(await screen.findByLabelText(/^Link /, undefined, { timeout: 3000 }));
    expect(screen.getByLabelText("Price (excl. GST) 1").props.value).not.toBe("");
    expect(screen.queryByText(/Catalog price may already include GST/)).toBeNull();
    await fireEvent.press(screen.getByLabelText("GST 12% for item 1"));
    expect(screen.getByText(/Catalog price may already include GST/)).toBeTruthy();
  });

  it.each([
    ["₹500", { price: "₹500" }, /price must be a plain amount/],
    ["1,000", { price: "1,000" }, /price must be a plain amount/],
    ["1.234", { price: "1.234" }, /price must be a plain amount/],
    ["a 400-digit quantity", { qty: "7".repeat(400) }, /quantity must be a whole number from 1 to 100000/],
    ["quantity 100001", { qty: "100001" }, /quantity must be a whole number from 1 to 100000/],
  ])("shows a readable error for %s and posts nothing", async (_n, opts, msg) => {
    const api = await setup(NewInvoice);
    const post = jest.spyOn(api, "post");
    await pickCustomer();
    await fill(opts);
    await fireEvent.press(screen.getByText("Create invoice"));
    expect((await screen.findByRole("alert")).props.children).toMatch(msg);
    expect(post).not.toHaveBeenCalled();
  });

  it("blocks paid above the total", async () => {
    const api = await setup(NewInvoice);
    const post = jest.spyOn(api, "post");
    await pickCustomer();
    await fill();
    await fireEvent.changeText(screen.getByLabelText("Amount paid"), "501");
    await fireEvent.press(screen.getByText("Create invoice"));
    expect(await screen.findByText("Amount paid cannot be more than the total.")).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it("needs a customer", async () => {
    await setup(NewInvoice);
    await fill();
    await fireEvent.press(screen.getByText("Create invoice"));
    expect(await screen.findByText("Choose a customer.")).toBeTruthy();
  });

  it("posts the expected body, adds dues, tells the lists and opens the invoice", async () => {
    const changed = jest.fn();
    const Probe = () => {
      useCatalogChanged(changed);
      return <NewInvoice />;
    };
    const api = await setup(Probe);
    const post = jest.spyOn(api, "post");
    await pickCustomer();
    await fill({ qty: "2" });
    await fireEvent.press(screen.getByLabelText("GST 18% for item 1"));
    await fireEvent.changeText(screen.getByLabelText("Amount paid"), "1000");
    await fireEvent(screen.getByLabelText("Add unpaid balance to customer's dues"), "valueChange", true);
    expect(screen.getByText(/₹180.00 will be added to the customer's dues\./)).toBeTruthy();
    await fireEvent.press(screen.getByText("Create invoice"));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/admin/invoices/5"));
    const [path, sent] = post.mock.calls.find(([p]) => p === "/api/admin/invoices")!;
    expect(path).toBe("/api/admin/invoices");
    expect(sent).toEqual({
      customer_id: 2,
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      items: [{ description: "Charger", quantity: 2, unit_price: "500", tax_rate: "18" }],
      discount: "0",
      amount_paid: "1000",
      add_remainder_to_dues: true,
    });
    expect(api.db.customers.find((c) => c.id === 2)!.dues).toBe("180.00");
    expect(changed).toHaveBeenCalled();
  });

  it("a double tap posts once", async () => {
    const api = await setup(NewInvoice);
    let release!: () => void;
    const real = api.post.bind(api);
    const post = jest.spyOn(api, "post").mockImplementation(async (p: string, b?: unknown) => {
      if (p === "/api/admin/invoices") await new Promise<void>((r) => (release = r));
      return real(p, b);
    });
    await pickCustomer();
    await fill();
    const btn = screen.getByText("Create invoice");
    await fireEvent.press(btn);
    await fireEvent.press(btn);
    await fireEvent.press(btn);
    await act(async () => release());
    await waitFor(() => expect(mockReplace).toHaveBeenCalledTimes(1));
    expect(post.mock.calls.filter(([p]) => p === "/api/admin/invoices")).toHaveLength(1);
    expect(api.db.invoices).toHaveLength(5);
  });

  it("shows the server's message and allows a retry after a failure", async () => {
    const api = await setup(NewInvoice);
    await pickCustomer();
    await fill();
    api.db.customers.splice(api.db.customers.findIndex((c) => c.id === 2), 1);
    await fireEvent.press(screen.getByText("Create invoice"));
    expect(await screen.findByText("Customer not found")).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByText("Create invoice")).toBeTruthy(); // button is usable again
  });

  it("quick-creates a customer and selects it", async () => {
    const api = await setup(NewInvoice);
    await fireEvent.press(screen.getByText("Add new customer"));
    await fireEvent.changeText(screen.getByLabelText("New customer name"), "Quick Q");
    await fireEvent.changeText(screen.getByLabelText("New customer phone"), "12");
    await fireEvent.press(screen.getByText("Save customer"));
    expect(await screen.findByText("Enter a valid 10-digit mobile number.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("New customer phone"), "9000000009");
    await fireEvent.press(screen.getByText("Save customer"));
    expect(await screen.findByText("Quick Q")).toBeTruthy();
    expect(api.db.customers.some((c) => c.name === "Quick Q" && c.phone === "9000000009")).toBe(true);
    expect(screen.getByLabelText("Change customer")).toBeTruthy();
  });

  it("adds and removes item rows", async () => {
    await setup(NewInvoice);
    expect(screen.queryByLabelText("Remove item 1")).toBeNull();
    await fireEvent.press(screen.getByText("Add item"));
    expect(screen.getByLabelText("Description 2")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Remove item 2"));
    expect(screen.queryByLabelText("Description 2")).toBeNull();
  });
});

describe("invoice detail", () => {
  it("shows the full invoice with balance and the dues note", async () => {
    const api = await setup(InvoiceDetail);
    const inv = await api.post<Invoice>("/api/admin/invoices", {
      customer_id: 2, items: [{ description: "Case", quantity: 2, unit_price: "100", tax_rate: "18" }], discount: "10", amount_paid: "100", add_remainder_to_dues: true,
    });
    api.db.invoices.splice(0, 0); // keep
    mockId = String(inv.id);
    await screen.unmount();
    await render(
      <ApiProvider client={api}>
        <InvoiceDetail />
      </ApiProvider>,
    );
    expect(await screen.findByText("INV-0005")).toBeTruthy();
    expect(screen.getByText("Ravi Kumar")).toBeTruthy();
    expect(screen.getByText("Case")).toBeTruthy();
    expect(screen.getByText("₹226.00")).toBeTruthy(); // total 200 + 36 - 10
    expect(screen.getByText("₹126.00")).toBeTruthy(); // balance
    expect(screen.getByText(/₹126.00 was added to the customer's dues\./)).toBeTruthy();
  });

  it("an employee has no Cancel button; an unknown invoice says not found", async () => {
    await setup(InvoiceDetail);
    await screen.findByText("INV-0001");
    expect(screen.queryByText("Cancel invoice")).toBeNull();
    mockId = "999";
    await screen.unmount();
    const api = await setup(InvoiceDetail);
    expect(api).toBeTruthy();
    expect(await screen.findByText("Invoice not found.")).toBeTruthy();
  });

  it("admin cancels after a confirm that says dues are reversed; cancelling again shows the 409 message", async () => {
    const changed = jest.fn();
    const Probe = () => {
      useCatalogChanged(changed);
      return <InvoiceDetail />;
    };
    const api = await setup(Probe, DEMO_ADMIN);
    const withDues = await api.post<Invoice>("/api/admin/invoices", { customer_id: 2, items: [{ description: "X", quantity: 1, unit_price: "300" }], add_remainder_to_dues: true });
    mockId = String(withDues.id);
    await screen.unmount();
    await render(
      <ApiProvider client={api}>
        <Probe />
      </ApiProvider>,
    );
    await fireEvent.press(await screen.findByText("Cancel invoice"));
    expect(screen.getByText(/reduce the customer's dues by ₹300.00/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Keep invoice"));
    expect(screen.queryByText("Yes, cancel invoice")).toBeNull();
    // somebody else cancels first
    await fireEvent.press(screen.getByText("Cancel invoice"));
    api.db.invoices.find((i) => i.id === withDues.id)!.status = "cancelled";
    await fireEvent.press(screen.getByText("Yes, cancel invoice"));
    expect(await screen.findByText("Invoice is already cancelled")).toBeTruthy();
    // a fresh cancel works and reverses dues
    api.db.invoices.find((i) => i.id === withDues.id)!.status = "active";
    await fireEvent.press(screen.getByText("Yes, cancel invoice"));
    expect(await screen.findByText("Invoice cancelled.")).toBeTruthy();
    expect(api.db.customers.find((c) => c.id === 2)!.dues).toBe("0.00");
    expect(changed).toHaveBeenCalled();
    expect(screen.queryByText("Cancel invoice")).toBeNull();
    expect(screen.queryByText("Balance due")).toBeNull();
    expect(screen.getByText(/dues it added were reversed/)).toBeTruthy();
    expect(screen.queryByText(/was added to the customer's dues/)).toBeNull();
  });

  it("shares the PDF through the share sheet", async () => {
    await setup(InvoiceDetail);
    await fireEvent.press(await screen.findByText("Download / Share PDF"));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledWith("file:///cache/INV-0001.pdf", expect.objectContaining({ mimeType: "application/pdf" })));
  });

  it("falls back to WhatsApp text when sharing is unavailable or fails", async () => {
    await setup(InvoiceDetail);
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValueOnce(false);
    await fireEvent.press(await screen.findByText("Download / Share PDF"));
    expect(await screen.findByText(/Sharing is not available on this device/)).toBeTruthy();
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
    (Sharing.shareAsync as jest.Mock).mockRejectedValueOnce(new Error("boom"));
    await fireEvent.press(screen.getByText("Download / Share PDF"));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Could not share the PDF/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Send on WhatsApp"));
    const url = (Linking.openURL as jest.Mock).mock.calls[0][0] as string;
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543201\?text=/);
    expect(decodeURIComponent(url)).toContain("Invoice INV-0001");
  });

  it("on web it opens the PDF in a new tab", async () => {
    const open = jest.fn();
    const was = Platform.OS;
    (Platform as { OS: string }).OS = "web";
    (globalThis as unknown as { window: { open: jest.Mock } }).window = { open } as never;
    (globalThis as unknown as { URL: { createObjectURL: () => string } }).URL.createObjectURL = () => "blob:pdf";
    try {
      await setup(InvoiceDetail);
      await fireEvent.press(await screen.findByText("Download / Share PDF"));
      await waitFor(() => expect(open).toHaveBeenCalledWith("blob:pdf", "_blank"));
      expect(Sharing.shareAsync).not.toHaveBeenCalled();
    } finally {
      (Platform as { OS: string }).OS = was;
    }
  });

  it("a double tap on share downloads once", async () => {
    const api = await setup(InvoiceDetail);
    const real = api.download.bind(api);
    let release!: () => void;
    const dl = jest.spyOn(api, "download").mockImplementation(async (p: string) => {
      await new Promise<void>((r) => (release = r));
      return real(p);
    });
    const btn = await screen.findByText("Download / Share PDF");
    await fireEvent.press(btn);
    await fireEvent.press(btn);
    await act(async () => release());
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    expect(dl).toHaveBeenCalledTimes(1);
  });
});

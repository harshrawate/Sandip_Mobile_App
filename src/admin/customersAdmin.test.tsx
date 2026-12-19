import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import CustomerForm from "../../app/admin/customers/[id]";
import Customers from "../../app/admin/customers/index";
import { ApiProvider } from "../api/ApiProvider";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens } from "../api/types";
import { MockClient } from "../mock/MockClient";
import { DEMO_ADMIN, DEMO_STAFF } from "../mock/seed";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
jest.mock("expo-linking", () => ({ openURL: jest.fn(async () => true) }));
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
  mockId = "new";
  mockBack.mockClear();
  mockPush.mockClear();
  (Linking.openURL as jest.Mock).mockClear();
});

describe("customers list", () => {
  it("lists by highest dues, searches, calls", async () => {
    await setup(Customers);
    const names = async () => (await screen.findAllByLabelText(/^Edit /)).map((n) => n.props.accessibilityLabel);
    expect(await names()).toEqual(["Edit Meena Shah", "Edit Asha Patil", "Edit Ravi Kumar"]);
    expect(screen.getByText("Dues ₹2,750.50")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Call Asha Patil"));
    expect(Linking.openURL).toHaveBeenCalledWith("tel:+919876543201");
    await fireEvent.press(screen.getByLabelText("Sort by Name"));
    await waitFor(async () => expect(await names()).toEqual(["Edit Asha Patil", "Edit Meena Shah", "Edit Ravi Kumar"]));
    await fireEvent.changeText(screen.getByLabelText("Search customers"), "ravi");
    await waitFor(() => expect(screen.queryByLabelText("Edit Asha Patil")).toBeNull());
    expect(screen.getByLabelText("Edit Ravi Kumar")).toBeTruthy();
  });

  it("employee has no delete", async () => {
    await setup(Customers);
    await screen.findByLabelText("Edit Asha Patil");
    expect(screen.queryByLabelText("Delete Asha Patil")).toBeNull();
  });

  it("admin deletes a customer without invoices; one with invoices shows the 409 message", async () => {
    const api = await setup(Customers, DEMO_ADMIN);
    const withInvoice = api.db.customers.find((c) => api.db.invoices.some((i) => i.customer_id === c.id))!;
    const free = { id: 50, name: "Zed Free", phone: "9876543299", address: "", dues: "0.00", note: "", created_at: new Date().toISOString() };
    api.db.customers.push(free);
    await fireEvent.press(await screen.findByLabelText("Sort by Name")); // reload
    await fireEvent.press(await screen.findByLabelText(`Delete ${withInvoice.name}`));
    await fireEvent.press(screen.getByText("Yes, delete"));
    expect(await screen.findByText("This customer has invoices and cannot be deleted")).toBeTruthy();
    expect(api.db.customers.some((c) => c.id === withInvoice.id)).toBe(true);
    await fireEvent.press(screen.getByLabelText(`Delete ${free.name}`));
    await fireEvent.press(screen.getAllByText("Yes, delete").at(-1)!);
    await waitFor(() => expect(api.db.customers.some((c) => c.id === free.id)).toBe(false));
  });
});

describe("customer form", () => {
  it("creates with a normalised phone", async () => {
    const api = await setup(CustomerForm);
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Fresh Face");
    await fireEvent.changeText(screen.getByLabelText("Phone"), "+91 98765 43210");
    await fireEvent.changeText(screen.getByLabelText("Dues"), "300");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(api.db.customers.find((c) => c.name === "Fresh Face")).toMatchObject({ phone: "9876543210", dues: "300.00" });
  });

  it("shows a phone message and does not save an invalid phone or dues", async () => {
    const api = await setup(CustomerForm);
    const before = api.db.customers.length;
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Bad");
    await fireEvent.changeText(screen.getByLabelText("Phone"), "12345");
    await fireEvent.changeText(screen.getByLabelText("Dues"), "1,000");
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText(/valid 10-digit mobile number/)).toBeTruthy();
    expect(screen.getByText(/plain amount/)).toBeTruthy();
    expect(api.db.customers).toHaveLength(before);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("editing only the address sends only address", async () => {
    mockId = "1";
    const api = await setup(CustomerForm);
    const patch = jest.spyOn(api, "patch");
    await fireEvent.changeText(await screen.findByDisplayValue("12 Market Road"), "99 New Road");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(patch).toHaveBeenCalledWith("/api/admin/customers/1", { address: "99 New Road" });
  });

  it("does not overwrite dues changed elsewhere: untouched dues are not sent", async () => {
    mockId = "1";
    const api = await setup(CustomerForm);
    await screen.findByDisplayValue("1500.00");
    api.db.customers[0].dues = "400.00"; // another device took a payment meanwhile
    await fireEvent.changeText(screen.getByLabelText("Name"), "Asha P");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(api.db.customers[0]).toMatchObject({ name: "Asha P", dues: "400.00" });
  });

  it("received payment subtracts, and more than the dues clamps to zero", async () => {
    mockId = "1";
    const api = await setup(CustomerForm);
    await screen.findByDisplayValue("1500.00");
    await fireEvent.changeText(screen.getByLabelText("Amount received"), "500");
    await fireEvent.press(screen.getByText("Record payment"));
    expect(await screen.findByText(/Dues now ₹1,000\.00/)).toBeTruthy();
    expect(api.db.customers[0].dues).toBe("1000.00");
    await fireEvent.changeText(screen.getByLabelText("Amount received"), "5000");
    await fireEvent.press(screen.getByText("Record payment"));
    expect(await screen.findByText(/Dues cleared/)).toBeTruthy();
    expect(api.db.customers[0].dues).toBe("0.00");
    expect(screen.getByDisplayValue("0.00")).toBeTruthy();
    expect(screen.queryByLabelText("Amount received")).toBeNull();
  });

  it("rejects a zero or malformed payment amount", async () => {
    mockId = "1";
    const api = await setup(CustomerForm);
    await screen.findByDisplayValue("1500.00");
    await fireEvent.changeText(screen.getByLabelText("Amount received"), "0");
    await fireEvent.press(screen.getByText("Record payment"));
    expect(await screen.findByText(/Enter the amount received/)).toBeTruthy();
    expect(api.db.customers[0].dues).toBe("1500.00");
  });

  it("a payment refused because dues changed elsewhere refreshes the figure", async () => {
    mockId = "1";
    const api = await setup(CustomerForm);
    await screen.findByDisplayValue("1500.00");
    api.db.customers[0].dues = "200.00";
    await fireEvent.changeText(screen.getByLabelText("Amount received"), "1500");
    await fireEvent.press(screen.getByText("Record payment"));
    expect(await screen.findByText("Current dues: ₹200.00")).toBeTruthy();
    await fireEvent.press(screen.getByText("Record payment"));
    expect(await screen.findByText(/Dues cleared/)).toBeTruthy();
    expect(api.db.customers[0].dues).toBe("0.00");
  });
});

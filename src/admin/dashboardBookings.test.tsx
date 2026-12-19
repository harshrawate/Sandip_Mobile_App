import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import Bookings from "../../app/admin/bookings";
import Dashboard from "../../app/admin/index";
import { ApiProvider } from "../api/ApiProvider";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens } from "../api/types";
import { MockClient } from "../mock/MockClient";
import { DEMO_STAFF } from "../mock/seed";

jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
jest.mock("expo-linking", () => ({ openURL: jest.fn(async () => undefined) }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: require("react-native").View,
}));

async function setup(Screen: () => React.JSX.Element) {
  __resetTokensForTests();
  const api = new MockClient({ latencyMs: 0 });
  await saveTokens(await api.post<AuthTokens>("/api/auth/login", DEMO_STAFF));
  await render(
    <ApiProvider client={api}>
      <Screen />
    </ApiProvider>,
  );
  return api;
}

beforeEach(() => (Linking.openURL as jest.Mock).mockClear());

describe("dashboard screen", () => {
  it("shows the cards and the latest 5 bookings", async () => {
    const api = await setup(Dashboard);
    expect(await screen.findByLabelText("Total dues: ₹4,251")).toBeTruthy(); // 4250.50 rounds for display
    expect(screen.getByLabelText("Stock-in this month: ₹9,495")).toBeTruthy();
    expect(screen.getByLabelText("Invoices this month: ₹20,298")).toBeTruthy();
    expect(screen.getByLabelText("New bookings today: 3")).toBeTruthy();
    const waiting = api.db.bookings.filter((b) => b.status === "new").length;
    expect(screen.getByLabelText(`Bookings waiting: ${waiting}`)).toBeTruthy();
    expect(screen.getAllByLabelText(/^Call /)).toHaveLength(5);
  });

  it("shows an error with retry", async () => {
    __resetTokensForTests(); // anonymous: 401
    const api = new MockClient({ latencyMs: 0 });
    await render(
      <ApiProvider client={api}>
        <Dashboard />
      </ApiProvider>,
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Try again")).toBeTruthy();
  });
});

describe("bookings screen", () => {
  it("pages 20 at a time and loads more", async () => {
    const api = await setup(Bookings);
    expect(await screen.findByText("Showing 20 of 26")).toBeTruthy();
    await fireEvent.press(screen.getByText("Load more"));
    expect(await screen.findByText("Showing 26 of 26")).toBeTruthy();
    expect(api.db.bookings).toHaveLength(26);
  });

  it("filters by status chip", async () => {
    const api = await setup(Bookings);
    await screen.findByText("Showing 20 of 26");
    const closed = api.db.bookings.filter((b) => b.status === "closed").length;
    await fireEvent.press(screen.getByLabelText("Show closed bookings"));
    expect(await screen.findByText(`Showing ${closed} of ${closed}`)).toBeTruthy();
    expect(screen.getByLabelText("Show closed bookings").props.accessibilityState.selected).toBe(true);
  });

  it("call and WhatsApp open links", async () => {
    const api = await setup(Bookings);
    await screen.findByText("Showing 20 of 26");
    const newest = api.db.bookings[api.db.bookings.length - 1];
    await fireEvent.press(screen.getAllByLabelText(`Call ${newest.name}`)[0]);
    expect(Linking.openURL).toHaveBeenLastCalledWith(`tel:+91${newest.phone}`);
    await fireEvent.press(screen.getAllByLabelText(`WhatsApp ${newest.name}`)[0]);
    expect(Linking.openURL).toHaveBeenLastCalledWith(`https://wa.me/91${newest.phone}`);
  });

  it("status change shows busy, then updates the row locally", async () => {
    const api = await setup(Bookings);
    await screen.findByText("Showing 20 of 26");
    const top = api.db.bookings[api.db.bookings.length - 1]; // newest, status new
    expect(top.status).toBe("new");
    let release!: () => void;
    const real = api.patch.bind(api);
    jest.spyOn(api, "patch").mockImplementation(async (...a: Parameters<typeof api.patch>) => {
      await new Promise<void>((r) => (release = r));
      return real(...a);
    });
    // Demo names repeat across rows, so compare counts instead of expecting uniqueness.
    const before = screen.getAllByLabelText(`Mark ${top.name} as contacted`).length;
    const newBefore = screen.queryAllByLabelText(`Mark ${top.name} as new`).length;
    const btn = screen.getAllByLabelText(`Mark ${top.name} as contacted`)[0];
    await fireEvent.press(btn);
    await waitFor(() => expect(screen.getAllByLabelText(`Mark ${top.name} as contacted`)[0].props.accessibilityState.busy).toBe(true));
    await act(async () => release());
    await waitFor(() => expect(api.db.bookings.find((b) => b.id === top.id)?.status).toBe("contacted"));
    // The row now offers "new" (its old status) and no longer offers "contacted".
    await waitFor(() => expect(screen.queryAllByLabelText(`Mark ${top.name} as contacted`)).toHaveLength(before - 1));
    expect(screen.queryAllByLabelText(`Mark ${top.name} as new`)).toHaveLength(newBefore + 1);
    expect(within(screen.getAllByLabelText(`Mark ${top.name} as new`)[0]).queryByText("New")).toBeTruthy();
  });

  it("shows an error when the update fails", async () => {
    const api = await setup(Bookings);
    await screen.findByText("Showing 20 of 26");
    jest.spyOn(api, "patch").mockRejectedValue(new Error("boom"));
    const top = api.db.bookings[api.db.bookings.length - 1];
    await fireEvent.press(screen.getAllByLabelText(`Mark ${top.name} as visited`)[0]);
    expect(await screen.findByText("Could not update.")).toBeTruthy();
  });
});

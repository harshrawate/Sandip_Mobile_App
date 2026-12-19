import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { markIntentionalLogout } from "./logoutIntent";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { View, Text } from "react-native";
import AdminLayout from "../../app/admin/_layout";
import AdminLogin from "../../app/admin/login";
import AdminIndex from "../../app/admin/index";
import Employees from "../../app/admin/employees";
import ShopProfile from "../../app/admin/shop-profile";
import More from "../../app/admin/more";
import { ApiProvider } from "../api/ApiProvider";
import { AuthProvider } from "../auth/AuthContext";
import { __resetApiForTests } from "../api/client";
import { __resetTokensForTests, getAccessToken, getRefreshToken, logoutOnce } from "../api/tokenStore";

const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockStore.set(k, v),
  deleteItemAsync: async (k: string) => void mockStore.delete(k),
}));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);

// Lets a test hold back navigation by replace(): calls queue up until flushed, like a router that commits on a later tick.
const mockDeferred: { on: boolean; queue: (() => void)[] } = { on: false, queue: [] };
jest.mock("expo-router", () => {
  const actual = jest.requireActual("expo-router");
  return {
    ...actual,
    useRouter: () => {
      const r = actual.useRouter();
      return {
        ...r,
        replace: (...a: unknown[]) => {
          if (mockDeferred.on) mockDeferred.queue.push(() => r.replace(...a));
          else r.replace(...a);
        },
      };
    },
  };
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const person = (role: string) => ({ id: 1, name: "Asha", email: "a@b.c", role, is_active: true });
const tokens = (role: string) => ({ access_token: "a1", refresh_token: "r1", user: person(role) });

let fetchMock: jest.Mock;
beforeEach(() => {
  const err = console.error;
  jest.spyOn(console, "error").mockImplementation((...a: unknown[]) => {
    if (!String(a[0]).includes("act(")) err(...a);
  });
  markIntentionalLogout(false);
  mockDeferred.on = false;
  mockDeferred.queue = [];
  mockStore.clear();
  __resetTokensForTests();
  __resetApiForTests();
  process.env.EXPO_PUBLIC_API_URL = "https://api.example.com";
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => jest.restoreAllMocks());

function Wrap({ children }: { children?: React.ReactNode }) {
  return (
    <ApiProvider>
      <AuthProvider>{children}</AuthProvider>
    </ApiProvider>
  );
}
function RootLayout() {
  const { Slot } = require("expo-router");
  return (
    <Wrap>
      <Slot />
    </Wrap>
  );
}

const files = {
  _layout: RootLayout,
  "(public)/_layout": () => {
    const { Slot } = require("expo-router");
    return <Slot />;
  },
  "(public)/index": () => (
    <View>
      <Text>Public home</Text>
    </View>
  ),
  "admin/_layout": AdminLayout,
  "admin/login": AdminLogin,
  "admin/index": AdminIndex,
  "admin/employees": Employees,
  "admin/shop-profile": ShopProfile,
  "admin/products/index": () => <Text>Products page</Text>,
  "admin/more": More,
  "admin/bookings": () => <Text>Bookings page</Text>,
  "admin/customers/index": () => <Text>Customers page</Text>,
  "admin/invoices/index": () => <Text>Invoices page</Text>,
  "admin/invoices/new": () => <Text>New invoice page</Text>,
  "admin/invoices/[id]": () => <Text>Invoice page</Text>,
  "admin/offers/index": () => <Text>Offers page</Text>,
  "admin/stock/index": () => <Text>Stock page</Text>,
};

function signedIn(role: string) {
  mockStore.set("refresh_token", "r1");
  fetchMock.mockImplementation(async (url: string) => {
    if (String(url).endsWith("/api/auth/refresh")) return json(200, tokens(role));
    return json(404, { detail: "nf" });
  });
}

async function openMore() {
  await fireEvent.press(await screen.findByLabelText("More"));
}

describe("admin shell", () => {
  it("unauthenticated visit to an admin route redirects to login", async () => {
    await renderRouter(files, { initialUrl: "/admin/products" });
    expect(await screen.findByText("Sign in")).toBeTruthy();
    expect(screen.getByText("Staff login")).toBeTruthy();
  });

  it("wrong password shows a message", async () => {
    fetchMock.mockResolvedValue(json(401, { detail: "nope" }));
    await renderRouter(files, { initialUrl: "/admin/login" });
    await fireEvent.changeText(await screen.findByLabelText("Email"), "a@b.c");
    await fireEvent.changeText(screen.getByLabelText("Password"), "bad");
    await fireEvent.press(screen.getByText("Sign in"));
    expect(await screen.findByText("Invalid email or password")).toBeTruthy();
  });

  it("rate limit shows the 429 text", async () => {
    fetchMock.mockResolvedValue(json(429, { detail: "slow" }));
    await renderRouter(files, { initialUrl: "/admin/login" });
    await fireEvent.changeText(await screen.findByLabelText("Email"), "a@b.c");
    await fireEvent.changeText(screen.getByLabelText("Password"), "bad");
    await fireEvent.press(screen.getByText("Sign in"));
    expect(await screen.findByText(/Too many attempts/)).toBeTruthy();
  });

  it("successful login lands on the dashboard", async () => {
    fetchMock.mockResolvedValue(json(200, tokens("admin")));
    await renderRouter(files, { initialUrl: "/admin/login" });
    await fireEvent.changeText(await screen.findByLabelText("Email"), "a@b.c");
    await fireEvent.changeText(screen.getByLabelText("Password"), "right");
    await fireEvent.press(screen.getByText("Sign in"));
    expect(await screen.findByRole("header", { name: "Dashboard" })).toBeTruthy();
    expect(await getRefreshToken()).toBe("r1");
  });

  it("restore with a network error shows Retry and keeps the token", async () => {
    mockStore.set("refresh_token", "r1");
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));
    await renderRouter(files, { initialUrl: "/admin" });
    expect(await screen.findByText("Try again")).toBeTruthy();
    expect(await getRefreshToken()).toBe("r1");
    signedIn("admin");
    await fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByRole("header", { name: "Dashboard" })).toBeTruthy();
  });

  it("401 on restore clears the token and shows login", async () => {
    mockStore.set("refresh_token", "r1");
    fetchMock.mockResolvedValue(json(401, { detail: "bad" }));
    await renderRouter(files, { initialUrl: "/admin" });
    expect(await screen.findByText("Sign in")).toBeTruthy();
    expect(await getRefreshToken()).toBeNull();
  });

  it("employee More sheet lacks Employees and Shop profile", async () => {
    signedIn("employee");
    await renderRouter(files, { initialUrl: "/admin" });
    await openMore();
    expect(await screen.findByLabelText("Products")).toBeTruthy();
    expect(screen.getByLabelText("Offers")).toBeTruthy();
    expect(screen.getByLabelText("Stock")).toBeTruthy();
    expect(screen.queryByLabelText("Employees")).toBeNull();
    expect(screen.queryByLabelText("Shop profile")).toBeNull();
    expect(screen.getByLabelText("Exit to shop view")).toBeTruthy();
    expect(screen.getByLabelText("Logout")).toBeTruthy();
  });

  it("admin More sheet has Employees and Shop profile", async () => {
    signedIn("admin");
    await renderRouter(files, { initialUrl: "/admin" });
    await openMore();
    expect(await screen.findByLabelText("Employees")).toBeTruthy();
    expect(screen.getByLabelText("Shop profile")).toBeTruthy();
  });

  it("More sheet navigates and highlights the active item", async () => {
    signedIn("admin");
    await renderRouter(files, { initialUrl: "/admin" });
    await openMore();
    await fireEvent.press(await screen.findByLabelText("Products"));
    expect(await screen.findByText("Products page")).toBeTruthy();
    expect(screen).toHavePathname("/admin/products");
    await openMore();
    expect((await screen.findByLabelText("Products")).props.accessibilityState.selected).toBe(true);
  });

  it("Exit to shop view returns to the public tabs", async () => {
    signedIn("admin");
    await renderRouter(files, { initialUrl: "/admin" });
    await openMore();
    await fireEvent.press(await screen.findByLabelText("Exit to shop view"));
    expect(await screen.findByText("Public home")).toBeTruthy();
    expect(screen).toHavePathname("/");
  });

  it("role user sees Not allowed with an Exit", async () => {
    signedIn("user");
    await renderRouter(files, { initialUrl: "/admin" });
    expect(await screen.findByText("Not allowed")).toBeTruthy();
    await fireEvent.press(screen.getByText("Exit"));
    expect(await screen.findByText("Public home")).toBeTruthy();
  });

  it("employee hitting /admin/employees is redirected to the dashboard", async () => {
    signedIn("employee");
    await renderRouter(files, { initialUrl: "/admin/employees" });
    await waitFor(() => expect(screen).toHavePathname("/admin"));
    expect(screen.queryByRole("header", { name: "Employees" })).toBeNull();
  });

  it("admin can open /admin/employees", async () => {
    signedIn("admin");
    await renderRouter(files, { initialUrl: "/admin/employees" });
    expect(await screen.findByRole("header", { name: "Employees" })).toBeTruthy();
    expect(screen).toHavePathname("/admin/employees");
  });

  it("logout clears the session and returns to public home", async () => {
    signedIn("admin");
    await renderRouter(files, { initialUrl: "/admin" });
    await openMore();
    await fireEvent.press(await screen.findByLabelText("Logout"));
    expect(await screen.findByText("Public home")).toBeTruthy();
    await waitFor(() => expect(mockStore.has("refresh_token")).toBe(false)); // storage delete finished
    expect(await getRefreshToken()).toBeNull();
    expect(await getAccessToken()).toBeNull();
  });

  it("logout lands on public home even when router.replace commits late", async () => {
    signedIn("admin");
    await renderRouter(files, { initialUrl: "/admin" });
    await openMore();
    const logoutRow = await screen.findByLabelText("Logout");
    mockDeferred.on = true;
    await fireEvent.press(logoutRow);
    // The component's own replace("/") has not committed; the guard alone must route to the public home.
    expect(await screen.findByText("Public home")).toBeTruthy();
    expect(screen).toHavePathname("/");
    expect(mockDeferred.queue.length).toBe(1);
    await act(async () => mockDeferred.queue.splice(0).forEach((f) => f()));
    expect(screen).toHavePathname("/");
    await waitFor(() => expect(mockStore.has("refresh_token")).toBe(false));
    expect(await getRefreshToken()).toBeNull();
  });

  it("after an intentional logout, a later anonymous visit to /admin goes to login", async () => {
    signedIn("admin");
    await renderRouter(files, { initialUrl: "/admin" });
    await openMore();
    await fireEvent.press(await screen.findByLabelText("Logout"));
    expect(await screen.findByText("Public home")).toBeTruthy();
    await waitFor(() => expect(mockStore.has("refresh_token")).toBe(false));
    // No manual flag reset here: the intent must have been consumed by leaving the admin area.
    await act(async () => router.navigate("/admin"));
    expect(await screen.findByText("Sign in")).toBeTruthy();
    expect(screen).toHavePathname("/admin/login");
  });

  it("a forced logout (failed refresh) still goes to the login screen", async () => {
    signedIn("admin");
    await renderRouter(files, { initialUrl: "/admin" });
    await screen.findByRole("header", { name: "Dashboard" });
    await act(async () => {
      await logoutOnce();
    });
    expect(await screen.findByText("Sign in")).toBeTruthy();
    expect(screen).toHavePathname("/admin/login");
  });

  it("/admin/more redirects to the dashboard", async () => {
    signedIn("admin");
    await renderRouter(files, { initialUrl: "/admin/more" });
    await waitFor(() => expect(screen).toHavePathname("/admin"));
    expect(await screen.findByRole("header", { name: "Dashboard" })).toBeTruthy();
  });

  it("Not allowed screen has Logout that clears the session", async () => {
    signedIn("user");
    await renderRouter(files, { initialUrl: "/admin" });
    await screen.findByText("Not allowed");
    await fireEvent.press(screen.getByText("Logout"));
    expect(await screen.findByText("Public home")).toBeTruthy();
    await waitFor(() => expect(mockStore.has("refresh_token")).toBe(false)); // storage delete finished
    expect(await getRefreshToken()).toBeNull();
  });

  it("login: show/hide password toggle", async () => {
    await renderRouter(files, { initialUrl: "/admin/login" });
    const pw = await screen.findByLabelText("Password");
    expect(pw.props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByLabelText("Show password"));
    expect(screen.getByLabelText("Password").props.secureTextEntry).toBe(false);
    expect(screen.getByLabelText("Hide password")).toBeTruthy();
  });

  it("login: empty fields show validation and make no request", async () => {
    await renderRouter(files, { initialUrl: "/admin/login" });
    await fireEvent.press(await screen.findByText("Sign in"));
    expect(await screen.findByText("Enter your email and password")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("login: double submit sends one request", async () => {
    let release!: (r: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((res) => (release = res)));
    await renderRouter(files, { initialUrl: "/admin/login" });
    await fireEvent.changeText(await screen.findByLabelText("Email"), "a@b.c");
    await fireEvent.changeText(screen.getByLabelText("Password"), "pw");
    await fireEvent.press(screen.getByText("Sign in"));
    await fireEvent.press(screen.getByText("Sign in"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => release(json(200, tokens("admin"))));
    expect(await screen.findByRole("header", { name: "Dashboard" })).toBeTruthy();
  });

  it("login: already signed in redirects to the dashboard", async () => {
    signedIn("employee");
    await renderRouter(files, { initialUrl: "/admin/login" });
    await waitFor(() => expect(screen).toHavePathname("/admin"));
  });
});

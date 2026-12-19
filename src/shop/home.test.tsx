import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import * as Linking from "expo-linking";
import Home from "../../app/(public)/index";
import { ApiProvider } from "../api/ApiProvider";
import type { ApiClient, QueryParams } from "../api/client";
import { __resetTokensForTests } from "../api/tokenStore";
import { MockClient } from "../mock/MockClient";
import { SHOP_NAME } from "../shopConfig";
import { ShopProfileProvider, __resetShopProfileForTests, useShopProfile } from "./ShopProfileContext";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("expo-linking", () => ({ openURL: jest.fn(async () => undefined) }));
jest.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: require("react-native").View,
}));

class TestClient extends MockClient {
  constructor(private over: Record<string, (p?: QueryParams) => unknown> = {}) {
    super({ latencyMs: 0 });
  }
  gate: Promise<void> | null = null;
  override async get<T>(path: string, params?: QueryParams): Promise<T> {
    if (this.gate && path === "/api/products") await this.gate;
    const o = this.over[path];
    if (o) return o(params) as T;
    return super.get<T>(path, params);
  }
}

function app(client: ApiClient) {
  return (
    <ApiProvider client={client}>
      <ShopProfileProvider>
        <Home />
      </ShopProfileProvider>
    </ApiProvider>
  );
}

beforeEach(() => {
  __resetTokensForTests();
  __resetShopProfileForTests();
  mockPush.mockClear();
  (Linking.openURL as jest.Mock).mockClear();
});

test("shows skeletons then categories and featured products", async () => {
  const client = new TestClient();
  let release!: () => void;
  client.gate = new Promise<void>((r) => (release = r));
  await render(app(client));
  expect(screen.getAllByTestId("skeleton-card", { hidden: true }).length).toBeGreaterThan(0);
  release();
  await waitFor(() => expect(screen.getAllByLabelText(/ category$/).length).toBe(3));
  await waitFor(() => expect(screen.queryAllByTestId("skeleton-card", { hidden: true })).toHaveLength(0));
  expect(screen.getByText("Featured products")).toBeTruthy();
  expect(screen.getAllByLabelText(/₹/).length).toBeGreaterThan(0);
});

test("hides the featured row when empty", async () => {
  await render(
    app(new TestClient({ "/api/products": () => [] })),
  );
  await waitFor(() => expect(screen.getAllByLabelText(/ category$/).length).toBe(3));
  expect(screen.queryByText("Featured products")).toBeNull();
});

test("shows retry on failure", async () => {
  await render(app(new TestClient({ "/api/categories": () => Promise.reject(new Error("x")) })));
  expect(await screen.findByText("Try again")).toBeTruthy();
});

test("search submit navigates to shop with q", async () => {
  await render(app(new TestClient()));
  const input = screen.getByLabelText("Search products");
  await fireEvent.changeText(input, "  vivo ");
  await fireEvent(input, "submitEditing");
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/shop", params: { q: "vivo" } });
});

test("Call button builds tel link from profile; WhatsApp and Map are safe links", async () => {
  await render(app(new TestClient()));
  const call = await screen.findByText("Call");
  await waitFor(() => expect(screen.getByText(/123 Placeholder Road/)).toBeTruthy());
  await fireEvent.press(call);
  expect(Linking.openURL).toHaveBeenCalledWith("tel:+919999900000");
  await fireEvent.press(screen.getByText("WhatsApp"));
  expect(Linking.openURL).toHaveBeenCalledWith("https://wa.me/919999900000");
  await fireEvent.press(screen.getByText("Map"));
  // demo profile has no map_url -> shopConfig default (http/https)
  expect((Linking.openURL as jest.Mock).mock.calls.at(-1)[0]).toMatch(/^https?:\/\//);
});

test("unsafe map url is replaced by the default", async () => {
  const client = new TestClient({
    "/api/shop-profile": () => ({ shop_name: "X", phone: "9999900000", map_url: "javascript:alert(1)" }),
  });
  await render(app(client));
  await waitFor(() => expect(screen.getAllByText("X").length).toBeGreaterThan(0));
  await fireEvent.press(screen.getByText("Map"));
  expect((Linking.openURL as jest.Mock).mock.calls.at(-1)[0]).toMatch(/^https:\/\//);
});

function Probe() {
  const { profile, loading } = useShopProfile();
  return <Text>{`${profile.name}|${loading ? "loading" : "ready"}`}</Text>;
}

test("profile failure falls back to shopConfig and retries on next mount", async () => {
  let calls = 0;
  const client = new TestClient({
    "/api/shop-profile": () => {
      calls++;
      return calls === 1 ? Promise.reject(new Error("down")) : { shop_name: "Real Shop" };
    },
  });
  const tree = (
    <ApiProvider client={client}>
      <ShopProfileProvider>
        <Probe />
      </ShopProfileProvider>
    </ApiProvider>
  );
  const first = await render(tree);
  await waitFor(() => expect(screen.getByText(`${SHOP_NAME}|ready`)).toBeTruthy());
  await first.unmount();
  await render(tree);
  await waitFor(() => expect(screen.getByText("Real Shop|ready")).toBeTruthy());
  expect(calls).toBe(2);
});

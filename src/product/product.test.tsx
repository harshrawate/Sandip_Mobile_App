import { act, fireEvent, render, screen } from "@testing-library/react-native";
import Product from "../../app/(public)/product/[slug]";
import { ApiProvider } from "../api/ApiProvider";
import type { ApiClient } from "../api/client";
import type { Product as P } from "../api/types";
import { ApiError } from "../lib/errors";
import { __resetShopProfileForTests, ShopProfileProvider } from "../shop/ShopProfileContext";

let mockSlug = "phone-x";
const mockBack = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, replace: jest.fn(), canGoBack: () => true, push: jest.fn() }),
  useLocalSearchParams: () => ({ slug: mockSlug }),
}));
jest.mock("expo-linking", () => ({ openURL: jest.fn(async () => undefined) }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 20, left: 0, right: 0 }),
  SafeAreaView: require("react-native").View,
}));

const prod = (over: Partial<P> = {}): P =>
  ({
    id: 7, category_id: 1, name: "Phone X", slug: "phone-x", brand: "Acme", price: "9000.00", mrp: "10000.00",
    description: "A fine phone.", specs: { RAM: "8 GB", Storage: 128 }, is_available: true, is_featured: false,
    is_hidden: false, created_at: "", images: [{ id: 1, url: "/uploads/a.jpg", sort_order: 0 }, { id: 2, url: "/uploads/b.jpg", sort_order: 1 }],
    ...over,
  }) as P;

const ui = (get: (p: string) => Promise<unknown>) => {
  __resetShopProfileForTests();
  const client = { get: (p: string) => get(p), post: jest.fn() } as unknown as ApiClient;
  return (
    <ApiProvider client={client}>
      <ShopProfileProvider>
        <Product />
      </ShopProfileProvider>
    </ApiProvider>
  );
};
const ok = (p: P) => async (path: string) => {
  if (path === "/api/shop-profile") return { phone: "9123456780" };
  return p;
};

beforeEach(() => {
  mockSlug = "phone-x";
});

test("renders details, price, discount, specs, gallery counter and action bar", async () => {
  await render(ui(ok(prod())));
  expect((await screen.findAllByText("Phone X")).length).toBeGreaterThan(0);
  expect(screen.getByText("Acme")).toBeTruthy();
  expect(screen.getByText("₹9,000")).toBeTruthy();
  expect(screen.getByText("₹10,000")).toBeTruthy();
  expect(screen.getByText("10% off")).toBeTruthy();
  expect(screen.getByText("RAM")).toBeTruthy();
  expect(screen.getByText("8 GB")).toBeTruthy();
  expect(screen.getByText("128")).toBeTruthy();
  expect(screen.getByText("A fine phone.")).toBeTruthy();
  expect(screen.getByText("1 / 2")).toBeTruthy();
  expect(screen.getByText("Book shop visit")).toBeTruthy();
  expect(await screen.findByText("Call")).toBeTruthy();
  expect(screen.getByText("WhatsApp")).toBeTruthy();
});

test("no images shows placeholder; out of stock shown", async () => {
  await render(ui(ok(prod({ images: [], is_available: false }))));
  expect(await screen.findByText("No photo")).toBeTruthy();
  expect(screen.getByText("Out of stock")).toBeTruthy();
});

test("hidden/unknown product shows 404 state", async () => {
  await render(
    ui(async (p) => {
      if (p === "/api/shop-profile") return {};
      throw new ApiError(404, "Product not found");
    }),
  );
  expect(await screen.findByText("This product was not found")).toBeTruthy();
  expect(screen.queryByText("Book shop visit")).toBeNull();
});

test("other errors show retry", async () => {
  let fail = true;
  await render(
    ui(async (p) => {
      if (p === "/api/shop-profile") return {};
      if (fail) throw new Error("net");
      return prod();
    }),
  );
  fail = false;
  await fireEvent.press(await screen.findByText("Try again"));
  expect((await screen.findAllByText("Phone X")).length).toBeGreaterThan(0);
});

test("Call/WhatsApp hidden with placeholder phone; Book opens the sheet", async () => {
  await render(ui(async (p) => (p === "/api/shop-profile" ? {} : prod())));
  await screen.findByText("Book shop visit");
  expect(screen.queryByText("Call")).toBeNull();
  expect(screen.queryByText("WhatsApp")).toBeNull();
  await fireEvent.press(screen.getByText("Book shop visit"));
  expect(await screen.findByLabelText("Your name")).toBeTruthy();
});

test("Book shop visit absent while loading and on error", async () => {
  let release!: (p: P) => void;
  const pending = new Promise<P>((r) => (release = r));
  await render(ui(async (p) => (p === "/api/shop-profile" ? {} : pending)));
  expect(screen.queryByText("Book shop visit")).toBeNull();
  await act(async () => release(prod()));
  expect(await screen.findByText("Book shop visit")).toBeTruthy();
});

test("Book shop visit absent on generic error", async () => {
  await render(
    ui(async (p) => {
      if (p === "/api/shop-profile") return {};
      throw new Error("net");
    }),
  );
  expect(await screen.findByText("Try again")).toBeTruthy();
  expect(screen.queryByText("Book shop visit")).toBeNull();
});

test("gallery index resets when the slug changes", async () => {
  const get = async (path: string) =>
    path === "/api/shop-profile" ? {} : path.endsWith("phone-y") ? prod({ id: 8, slug: "phone-y", name: "Phone Y" }) : prod();
  const view = await render(ui(get));
  await screen.findByText("1 / 2");
  await fireEvent.scroll(screen.getByTestId("gallery-list"), { nativeEvent: { contentOffset: { x: 520, y: 0 } } });
  expect(screen.getByText("2 / 2")).toBeTruthy();
  mockSlug = "phone-y";
  await view.rerender(ui(get));
  expect(await screen.findByText("1 / 2")).toBeTruthy();
});

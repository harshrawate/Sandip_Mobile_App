import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import Shop from "../../app/(public)/shop";
import { ApiProvider } from "../api/ApiProvider";
import type { ApiClient, QueryParams } from "../api/client";
import type { Paged, Product } from "../api/types";

const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock("expo-linking", () => ({ openURL: jest.fn(async () => undefined) }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: require("react-native").View,
}));

const product = (id: number): Product =>
  ({
    id,
    slug: `p-${id}`,
    name: `Phone ${id}`,
    brand: "Acme",
    price: "1000.00",
    mrp: null,
    images: [],
    is_available: true,
    is_featured: false,
  }) as unknown as Product;

const all = (n: number) => Array.from({ length: n }, (_, i) => product(i + 1));

type PageFn = (params: QueryParams) => Promise<Paged<Product>> | Paged<Product>;

function fake(page: PageFn, brands: string[] | ((p: QueryParams) => Promise<string[]> | string[]) = ["Acme", "Zed"]) {
  const pageCalls: QueryParams[] = [];
  const brandCalls: QueryParams[] = [];
  const client = {
    getPage: async (_p: string, params: QueryParams = {}) => {
      pageCalls.push(params);
      return page(params);
    },
    get: async (path: string, params: QueryParams = {}) => {
      if (path === "/api/products/brands") {
        brandCalls.push(params);
        return typeof brands === "function" ? brands(params) : brands;
      }
      if (path === "/api/offers") return [];
      throw new Error(path);
    },
  } as unknown as ApiClient;
  return { client, pageCalls, brandCalls };
}

const paged = (n: number): PageFn => (p) => {
  const off = Number(p.offset ?? 0);
  const lim = Number(p.limit ?? 20);
  return { items: all(n).slice(off, off + lim), total: n };
};

const ui = (c: ApiClient) => (
  <ApiProvider client={c}>
    <Shop />
  </ApiProvider>
);

beforeEach(() => {
  mockParams = {};
  mockPush.mockClear();
});

test("shows 'Showing 20 of 45' then Load more appends", async () => {
  const { client } = fake(paged(45));
  await render(ui(client));
  expect(await screen.findByText("Showing 20 of 45")).toBeTruthy();
  await fireEvent.press(screen.getByText("Load more"));
  expect(await screen.findByText("Showing 40 of 45")).toBeTruthy();
  expect(screen.getByLabelText(/^Phone 1,/)).toBeTruthy();
}, 15000);

test("skeletons while loading, empty state when no results", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const { client } = fake(async () => {
    await gate;
    return { items: [], total: 0 };
  });
  await render(ui(client));
  expect(screen.getAllByTestId("skeleton-card", { hidden: true }).length).toBeGreaterThan(0);
  release();
  expect(await screen.findByText("No products found")).toBeTruthy();
});

test("failed first load shows retry that reloads", async () => {
  let fail = true;
  const { client } = fake(() => {
    if (fail) throw new Error("boom");
    return { items: all(2), total: 2 };
  });
  await render(ui(client));
  fail = false;
  await fireEvent.press(await screen.findByText("Try again"));
  expect(await screen.findByText("Showing 2 of 2")).toBeTruthy();
});

test("failed load-more keeps items and shows Retry", async () => {
  let failMore = true;
  const { client } = fake((p) => {
    if (Number(p.offset) > 0 && failMore) throw new Error("x");
    return paged(45)(p) as Paged<Product>;
  });
  await render(ui(client));
  await screen.findByText("Showing 20 of 45");
  await fireEvent.press(screen.getByText("Load more"));
  expect(await screen.findByText("Retry")).toBeTruthy();
  expect(screen.getByText("Showing 20 of 45")).toBeTruthy();
  expect(screen.getByLabelText(/^Phone 20,/)).toBeTruthy();
  failMore = false;
  await fireEvent.press(screen.getByText("Retry"));
  expect(await screen.findByText("Showing 40 of 45")).toBeTruthy();
});

test("brand list comes from the brands endpoint (whole category), scoped by q", async () => {
  mockParams = { q: "pho" };
  const { client, brandCalls } = fake(paged(3), ["Acme", "Hidden Brand On Page 9"]);
  await render(ui(client));
  await screen.findByText("Showing 3 of 3");
  expect(brandCalls[0]).toMatchObject({ q: "pho" });
  await fireEvent.press(screen.getByLabelText("Filter and sort"));
  expect(await screen.findByLabelText("Hidden Brand On Page 9")).toBeTruthy();
});

test("changing a filter restarts at page 1, shows badge, and ignores a late stale response", async () => {
  let releaseOld!: () => void;
  const oldGate = new Promise<void>((r) => (releaseOld = r));
  const { client, pageCalls } = fake(async (p) => {
    if (p.brand === "Zed") return { items: [product(900)], total: 1 };
    if (Number(p.offset) > 0) {
      await oldGate; // slow load-more of the unfiltered list
      return { items: [product(777)], total: 45 };
    }
    return paged(45)(p) as Paged<Product>;
  });
  await render(ui(client));
  await screen.findByText("Showing 20 of 45");
  await fireEvent.press(screen.getByText("Load more")); // in flight
  await fireEvent.press(screen.getByLabelText("Filter and sort"));
  await fireEvent.press(await screen.findByLabelText("Zed"));
  await fireEvent.press(screen.getByText("Apply"));
  expect(await screen.findByText("Showing 1 of 1")).toBeTruthy();
  const last = pageCalls[pageCalls.length - 1];
  expect(last).toMatchObject({ brand: "Zed", offset: 0 });
  await act(async () => releaseOld());
  expect(screen.queryByLabelText(/^Phone 777,/)).toBeNull();
  expect(screen.getByText("Showing 1 of 1")).toBeTruthy();
  expect(within(screen.getByTestId("filter-badge")).getByText("1")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Clear filters"));
  await waitFor(() => expect(screen.getByText("Showing 20 of 45")).toBeTruthy());
  expect(screen.queryByTestId("filter-badge")).toBeNull();
});

test("sort and price range are sent as query params", async () => {
  const { client, pageCalls } = fake(paged(3));
  await render(ui(client));
  await screen.findByText("Showing 3 of 3");
  await fireEvent.press(screen.getByLabelText("Filter and sort"));
  await fireEvent.press(await screen.findByLabelText("Price: low to high"));
  await fireEvent.changeText(screen.getByLabelText("Min price"), "100");
  await fireEvent.changeText(screen.getByLabelText("Max price"), "5000");
  await fireEvent.press(screen.getByText("Apply"));
  await waitFor(() =>
    expect(pageCalls[pageCalls.length - 1]).toMatchObject({ sort: "price_asc", min_price: "100", max_price: "5000", offset: 0 }),
  );
  expect(within(screen.getByTestId("filter-badge")).getByText("3")).toBeTruthy();
});

test("search submit applies q; route q param and featured are honoured", async () => {
  mockParams = { q: "abc", featured: "true" };
  const { client, pageCalls } = fake(paged(3));
  await render(ui(client));
  await screen.findByText("Showing 3 of 3");
  expect(pageCalls[0]).toMatchObject({ q: "abc", featured: true });
  expect(screen.getByText('Results for "abc"')).toBeTruthy();
  const input = screen.getByLabelText("Search products");
  await fireEvent.changeText(input, " xyz ");
  await fireEvent(input, "submitEditing");
  await waitFor(() => expect(pageCalls[pageCalls.length - 1]).toMatchObject({ q: "xyz" }));
});

test("tapping a product opens its page", async () => {
  const { client } = fake(paged(2));
  await render(ui(client));
  await fireEvent.press(await screen.findByLabelText(/^Phone 1,/));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/product/[slug]", params: { slug: "p-1" } });
});

test("a late brands response for an old search is ignored", async () => {
  let releaseOld!: () => void;
  const gate = new Promise<void>((r) => (releaseOld = r));
  const { client } = fake(paged(3), async (p) => {
    if (!p.q) {
      await gate;
      return ["Stale Brand"];
    }
    return ["Fresh Brand"];
  });
  await render(ui(client));
  await screen.findByText("Showing 3 of 3");
  const input = screen.getByLabelText("Search products");
  await fireEvent.changeText(input, "pho");
  await fireEvent(input, "submitEditing");
  await screen.findByText('Results for "pho"');
  await act(async () => releaseOld());
  await fireEvent.press(screen.getByLabelText("Filter and sort"));
  expect(await screen.findByLabelText("Fresh Brand")).toBeTruthy();
  expect(screen.queryByLabelText("Stale Brand")).toBeNull();
});

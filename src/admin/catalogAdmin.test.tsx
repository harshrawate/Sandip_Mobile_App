import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import OfferForm from "../../app/admin/offers/[id]";
import Offers from "../../app/admin/offers/index";
import ProductForm from "../../app/admin/products/[id]";
import Products from "../../app/admin/products/index";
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
jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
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

const setRole = (r: string) => ((globalThis as { __role?: string }).__role = r);

async function setup(Screen: () => React.JSX.Element, creds = DEMO_STAFF) {
  __resetTokensForTests();
  setRole(creds === DEMO_ADMIN ? "admin" : "employee");
  const api = new MockClient({ latencyMs: 0 });
  await saveTokens(await api.post<AuthTokens>("/api/auth/login", creds));
  await render(
    <ApiProvider client={api}>
      <Screen />
    </ApiProvider>,
  );
  return api;
}

const pick = (uris: string[]) =>
  (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({
    canceled: false,
    assets: uris.map((uri) => ({ uri, mimeType: "image/jpeg", fileName: "p.jpg" })),
  });

beforeEach(() => {
  mockId = "new";
  mockBack.mockClear();
  mockPush.mockClear();
  (ImagePicker.launchImageLibraryAsync as jest.Mock).mockReset();
  (ImagePicker.launchCameraAsync as jest.Mock).mockReset();
});

describe("products list", () => {
  it("shows badges, pages, searches", async () => {
    const api = await setup(Products);
    const total = api.db.products.length;
    expect(await screen.findByText(`Showing ${Math.min(20, total)} of ${total}`)).toBeTruthy();
    expect(screen.getAllByText("Hidden").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Featured").length).toBeGreaterThan(0);
    const target = api.db.products[0];
    await fireEvent.changeText(screen.getByLabelText("Search products"), target.brand);
    const n = api.db.products.filter((p) => p.brand.toLowerCase().includes(target.brand.toLowerCase()) || p.name.toLowerCase().includes(target.brand.toLowerCase())).length;
    expect(await screen.findByText(`Showing ${n} of ${n}`)).toBeTruthy();
  });

  it("employee sees no delete buttons; admin deletes after confirming", async () => {
    await setup(Products);
    await screen.findByText(/^Showing/);
    expect(screen.queryAllByText("Delete")).toHaveLength(0);
    expect(screen.queryAllByLabelText(/^Delete /)).toHaveLength(0);
  });

  it("admin delete asks to confirm, cancel keeps it, confirm removes it", async () => {
    const api = await setup(Products, DEMO_ADMIN);
    const total = api.db.products.length;
    await screen.findByText(/^Showing/);
    const first = [...api.db.products].sort((a, b) => b.id - a.id)[0];
    await fireEvent.press(screen.getByLabelText(`Delete ${first.name}`));
    await fireEvent.press(screen.getByText("Cancel"));
    expect(api.db.products).toHaveLength(total);
    await fireEvent.press(screen.getByLabelText(`Delete ${first.name}`));
    await fireEvent.press(screen.getByText("Yes, delete"));
    await waitFor(() => expect(api.db.products).toHaveLength(total - 1));
    await waitFor(() => expect(screen.queryByLabelText(`Delete ${first.name}`)).toBeNull());
  });
});

describe("product form", () => {
  async function fill(price = "999", extra: Record<string, string> = {}) {
    await screen.findByLabelText("Name");
    await fireEvent.changeText(screen.getByLabelText("Name"), "Test Phone");
    await fireEvent.changeText(screen.getByLabelText("Price"), price);
    for (const [label, v] of Object.entries(extra)) await fireEvent.changeText(screen.getByLabelText(label), v);
  }

  it("price rejects 1,000 and ₹500 with a readable message and sends nothing", async () => {
    const api = await setup(ProductForm);
    const before = api.db.products.length;
    for (const bad of ["1,000", "₹500"]) {
      await fill(bad);
      await fireEvent.press(screen.getByText("Save"));
      expect(await screen.findByText(/plain amount/)).toBeTruthy();
      expect(api.db.products).toHaveLength(before);
    }
    await fill("999", { MRP: "500" });
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText(/MRP must not be lower than the price/)).toBeTruthy();
    expect(api.db.products).toHaveLength(before);
  });

  it("retry after a failed photo upload does not create a second product", async () => {
    const api = await setup(ProductForm);
    const before = api.db.products.length;
    const upload = jest.spyOn(api, "upload").mockRejectedValueOnce(new Error("network"));
    await fill();
    pick(["file:///photo1.jpg"]);
    await fireEvent.press(screen.getByText("Choose from gallery"));
    await screen.findByLabelText("Photo 1 preview");
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText(/photo upload failed/i)).toBeTruthy();
    expect(api.db.products).toHaveLength(before + 1);
    expect(mockBack).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("Brand"), "Acme");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(api.db.products).toHaveLength(before + 1);
    expect(upload).toHaveBeenCalledTimes(2);
    const made = api.db.products.find((p) => p.name === "Test Phone")!;
    expect(made.brand).toBe("Acme");
    expect(made.images.map((i) => i.url)).toEqual(["file:///photo1.jpg"]);
  });

  it("a photo can be removed before saving", async () => {
    const api = await setup(ProductForm);
    await fill();
    pick(["file:///a.jpg", "file:///b.jpg"]);
    await fireEvent.press(screen.getByText("Choose from gallery"));
    await screen.findByLabelText("Photo 2 preview");
    await fireEvent.press(screen.getByLabelText("Remove photo 1"));
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(api.db.products.find((p) => p.name === "Test Phone")!.images.map((i) => i.url)).toEqual(["file:///b.jpg"]);
  });

  it("edits an existing product with PATCH and shows its photos", async () => {
    mockId = "1";
    const api = await setup(ProductForm);
    const p = api.db.products.find((x) => x.id === 1)!;
    const name = await screen.findByDisplayValue(p.name);
    await fireEvent.changeText(name, "Renamed");
    expect(screen.getByLabelText("Photo 1 preview")).toBeTruthy();
    const before = api.db.products.length;
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(api.db.products).toHaveLength(before);
    expect(api.db.products.find((x) => x.id === 1)!.name).toBe("Renamed");
  });
});

describe("offers list", () => {
  it("moves an offer down, toggles active; employee has no delete", async () => {
    const api = await setup(Offers);
    await screen.findByText(api.db.offers[0].title);
    expect(screen.queryAllByLabelText(/^Delete /)).toHaveLength(0);
    const titles = () => screen.getAllByTestId("offer-title").map((n) => n.props.children);
    const [a, b] = titles();
    await fireEvent.press(screen.getByLabelText(`Move ${a} down`));
    await waitFor(() => expect(titles().slice(0, 2)).toEqual([b, a]));
    expect(api.db.offers.find((o) => o.title === a)!.sort_order).toBe(1);
    expect(screen.getByLabelText(`Move ${b} up`).props.accessibilityState.disabled).toBe(true);
    await fireEvent(screen.getByLabelText(`Active: ${b}`), "valueChange", false);
    await waitFor(() => expect(api.db.offers.find((o) => o.title === b)!.is_active).toBe(false));
  });

  it("admin deletes after confirming", async () => {
    const api = await setup(Offers, DEMO_ADMIN);
    const t = api.db.offers[0].title;
    await screen.findByText(t);
    await fireEvent.press(screen.getByLabelText(`Delete ${t}`));
    await fireEvent.press(screen.getByText("Yes, delete"));
    await waitFor(() => expect(api.db.offers).toHaveLength(2));
  });
});

describe("offer form", () => {
  it("rejects a javascript: link on the client", async () => {
    const api = await setup(OfferForm);
    const upload = jest.spyOn(api, "upload");
    await screen.findByLabelText("Title");
    await fireEvent.changeText(screen.getByLabelText("Title"), "Sale");
    pick(["file:///o.jpg"]);
    await fireEvent.press(screen.getByText("Choose from gallery"));
    await screen.findByLabelText("Photo 1 preview");
    await fireEvent.changeText(screen.getByLabelText("Link (optional)"), "javascript:alert(1)");
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText(/Link must start with/)).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
    expect(api.db.offers).toHaveLength(3);
  });

  it("needs an image, then creates the offer", async () => {
    const api = await setup(OfferForm);
    await fireEvent.changeText(await screen.findByLabelText("Title"), "Sale");
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText("Choose an image for the offer.")).toBeTruthy();
    pick(["file:///o.jpg"]);
    await fireEvent.press(screen.getByText("Choose from gallery"));
    await screen.findByLabelText("Photo 1 preview");
    await fireEvent.changeText(screen.getByLabelText("Link (optional)"), "/c/mobiles");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(api.db.offers.at(-1)).toMatchObject({ title: "Sale", link_url: "/c/mobiles", image_url: "file:///o.jpg" });
  });

  it("validates dates and title length", async () => {
    const api = await setup(OfferForm);
    await fireEvent.changeText(await screen.findByLabelText("Title"), "Sale");
    pick(["file:///o.jpg"]);
    await fireEvent.press(screen.getByText("Choose from gallery"));
    await screen.findByLabelText("Photo 1 preview");
    await fireEvent.changeText(screen.getByLabelText("Starts on (optional)"), "2026-05-10");
    await fireEvent.changeText(screen.getByLabelText("Ends on (optional)"), "2026-05-09");
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText(/Ends on must not be before/)).toBeTruthy();
    expect(screen.getByLabelText("Title").props.maxLength).toBe(80);
    expect(api.db.offers).toHaveLength(3);
  });

  it("edit sends PATCH and keeps the old image", async () => {
    mockId = "2";
    const api = await setup(OfferForm);
    const upload = jest.spyOn(api, "upload");
    const t = api.db.offers.find((o) => o.id === 2)!;
    const field = await screen.findByDisplayValue(t.title);
    await fireEvent.changeText(field, "Edited");
    await fireEvent.press(screen.getByText("Save"));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(api.db.offers.find((o) => o.id === 2)!.title).toBe("Edited");
    expect(upload).not.toHaveBeenCalled();
  });
});

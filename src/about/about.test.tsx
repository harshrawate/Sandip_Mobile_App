import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import About from "../../app/(public)/about";
import Contact from "../../app/(public)/contact";
import { ApiProvider } from "../api/ApiProvider";
import type { ApiClient } from "../api/client";
import { __resetShopProfileForTests, ShopProfileProvider } from "../shop/ShopProfileContext";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
}));
jest.mock("expo-linking", () => ({ openURL: jest.fn(async () => undefined) }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: require("react-native").View,
}));

const OWNER = { owner_name: "Sandip Patil", owner_role: "Founder", owner_message: "Welcome to my shop.", owner_photo_url: "/uploads/o.jpg" };

function ui(Screen: () => React.JSX.Element, profile: Record<string, unknown>) {
  __resetShopProfileForTests();
  const client = { get: async () => profile, post: jest.fn() } as unknown as ApiClient;
  return (
    <ApiProvider client={client}>
      <ShopProfileProvider>
        <Screen />
      </ShopProfileProvider>
    </ApiProvider>
  );
}

beforeEach(() => {
  mockPush.mockClear();
  (Linking.openURL as jest.Mock).mockClear();
});

test("about: owner card with photo, name, role, message, buttons", async () => {
  await render(ui(About, { phone: "9123456780", ...OWNER }));
  expect(await screen.findByText("Sandip Patil")).toBeTruthy();
  expect(screen.getByText("Meet the Owner")).toBeTruthy();
  expect(screen.getByText("Founder")).toBeTruthy();
  expect(screen.getByText("Welcome to my shop.")).toBeTruthy();
  expect(screen.getByLabelText("Photo of Sandip Patil")).toBeTruthy();
  expect(screen.queryByTestId("owner-initials")).toBeNull();
  expect(await screen.findByLabelText("Call Sandip Patil")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("WhatsApp Sandip Patil"));
  expect(Linking.openURL).toHaveBeenCalledWith("https://wa.me/919123456780");
});

test("about: initials fallback without photo", async () => {
  await render(ui(About, { ...OWNER, owner_photo_url: null }));
  expect(await screen.findByTestId("owner-initials", { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByText("SP", { includeHiddenElements: true })).toBeTruthy();
  expect(screen.queryByLabelText("Photo of Sandip Patil")).toBeNull();
});

test("about: owner card hidden when owner empty; default about text shown", async () => {
  await render(ui(About, { owner_name: "", owner_role: "", owner_message: "", owner_photo_url: null, about_text: "" }));
  expect(await screen.findByText(/neighbourhood shop/)).toBeTruthy();
  expect(screen.queryByText("Meet the Owner")).toBeNull();
  expect(screen.queryByTestId("owner-card")).toBeNull();
});

test("about: placeholder phone hides owner Call/WhatsApp", async () => {
  await render(ui(About, { phone: "9999999999", ...OWNER }));
  expect(await screen.findByText("Sandip Patil")).toBeTruthy();
  expect(screen.queryByLabelText("Call Sandip Patil")).toBeNull();
  expect(screen.queryByLabelText("WhatsApp Sandip Patil")).toBeNull();
});

test("about: staff login row navigates", async () => {
  await render(ui(About, {}));
  await fireEvent.press(screen.getByText("Staff login"));
  expect(mockPush).toHaveBeenCalledWith("/admin/login");
});

const CONTACT = { phone: "9123456780", whatsapp: "9123456781", address: "12 Main Rd", hours: "9-9", map_url: "https://maps.example.com/x" };

test("contact: links built from profile", async () => {
  await render(ui(Contact, CONTACT));
  expect(await screen.findByText("12 Main Rd")).toBeTruthy();
  expect(screen.getByText("9-9")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Call shop"));
  expect(Linking.openURL).toHaveBeenLastCalledWith("tel:+919123456780");
  await fireEvent.press(screen.getByLabelText("WhatsApp shop"));
  expect(Linking.openURL).toHaveBeenLastCalledWith("https://wa.me/919123456781");
  await fireEvent.press(screen.getByLabelText("Open map"));
  expect(Linking.openURL).toHaveBeenLastCalledWith("https://maps.example.com/x");
});

test("contact: non-http map url falls back to http(s) default", async () => {
  await render(ui(Contact, { ...CONTACT, map_url: "javascript:alert(1)" }));
  await screen.findByText("12 Main Rd");
  await fireEvent.press(screen.getByLabelText("Open map"));
  expect((Linking.openURL as jest.Mock).mock.calls[0][0]).toMatch(/^https?:\/\//);
});

test("contact: placeholder phone hides Call/WhatsApp", async () => {
  await render(ui(Contact, { ...CONTACT, phone: "9999999999", whatsapp: "" }));
  await screen.findByText("12 Main Rd");
  expect(screen.queryByLabelText("Call shop")).toBeNull();
  expect(screen.queryByLabelText("WhatsApp shop")).toBeNull();
});

test("contact: Book shop visit opens sheet; staff login navigates", async () => {
  await render(ui(Contact, CONTACT));
  await fireEvent.press(await screen.findByText("Book shop visit"));
  expect(await screen.findByText("Confirm visit")).toBeTruthy();
  await fireEvent.press(screen.getByText("Staff login"));
  expect(mockPush).toHaveBeenCalledWith("/admin/login");
});

test("contact: booking without a product posts only name and phone", async () => {
  const post = jest.fn(async () => ({ id: 1 }));
  __resetShopProfileForTests();
  const client = { get: async () => CONTACT, post } as unknown as ApiClient;
  await render(
    <ApiProvider client={client}>
      <ShopProfileProvider>
        <Contact />
      </ShopProfileProvider>
    </ApiProvider>,
  );
  await fireEvent.press(await screen.findByText("Book shop visit"));
  await fireEvent.changeText(screen.getByLabelText("Your name"), "Asha");
  await fireEvent.changeText(screen.getByLabelText("Mobile number"), "9876543210");
  await fireEvent.press(screen.getByText("Confirm visit"));
  await waitFor(() => expect(post).toHaveBeenCalledWith("/api/bookings", { name: "Asha", phone: "9876543210" }));
});

test("about: blank role renders no badge", async () => {
  await render(ui(About, { ...OWNER, owner_role: "" }));
  expect(await screen.findByText("Sandip Patil")).toBeTruthy();
  expect(screen.queryByText("Owner")).toBeNull();
  expect(screen.queryByText("Founder")).toBeNull();
});

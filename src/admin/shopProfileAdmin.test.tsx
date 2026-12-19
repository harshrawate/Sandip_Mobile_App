import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import { Text } from "react-native";
import ShopProfileAdmin from "../../app/admin/shop-profile";
import { ApiProvider } from "../api/ApiProvider";
import { __resetTokensForTests, saveTokens } from "../api/tokenStore";
import type { AuthTokens } from "../api/types";
import { MockClient } from "../mock/MockClient";
import { DEMO_ADMIN, DEMO_STAFF } from "../mock/seed";
import { __resetShopProfileForTests, ShopProfileProvider, useShopProfile } from "../shop/ShopProfileContext";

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
jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => require("react").createElement(require("react-native").Text, null, `redirect:${href}`),
  useFocusEffect: (cb: () => void) => require("react").useEffect(cb, []),
}));
jest.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user: (globalThis as { __user?: unknown }).__user }) }));

/** Stands in for the About/Contact screens: reads the public profile the way they do. */
function PublicView() {
  const { profile } = useShopProfile();
  return (
    <>
      <Text testID="pub-name">{profile.name}</Text>
      <Text testID="pub-phone">{profile.phoneDisplay}</Text>
      <Text testID="pub-photo">{profile.ownerPhotoUrl ?? "none"}</Text>
    </>
  );
}

async function setup(creds = DEMO_ADMIN) {
  __resetTokensForTests();
  __resetShopProfileForTests();
  const api = new MockClient({ latencyMs: 0 });
  const t = await api.post<AuthTokens>("/api/auth/login", creds);
  await saveTokens(t);
  (globalThis as { __user?: unknown }).__user = t.user;
  await render(
    <ApiProvider client={api}>
      <ShopProfileProvider>
        <PublicView />
        <ShopProfileAdmin />
      </ShopProfileProvider>
    </ApiProvider>,
  );
  return api;
}

beforeEach(() => (ImagePicker.launchImageLibraryAsync as jest.Mock).mockReset());

describe("shop profile admin", () => {
  it("an employee is redirected to the dashboard", async () => {
    await setup(DEMO_STAFF);
    expect(await screen.findByText("redirect:/admin")).toBeTruthy();
    expect(screen.queryByLabelText("Shop name")).toBeNull();
  });

  it("loads the current profile into the form", async () => {
    const api = await setup();
    expect((await screen.findByLabelText("Shop name")).props.value).toBe(api.db.profile.shop_name);
    expect(screen.getByLabelText("Owner name").props.value).toBe(api.db.profile.owner_name);
    expect(screen.getByLabelText("Map link").props.value).toBe(api.db.profile.map_url);
  });

  it("saves edits with a normalised phone and the public profile follows", async () => {
    const api = await setup();
    await fireEvent.changeText(await screen.findByLabelText("Shop name"), "  Fresh Name  ");
    await fireEvent.changeText(screen.getByLabelText("Phone"), "+91 98765-43210");
    await fireEvent.changeText(screen.getByLabelText("Owner role"), "");
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText("Shop profile saved.")).toBeTruthy();
    expect(api.db.profile).toMatchObject({ shop_name: "Fresh Name", phone: "9876543210", owner_role: "Owner" });
    expect(screen.getByLabelText("Phone").props.value).toBe("9876543210");
    expect(screen.getByLabelText("Owner role").props.value).toBe("Owner");
    await waitFor(() => expect(screen.getByTestId("pub-name").props.children).toBe("Fresh Name"));
    expect(screen.getByTestId("pub-phone").props.children).toBe("+91 98765 43210");
  });

  it("rejects an invalid phone and a javascript: map link without calling the server", async () => {
    const api = await setup();
    const before = JSON.stringify(api.db.profile);
    await fireEvent.changeText(await screen.findByLabelText("Phone"), "12345");
    await fireEvent.changeText(screen.getByLabelText("Map link"), "javascript:alert(1)");
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText("Map link must be an http(s) URL.")).toBeTruthy();
    expect(screen.getByText("Enter a valid 10-digit Indian mobile number.")).toBeTruthy();
    expect(JSON.stringify(api.db.profile)).toBe(before);
  });

  it("shows the server's message when it refuses a value", async () => {
    const api = await setup();
    await screen.findByLabelText("Shop name");
    jest.spyOn(api, "patch").mockRejectedValueOnce(Object.assign(new (require("../lib/errors").ApiError)(422, "Map link must be an http(s) URL")));
    await fireEvent.press(screen.getByText("Save"));
    expect(await screen.findByText("Map link must be an http(s) URL")).toBeTruthy();
  });

  it("replaces the owner photo (the public view updates) and removes it", async () => {
    const api = await setup();
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file:///new-owner.jpg", mimeType: "image/jpeg", fileName: "o.jpg" }] });
    await fireEvent.press(await screen.findByText("Choose from gallery"));
    expect(await screen.findByText("Owner photo updated.")).toBeTruthy();
    expect(api.db.profile.owner_photo_url).toBe("file:///new-owner.jpg");
    await waitFor(() => expect(screen.getByTestId("pub-photo").props.children).toBe("file:///new-owner.jpg"));
    await fireEvent.press(screen.getByLabelText("Remove photo 1"));
    expect(await screen.findByText("Owner photo removed.")).toBeTruthy();
    expect(api.db.profile.owner_photo_url).toBeNull();
    await waitFor(() => expect(screen.getByTestId("pub-photo").props.children).toBe("none"));
    expect(screen.getByText("No photo yet")).toBeTruthy();
  });
});

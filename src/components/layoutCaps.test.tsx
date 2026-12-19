import { render, screen } from "@testing-library/react-native";
import { StyleSheet, Text, useWindowDimensions } from "react-native";
import { BottomSheet } from "./BottomSheet";
import { ImageGallery } from "./ImageGallery";
import { StickyActionBar } from "./StickyActionBar";
import { ShopProfileProvider } from "../shop/ShopProfileContext";
import { ApiProvider } from "../api/ApiProvider";
import type { ApiClient } from "../api/client";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
jest.mock("react-native/Libraries/Utilities/useWindowDimensions");

const mockDims = (width: number, height: number) =>
  (useWindowDimensions as jest.Mock).mockReturnValue({ width, height, scale: 1, fontScale: 1 });

const images = [{ id: 1, url: "/uploads/a.jpg", sort_order: 0 }];

test("BottomSheet is capped at 560 and centered on a 1280 wide window", async () => {
  mockDims(1280, 800);
  await render(
    <BottomSheet visible onClose={jest.fn()}>
      <Text>content</Text>
    </BottomSheet>,
  );
  const sheet = screen.getByText("content");
  let found = false;
  let n: typeof sheet | null = sheet;
  while (n && !found) {
    const st = StyleSheet.flatten(n.props.style) as { maxWidth?: number; alignSelf?: string } | undefined;
    if (st?.maxWidth === 560) {
      expect(st.alignSelf).toBe("center");
      found = true;
    }
    n = n.parent;
  }
  expect(found).toBe(true);
});

test.each([
  [1280, 800, 360],
  [1280, 1000, 520],
])("gallery on %dx%d is capped at %d", async (w, h, cap) => {
  mockDims(w, h);
  await render(<ImageGallery images={images} name="P" />);
  let n = screen.getByTestId("gallery-list").parent;
  let max: number | undefined;
  while (n && !max) {
    max = (StyleSheet.flatten(n.props.style) as { maxWidth?: number } | undefined)?.maxWidth;
    n = n.parent;
  }
  expect(max).toBe(cap);
});

test.each([320, 360])("action bar wraps so labels fit at %ddp", async (w) => {
  mockDims(w, 640);
  const client = { get: async () => ({ phone: "9123456780" }) } as unknown as ApiClient;
  await render(
    <ApiProvider client={client}>
      <ShopProfileProvider>
        <StickyActionBar onBook={jest.fn()} />
      </ShopProfileProvider>
    </ApiProvider>,
  );
  expect(StyleSheet.flatten(screen.getByTestId("action-bar").props.style).flexWrap).toBe("wrap");
  expect((await screen.findByText("WhatsApp")).props.numberOfLines).toBe(1);
  expect(screen.getByText("Book shop visit").props.numberOfLines).toBe(1);
});

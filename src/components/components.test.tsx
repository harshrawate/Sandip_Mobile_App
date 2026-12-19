import { AccessibilityInfo, Animated, BackHandler, Text, StyleSheet } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Button } from "./Button";
import { BottomSheet } from "./BottomSheet";
import { LoadMore } from "./LoadMore";
import { ErrorRetry } from "./ErrorRetry";
import { ProductCard } from "./ProductCard";
import { DemoChip } from "./DemoChip";
import { TextField } from "./TextField";
import { SkeletonCard } from "./Loader";
import { __resetApiForTests } from "../api/client";
import type { Product } from "../api/types";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 10, left: 0, right: 0 }),
  SafeAreaView: require("react-native").View,
}));

test("Button ignores press while busy", async () => {
  const onPress = jest.fn();
  await render(<Button title="Save" onPress={onPress} busy />);
  await fireEvent.press(screen.getByText("Save"));
  await fireEvent.press(screen.getByText("Save"));
  expect(onPress).not.toHaveBeenCalled();
});

test("Button presses when idle", async () => {
  const onPress = jest.fn();
  await render(<Button title="Save" onPress={onPress} />);
  await fireEvent.press(screen.getByText("Save"));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test("BottomSheet closes on hardware back and registers only while visible", async () => {
  const handlers: Array<() => boolean> = [];
  const remove = jest.fn();
  const spy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_e, h) => {
    handlers.push(h as () => boolean);
    return { remove };
  });
  const onClose = jest.fn();
  const ui = (visible: boolean) => (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text>hi</Text>
    </BottomSheet>
  );
  const { rerender } = await render(ui(false));
  expect(handlers).toHaveLength(0);
  await rerender(ui(true));
  expect(handlers).toHaveLength(1);
  expect(handlers[0]()).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
  await rerender(ui(false));
  expect(remove).toHaveBeenCalledTimes(1);
  spy.mockRestore();
});

test("BottomSheet backdrop tap closes", async () => {
  const onClose = jest.fn();
  await render(
    <BottomSheet visible onClose={onClose}>
      <Text>hi</Text>
    </BottomSheet>,
  );
  await fireEvent.press(screen.getByTestId("sheet-backdrop"));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("LoadMore shows count and handles retry", async () => {
  const onMore = jest.fn();
  const onRetry = jest.fn();
  await render(<LoadMore shown={20} total={45} loading={false} error onMore={onMore} onRetry={onRetry} />);
  expect(screen.getByText("Showing 20 of 45")).toBeTruthy();
  await fireEvent.press(screen.getByText("Retry"));
  expect(onRetry).toHaveBeenCalled();
});

test("ErrorRetry calls onRetry", async () => {
  const onRetry = jest.fn();
  await render(<ErrorRetry message="Oops" onRetry={onRetry} />);
  expect(screen.getByText("Oops")).toBeTruthy();
  await fireEvent.press(screen.getByText("Try again"));
  expect(onRetry).toHaveBeenCalled();
});

test("LoadMore: load more press, loading state, error shows Retry even when complete", async () => {
  const onMore = jest.fn();
  const onRetry = jest.fn();
  const { rerender } = await render(<LoadMore shown={20} total={45} loading={false} error={false} onMore={onMore} onRetry={onRetry} />);
  await fireEvent.press(screen.getByText("Load more"));
  expect(onMore).toHaveBeenCalledTimes(1);
  await rerender(<LoadMore shown={20} total={45} loading error={false} onMore={onMore} onRetry={onRetry} />);
  await fireEvent.press(screen.getByText("Loading..."));
  expect(onMore).toHaveBeenCalledTimes(1);
  await rerender(<LoadMore shown={45} total={45} loading={false} error onMore={onMore} onRetry={onRetry} />);
  expect(screen.getByText("Retry")).toBeTruthy();
  expect(screen.getByRole("alert")).toBeTruthy();
});

const product = (over: Partial<Product> = {}): Product => ({
  id: 1, category_id: 1, name: "Phone X", slug: "phone-x", brand: "Acme", price: "9000", mrp: "10000",
  description: "", specs: {}, is_available: true, is_featured: false, is_hidden: false, created_at: "", images: [], ...over,
});

test("ProductCard shows price, MRP, % off, label and presses", async () => {
  const onPress = jest.fn();
  await render(<ProductCard product={product()} onPress={onPress} />);
  expect(screen.getByText("10% off")).toBeTruthy();
  expect(screen.getByText(/10,000/)).toBeTruthy();
  const card = screen.getByRole("button", { name: /Phone X, .*9,000, 10% off$/ });
  await fireEvent.press(card);
  expect(onPress).toHaveBeenCalledTimes(1);
});

test("ProductCard out of stock label", async () => {
  await render(<ProductCard product={product({ is_available: false, mrp: null })} onPress={() => undefined} />);
  expect(screen.getByRole("button", { name: /out of stock$/ })).toBeTruthy();
  expect(screen.queryByText(/% off/)).toBeNull();
});

describe("DemoChip", () => {
  const old = process.env.EXPO_PUBLIC_API_URL;
  afterEach(() => {
    if (old === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = old;
    __resetApiForTests();
  });
  test("renders in mock mode", async () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    __resetApiForTests();
    await render(<DemoChip />);
    expect(screen.getByText("Demo data")).toBeTruthy();
  });
  test("hidden with real backend", async () => {
    process.env.EXPO_PUBLIC_API_URL = "http://example.test";
    __resetApiForTests();
    await render(<DemoChip />);
    expect(screen.queryByText("Demo data")).toBeNull();
  });
});

test("TextField error is an alert, hint set, font >= 16", async () => {
  await render(<TextField label="Phone" error="Bad number" />);
  expect(screen.getByRole("alert")).toBeTruthy();
  const input = screen.getByLabelText("Phone");
  expect(input.props.accessibilityHint).toBe("Bad number");
  expect(StyleSheet.flatten(input.props.style).fontSize).toBeGreaterThanOrEqual(16);
});

test("Loader pulses by default and stops animating under reduce motion", async () => {
  const stop = jest.fn();
  const loop = jest.spyOn(Animated, "loop").mockReturnValue({ start: jest.fn(), stop, reset: jest.fn() } as never);
  await render(<SkeletonCard />);
  expect(loop).toHaveBeenCalledTimes(4);
  expect(stop).not.toHaveBeenCalled();
  loop.mockClear();
  const reduce = jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  await render(<SkeletonCard />);
  await waitFor(() => expect(stop).toHaveBeenCalledTimes(4));
  expect(loop).toHaveBeenCalledTimes(4);
  reduce.mockRestore();
  loop.mockRestore();
});

import { BackHandler, Text } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Button } from "./Button";
import { BottomSheet } from "./BottomSheet";
import { LoadMore } from "./LoadMore";
import { ErrorRetry } from "./ErrorRetry";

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

test("BottomSheet closes on hardware back", async () => {
  const handlers: Array<() => boolean> = [];
  const spy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_e, h) => {
    handlers.push(h as () => boolean);
    return { remove: () => undefined };
  });
  const onClose = jest.fn();
  await render(<BottomSheet visible onClose={onClose}><Text>hi</Text></BottomSheet>);
  expect(handlers.length).toBeGreaterThan(0);
  expect(handlers[handlers.length - 1]()).toBe(true);
  expect(onClose).toHaveBeenCalled();
  spy.mockRestore();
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

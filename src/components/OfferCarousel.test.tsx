import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AppState } from "react-native";
import * as Linking from "expo-linking";
import type { OfferPublic } from "../api/types";
import { OfferCarousel } from "./OfferCarousel";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("expo-linking", () => ({ openURL: jest.fn(async () => undefined) }));

const offer = (id: number, link: string | null = null): OfferPublic => ({
  id,
  title: `Offer ${id}`,
  image_url: `https://img.test/${id}.jpg`,
  link_url: link,
});
const three = [offer(1), offer(2), offer(3)];
const selected = (n: number) => screen.getByLabelText(`Go to offer ${n}`).props.accessibilityState.selected;

beforeEach(() => {
  jest.useFakeTimers();
  mockPush.mockClear();
  (Linking.openURL as jest.Mock).mockClear();
});
afterEach(() => jest.useRealTimers());

test("advances every 4 seconds and wraps", async () => {
  await render(<OfferCarousel offers={three} />);
  expect(selected(1)).toBe(true);
  await act(async () => void jest.advanceTimersByTime(4000));
  expect(selected(2)).toBe(true);
  await act(async () => void jest.advanceTimersByTime(4000));
  expect(selected(3)).toBe(true);
  await act(async () => void jest.advanceTimersByTime(4000));
  expect(selected(1)).toBe(true);
});

test("pauses while the user touches, resumes after", async () => {
  await render(<OfferCarousel offers={three} />);
  const box = screen.getByTestId("offer-box");
  await fireEvent(box, "touchStart");
  await act(async () => void jest.advanceTimersByTime(12000));
  expect(selected(1)).toBe(true);
  await fireEvent(box, "touchEnd");
  await act(async () => void jest.advanceTimersByTime(4000));
  expect(selected(2)).toBe(true);
});

test("pauses when the app is not active", async () => {
  let cb!: (s: string) => void;
  const spy = jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: (s: string) => void) => {
    cb = fn;
    return { remove: jest.fn() };
  }) as never);
  await render(<OfferCarousel offers={three} />);
  await act(async () => cb("background"));
  await act(async () => void jest.advanceTimersByTime(12000));
  expect(selected(1)).toBe(true);
  await act(async () => cb("active"));
  await act(async () => void jest.advanceTimersByTime(4000));
  expect(selected(2)).toBe(true);
  spy.mockRestore();
});

test("renders nothing when empty; skeleton while loading", async () => {
  const r = await render(<OfferCarousel offers={[]} />);
  expect(screen.toJSON()).toBeNull();
  await r.rerender(<OfferCarousel offers={null} />);
  expect(screen.getByTestId("offer-skeleton", { hidden: true })).toBeTruthy();
});

test("internal link uses the router, http(s) uses Linking", async () => {
  await render(<OfferCarousel offers={[offer(1, "/category/phones"), offer(2, "https://example.com/x")]} />);
  await fireEvent.press(screen.getByLabelText("Offer 1"));
  expect(mockPush).toHaveBeenCalledWith("/category/phones");
  await fireEvent.press(screen.getByLabelText("Offer 2"));
  expect(Linking.openURL).toHaveBeenCalledWith("https://example.com/x");
});

test("website offer links are mapped to app routes", async () => {
  await render(<OfferCarousel offers={[offer(1, "/c/mobiles"), offer(2)]} />);
  await fireEvent.press(screen.getByLabelText("Offer 1"));
  expect(mockPush).toHaveBeenCalledWith("/category/mobiles");
});

test.each(["javascript:alert(1)", "data:text/html,x", "//evil.com", "ftp://x.com", "/a\\b", "intent://x"])(
  "ignores unsafe link %s",
  async (link) => {
    await render(<OfferCarousel offers={[offer(1, link), offer(2)]} />);
    await fireEvent.press(screen.getByLabelText("Offer 1"));
    expect(mockPush).not.toHaveBeenCalled();
    expect(Linking.openURL).not.toHaveBeenCalled();
  },
);

test("a drag does not trigger the link; the next tap does", async () => {
  await render(<OfferCarousel offers={[offer(1, "/shop"), offer(2)]} />);
  const list = screen.getByTestId("offer-list");
  await fireEvent(list, "scrollBeginDrag");
  await fireEvent.press(screen.getByLabelText("Offer 1"));
  expect(mockPush).not.toHaveBeenCalled();
  await fireEvent(list, "scrollEndDrag", { nativeEvent: { contentOffset: { x: 0 } } });
  await fireEvent(screen.getByTestId("offer-box"), "touchStart");
  await fireEvent.press(screen.getByLabelText("Offer 1"));
  expect(mockPush).toHaveBeenCalledWith("/shop");
});

test("no autoplay with reduce motion", async () => {
  const { AccessibilityInfo } = require("react-native");
  const spy = jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  await render(<OfferCarousel offers={three} />);
  await act(async () => void jest.advanceTimersByTime(20000));
  expect(selected(1)).toBe(true);
  spy.mockResolvedValue(false);
});

const scrollEvt = (x: number) => ({
  nativeEvent: {
    contentOffset: { x, y: 0 },
    contentSize: { width: 2000, height: 100 },
    layoutMeasurement: { width: 300, height: 100 },
    velocity: { x: 0, y: 0 },
  },
});

test("web scroll (onScroll only) syncs the dot, pauses autoplay, suppresses the tap", async () => {
  await render(<OfferCarousel offers={[offer(1, "/shop"), offer(2), offer(3)]} />);
  const list = screen.getByTestId("offer-list");
  const width = require("react-native").Dimensions.get("window").width - 32;
  await fireEvent(list, "scroll", scrollEvt(width * 2));
  expect(selected(3)).toBe(true);
  await act(async () => void jest.advanceTimersByTime(100)); // still scrolling: autoplay paused
  await fireEvent.press(screen.getByLabelText("Offer 1"));
  expect(mockPush).not.toHaveBeenCalled();
  await act(async () => void jest.advanceTimersByTime(4000));
  expect(selected(3)).toBe(true); // stayed (idle ended, timer started)
  await act(async () => void jest.advanceTimersByTime(4000));
  expect(selected(1)).toBe(true);
});

test("programmatic advance is not treated as a drag", async () => {
  await render(<OfferCarousel offers={[offer(1, "/shop"), offer(2)]} />);
  await act(async () => void jest.advanceTimersByTime(4000));
  expect(selected(2)).toBe(true);
  // the animated scroll echoes back an intermediate offset: ignored
  await fireEvent(screen.getByTestId("offer-list"), "scroll", scrollEvt(0));
  expect(selected(2)).toBe(true);
  await fireEvent.press(screen.getByLabelText("Offer 1"));
  expect(mockPush).toHaveBeenCalledWith("/shop");
});

test("unmount clears the idle timer started by a scroll", async () => {
  const r = await render(<OfferCarousel offers={three} />);
  const ids: unknown[] = [];
  const realSet = global.setTimeout;
  const setSpy = jest.spyOn(global, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => {
    const id = realSet(fn, ms);
    if (ms === 150) ids.push(id);
    return id;
  }) as never);
  await fireEvent(screen.getByTestId("offer-list"), "scroll", scrollEvt(1));
  setSpy.mockRestore();
  expect(ids).toHaveLength(1);
  const clearSpy = jest.spyOn(global, "clearTimeout");
  await r.unmount();
  expect(clearSpy).toHaveBeenCalledWith(ids[0]);
  clearSpy.mockRestore();
});

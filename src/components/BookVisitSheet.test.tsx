import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { BackHandler } from "react-native";
import { ApiProvider } from "../api/ApiProvider";
import type { ApiClient } from "../api/client";
import type { Product } from "../api/types";
import { ApiError } from "../lib/errors";
import { __resetShopProfileForTests, ShopProfileProvider } from "../shop/ShopProfileContext";
import { BookVisitSheet } from "./BookVisitSheet";

jest.mock("expo-linking", () => ({ openURL: jest.fn(async () => undefined) }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: require("react-native").View,
}));

const product = { id: 7, name: "Phone X", slug: "phone-x" } as unknown as Product;

function setup(post: jest.Mock, profile: Record<string, unknown> | null = null, onClose = jest.fn()) {
  __resetShopProfileForTests();
  const client = {
    post,
    get: async () => {
      if (profile) return profile;
      throw new Error("no profile");
    },
  } as unknown as ApiClient;
  const ui = (visible: boolean) => (
    <ApiProvider client={client}>
      <ShopProfileProvider>
        <BookVisitSheet product={product} visible={visible} onClose={onClose} />
      </ShopProfileProvider>
    </ApiProvider>
  );
  return { ui, onClose };
}

async function fill(name: string, phone: string) {
  await fireEvent.changeText(screen.getByLabelText("Your name"), name);
  await fireEvent.changeText(screen.getByLabelText("Mobile number"), phone);
}
const submit = () => fireEvent.press(screen.getByText("Confirm visit"));

test.each(["+91 98765 43210", "098765 43210", "9876543210"])("phone %p submits 9876543210", async (input) => {
  const post = jest.fn(async () => ({ id: 1 }));
  const { ui } = setup(post);
  await render(ui(true));
  await fill("  Asha  ", input);
  await submit();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  expect(post).toHaveBeenCalledWith("/api/bookings", { name: "Asha", phone: "9876543210", product_id: 7 });
});

test.each(["12345", "5876543210", "٩٨٧٦٥٤٣٢١٠"])("invalid phone %p shows message, no API call", async (input) => {
  const post = jest.fn();
  const { ui } = setup(post);
  await render(ui(true));
  await fill("Asha", input);
  await submit();
  expect(await screen.findByText("Enter a valid 10-digit mobile number")).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
});

test("name required and limited to 80", async () => {
  const post = jest.fn(async () => ({ id: 1 }));
  const { ui } = setup(post);
  await render(ui(true));
  await fill("   ", "9876543210");
  await submit();
  expect(await screen.findByText("Enter your name")).toBeTruthy();
  expect(screen.getByLabelText("Your name").props.maxLength).toBe(80);
  expect(post).not.toHaveBeenCalled();
});

test("double tap submits once", async () => {
  let release!: () => void;
  const post = jest.fn(() => new Promise((r) => (release = () => r({ id: 1 }))));
  const { ui } = setup(post);
  await render(ui(true));
  await fill("Asha", "9876543210");
  const btn = screen.getByText("Confirm visit");
  await fireEvent.press(btn);
  await fireEvent.press(btn);
  expect(post).toHaveBeenCalledTimes(1);
  await act(async () => release());
  expect(await screen.findByText("Thanks, we will see you at the shop")).toBeTruthy();
});

test("server 422 text is shown", async () => {
  const post = jest.fn(async () => {
    throw new ApiError(422, "phone: Invalid phone number");
  });
  const { ui } = setup(post);
  await render(ui(true));
  await fill("Asha", "9876543210");
  await submit();
  expect(await screen.findByText("phone: Invalid phone number")).toBeTruthy();
  // can retry after an error
  await submit();
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
});

test("success view offers Call/WhatsApp only with a real shop phone", async () => {
  const post = jest.fn(async () => ({ id: 1 }));
  const a = setup(post, { phone: "9123456780", whatsapp: "9123456780" });
  const r = await render(a.ui(true));
  await waitFor(() => {});
  await fill("Asha", "9876543210");
  await submit();
  expect(await screen.findByText("Thanks, we will see you at the shop")).toBeTruthy();
  expect(await screen.findByText("Call")).toBeTruthy();
  expect(screen.getByText("WhatsApp")).toBeTruthy();
  await r.unmount();

  const b = setup(post, null);
  await render(b.ui(true));
  await fill("Asha", "9876543210");
  await submit();
  expect(await screen.findByText("Thanks, we will see you at the shop")).toBeTruthy();
  expect(screen.queryByText("Call")).toBeNull();
  expect(screen.queryByText("WhatsApp")).toBeNull();
  expect(screen.getByText("Close")).toBeTruthy();
});

test("form resets when reopened", async () => {
  const post = jest.fn(async () => ({ id: 1 }));
  const { ui } = setup(post);
  const r = await render(ui(true));
  await fill("Asha", "9876543210");
  await submit();
  await screen.findByText("Thanks, we will see you at the shop");
  await r.rerender(ui(false));
  await r.rerender(ui(true));
  expect(screen.getByLabelText("Your name").props.value).toBe("");
  expect(screen.queryByText("Thanks, we will see you at the shop")).toBeNull();
});

test("hardware back closes the sheet", async () => {
  let handler: (() => boolean) | undefined;
  const spy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_e, h) => {
    handler = h as () => boolean;
    return { remove: jest.fn() };
  });
  const { ui, onClose } = setup(jest.fn());
  await render(ui(true));
  expect(handler?.()).toBe(true);
  expect(onClose).toHaveBeenCalled();
  spy.mockRestore();
});

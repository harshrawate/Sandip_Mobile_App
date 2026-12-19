import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ApiProvider } from "../api/ApiProvider";
import type { ApiClient } from "../api/client";
import { ProductPicker } from "./ProductPicker";

type Hit = { id: number; name: string; price: string };
const hit = (id: number, name: string): Hit => ({ id, name, price: "1.00" });
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

async function setup(get: jest.Mock, onPick = jest.fn()) {
  await render(
    <ApiProvider client={{ get } as unknown as ApiClient}>
      <ProductPicker label="Linked product" onPick={onPick} />
    </ApiProvider>,
  );
  return onPick;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("ProductPicker", () => {
  it("waits 250ms after the last keystroke, searches once, and picks a hit", async () => {
    const get = jest.fn(async () => [hit(7, "Mi Charger")]);
    const onPick = await setup(get);
    const box = screen.getByLabelText("Linked product");
    await fireEvent.changeText(box, "m");
    await fireEvent.changeText(box, "mi");
    await act(async () => void jest.advanceTimersByTime(249));
    expect(get).not.toHaveBeenCalled();
    await act(async () => void jest.advanceTimersByTime(1));
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("/api/admin/products", { q: "mi", limit: 10 });
    await fireEvent.press(await screen.findByText("Mi Charger"));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 7, name: "Mi Charger" }));
    expect(screen.queryByText("Mi Charger")).toBeNull(); // cleared after a pick
  });

  it("ignores a stale response that arrives after a newer search", async () => {
    const slow = deferred<Hit[]>();
    const get = jest.fn((_p: string, params: { q: string }) => (params.q === "ab" ? slow.promise : Promise.resolve([hit(2, "Fresh Result")])));
    await setup(get);
    const box = screen.getByLabelText("Linked product");
    await fireEvent.changeText(box, "ab");
    await act(async () => void jest.advanceTimersByTime(250));
    await fireEvent.changeText(box, "abc");
    await act(async () => void jest.advanceTimersByTime(250));
    expect(await screen.findByText("Fresh Result")).toBeTruthy();
    await act(async () => slow.resolve([hit(1, "Stale Result")]));
    expect(screen.queryByText("Stale Result")).toBeNull();
    expect(screen.getByText("Fresh Result")).toBeTruthy();
  });

  it("shows no-match and failure states", async () => {
    const get = jest.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("x"));
    await setup(get);
    const box = screen.getByLabelText("Linked product");
    await fireEvent.changeText(box, "zz");
    await act(async () => void jest.advanceTimersByTime(250));
    expect(await screen.findByText("No products found.")).toBeTruthy();
    await fireEvent.changeText(box, "yy");
    await act(async () => void jest.advanceTimersByTime(250));
    expect(await screen.findByText("Could not search products.")).toBeTruthy();
  });
});

import { act, renderHook, waitFor } from "@testing-library/react-native";
import { usePagedList } from "./usePagedList";
import type { Paged } from "../api/types";

type Row = { id: number };
const rows = (a: number, b: number): Row[] => Array.from({ length: b - a + 1 }, (_, i) => ({ id: a + i }));
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test("appends next page without overlap", async () => {
  const fetchPage = jest.fn(async (offset: number): Promise<Paged<Row>> =>
    offset === 0 ? { items: rows(1, 3), total: 5 } : { items: rows(3, 5), total: 5 });
  const { result } = await renderHook(() => usePagedList<Row>(fetchPage, []));
  await waitFor(() => expect(result.current.items?.length).toBe(3));
  await act(async () => result.current.loadMore());
  await waitFor(() => expect(result.current.items?.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]));
  expect(result.current.total).toBe(5);
});

test("resets to page 1 on dep change and ignores late old response", async () => {
  const old = deferred<Paged<Row>>();
  let q = "a";
  const fn = (offset: number): Promise<Paged<Row>> =>
    q === "a" ? old.promise : Promise.resolve({ items: rows(10, 11), total: 2 });
  const { result, rerender } = await renderHook(() => usePagedList<Row>(fn, [q]));
  q = "b";
  await rerender({});
  await waitFor(() => expect(result.current.items?.map((r) => r.id)).toEqual([10, 11]));
  await act(async () => old.resolve({ items: rows(1, 2), total: 2 }));
  expect(result.current.items?.map((r) => r.id)).toEqual([10, 11]);
});

test("failed load-more keeps items, sets moreError, retry works", async () => {
  let fail = true;
  const fetchPage = async (offset: number): Promise<Paged<Row>> => {
    if (offset === 0) return { items: rows(1, 2), total: 4 };
    if (fail) throw new Error("x");
    return { items: rows(3, 4), total: 4 };
  };
  const { result } = await renderHook(() => usePagedList<Row>(fetchPage, []));
  await waitFor(() => expect(result.current.items?.length).toBe(2));
  await act(async () => result.current.loadMore());
  await waitFor(() => expect(result.current.moreError).toBe(true));
  expect(result.current.items?.length).toBe(2);
  fail = false;
  await act(async () => result.current.loadMore());
  await waitFor(() => expect(result.current.items?.length).toBe(4));
  expect(result.current.moreError).toBe(false);
});

test("update edits items and total", async () => {
  const fetchPage = async (): Promise<Paged<Row>> => ({ items: rows(1, 2), total: 2 });
  const { result } = await renderHook(() => usePagedList<Row>(fetchPage, []));
  await waitFor(() => expect(result.current.items?.length).toBe(2));
  await act(async () => result.current.update((c) => c.filter((r) => r.id !== 1), -1));
  expect(result.current.items).toEqual([{ id: 2 }]);
  expect(result.current.total).toBe(1);
});

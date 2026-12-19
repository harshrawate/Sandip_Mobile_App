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

test("second loadMore while busy does not double-fetch; stops at total", async () => {
  const d = deferred<Paged<Row>>();
  const fetchPage = jest.fn((offset: number): Promise<Paged<Row>> =>
    offset === 0 ? Promise.resolve({ items: rows(1, 2), total: 4 }) : d.promise);
  const { result } = await renderHook(() => usePagedList<Row>(fetchPage, []));
  await waitFor(() => expect(result.current.items?.length).toBe(2));
  await act(async () => { result.current.loadMore(); result.current.loadMore(); });
  expect(fetchPage).toHaveBeenCalledTimes(2);
  await act(async () => d.resolve({ items: rows(3, 4), total: 4 }));
  await waitFor(() => expect(result.current.items?.length).toBe(4));
  await act(async () => result.current.loadMore());
  expect(fetchPage).toHaveBeenCalledTimes(2);
});

test("loadMore ignored while initial load in flight", async () => {
  const d = deferred<Paged<Row>>();
  const fetchPage = jest.fn(() => d.promise);
  const { result } = await renderHook(() => usePagedList<Row>(fetchPage, []));
  await act(async () => result.current.loadMore());
  expect(fetchPage).toHaveBeenCalledTimes(1);
});

test("unmount then resolve is safe", async () => {
  const d = deferred<Paged<Row>>();
  const { unmount } = await renderHook(() => usePagedList<Row>(() => d.promise, []));
  await unmount();
  await act(async () => d.resolve({ items: rows(1, 1), total: 1 }));
});

test("reload refetches page 1", async () => {
  const fetchPage = jest.fn(async (): Promise<Paged<Row>> => ({ items: rows(1, 2), total: 2 }));
  const { result } = await renderHook(() => usePagedList<Row>(fetchPage, []));
  await waitFor(() => expect(result.current.items?.length).toBe(2));
  await act(async () => result.current.reload());
  await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(result.current.items?.length).toBe(2));
});

test("refresh refetches every loaded row in place, without going back to page 1", async () => {
  let data = rows(1, 25);
  const fetchPage = jest.fn(async (offset: number, limit: number): Promise<Paged<Row>> => ({ items: data.slice(offset, offset + limit), total: data.length }));
  const { result } = await renderHook(() => usePagedList<Row>(fetchPage, []));
  await waitFor(() => expect(result.current.items?.length).toBe(20));
  await act(async () => result.current.loadMore());
  await waitFor(() => expect(result.current.items?.length).toBe(25));
  data = data.map((r) => (r.id === 22 ? { id: 99 } : r));
  await act(async () => result.current.refresh());
  await waitFor(() => expect(result.current.items?.map((r) => r.id)).toContain(99));
  expect(result.current.items).toHaveLength(25);
  expect(result.current.total).toBe(25);
});

import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useFetch } from "./useFetch";

test("late response from old deps is ignored; reload refetches", async () => {
  let resolveOld!: (v: string) => void;
  let dep = "a";
  let calls = 0;
  const fn = () => {
    calls++;
    return dep === "a" ? new Promise<string>((r) => { resolveOld = r; }) : Promise.resolve("new");
  };
  const { result, rerender } = await renderHook(() => useFetch(fn, [dep]));
  dep = "b";
  await rerender({});
  await waitFor(() => expect(result.current.data).toBe("new"));
  await act(async () => resolveOld("old"));
  expect(result.current.data).toBe("new");
  const before = calls;
  await act(async () => result.current.reload());
  expect(calls).toBe(before + 1);
});

test("exposes error", async () => {
  const { result } = await renderHook(() => useFetch(() => Promise.reject(new Error("boom")), []));
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.loading).toBe(false);
});

test("data cleared on dep change, kept on reload", async () => {
  let dep = "a";
  const fn = () => (dep === "a" ? Promise.resolve("A") : new Promise<string>(() => undefined));
  const { result, rerender } = await renderHook(() => useFetch(fn, [dep]));
  await waitFor(() => expect(result.current.data).toBe("A"));
  await act(async () => result.current.reload());
  expect(result.current.data).toBe("A");
  dep = "b";
  await rerender({});
  expect(result.current.data).toBeNull();
});

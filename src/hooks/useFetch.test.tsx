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

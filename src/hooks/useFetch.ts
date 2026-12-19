import { useCallback, useEffect, useRef, useState, type DependencyList } from "react";

/** Runs `fn` when `deps` change (data is cleared on dep change, kept on reload); responses from a superseded run are ignored. */
export function useFetch<T>(fn: () => Promise<T>, deps: DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  const gen = useRef(0);
  const lastTick = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    const mine = ++gen.current;
    // Data from the previous deps is cleared so screens never show another query's result.
    // A plain reload() keeps it (no flash).
    if (lastTick.current === tick) setData(null);
    lastTick.current = tick;
    setLoading(true);
    setError(null);
    fnRef.current().then(
      (d) => {
        if (mine !== gen.current) return;
        setData(d);
        setLoading(false);
      },
      (e: unknown) => {
        if (mine !== gen.current) return;
        setError(e ?? new Error("Request failed"));
        setLoading(false);
      },
    );
    return () => {
      // Invalidate this run on dep change or unmount.
      if (gen.current === mine) gen.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, loading, error, reload };
}

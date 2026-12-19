import { useCallback, useEffect, useRef, useState, type DependencyList } from "react";
import type { Paged } from "../api/types";

export const PAGE_SIZE = 20;

/**
 * Loads a paginated list. `fetchPage(offset, limit)` must read its filters from the closure.
 * A dep change restarts at page 1 and responses for old deps are ignored.
 * A failed load-more keeps items and sets `moreError`; calling `loadMore` again retries.
 */
export function usePagedList<T extends { id: number | string }>(
  fetchPage: (offset: number, limit: number) => Promise<Paged<T>>,
  deps: DependencyList,
) {
  const [items, setItems] = useState<T[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [moreError, setMoreError] = useState(false);
  const [tick, setTick] = useState(0);
  const gen = useRef(0);
  const length = useRef(0);
  const busyMore = useRef(false);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  useEffect(() => {
    const mine = ++gen.current;
    busyMore.current = false;
    setItems(null);
    setTotal(0);
    length.current = 0;
    setLoading(true);
    setLoadingMore(false);
    setMoreError(false);
    setError(null);
    fetchRef.current(0, PAGE_SIZE).then(
      ({ items: first, total: n }) => {
        if (mine !== gen.current) return;
        length.current = first.length;
        setItems(first);
        setTotal(n);
        setLoading(false);
      },
      (e: unknown) => {
        if (mine !== gen.current) return;
        setError(e ?? new Error("Request failed"));
        setLoading(false);
      },
    );
    return () => {
      if (gen.current === mine) gen.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const loadMore = useCallback(() => {
    if (busyMore.current) return;
    busyMore.current = true;
    const mine = gen.current;
    setLoadingMore(true);
    setMoreError(false);
    fetchRef.current(length.current, PAGE_SIZE).then(
      ({ items: next, total: n }) => {
        if (mine !== gen.current) return;
        setItems((cur) => {
          const have = new Set((cur ?? []).map((x) => x.id));
          const merged = [...(cur ?? []), ...next.filter((x) => !have.has(x.id))];
          length.current = merged.length;
          return merged;
        });
        setTotal(n);
        busyMore.current = false;
        setLoadingMore(false);
      },
      () => {
        if (mine !== gen.current) return;
        setMoreError(true);
        busyMore.current = false;
        setLoadingMore(false);
      },
    );
  }, []);

  /** Change loaded items locally (after create/edit/delete); `delta` keeps the total in step. */
  const update = useCallback((fn: (cur: T[]) => T[], delta = 0) => {
    setItems((cur) => {
      const next = fn(cur ?? []);
      length.current = next.length;
      return next;
    });
    if (delta) setTotal((n) => Math.max(0, n + delta));
  }, []);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  return { items, total, loading, loadingMore, error, moreError, loadMore, reload, update };
}

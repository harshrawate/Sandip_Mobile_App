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
  const initial = useRef(true);
  const itemsRef = useRef<T[]>([]);
  const totalRef = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  useEffect(() => {
    const mine = ++gen.current;
    busyMore.current = false;
    initial.current = true;
    setItems(null);
    setTotal(0);
    totalRef.current = 0;
    itemsRef.current = [];
    length.current = 0;
    setLoading(true);
    setLoadingMore(false);
    setMoreError(false);
    setError(null);
    fetchRef.current(0, PAGE_SIZE).then(
      ({ items: first, total: n }) => {
        if (mine !== gen.current) return;
        length.current = first.length;
        totalRef.current = n;
        itemsRef.current = first;
        initial.current = false;
        setItems(first);
        setTotal(n);
        setLoading(false);
      },
      (e: unknown) => {
        if (mine !== gen.current) return;
        initial.current = false;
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
    if (busyMore.current || initial.current || length.current >= totalRef.current) return;
    busyMore.current = true;
    const mine = gen.current;
    setLoadingMore(true);
    setMoreError(false);
    fetchRef.current(length.current, PAGE_SIZE).then(
      ({ items: next, total: n }) => {
        if (mine !== gen.current) return;
        const have = new Set(itemsRef.current.map((x) => x.id));
        const merged = [...itemsRef.current, ...next.filter((x) => !have.has(x.id))];
        itemsRef.current = merged;
        length.current = merged.length;
        totalRef.current = n;
        setItems(merged);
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
    const next = fn(itemsRef.current);
    itemsRef.current = next;
    length.current = next.length;
    setItems(next);
    if (delta) {
      totalRef.current = Math.max(0, totalRef.current + delta);
      setTotal(totalRef.current);
    }
  }, []);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  return { items, total, loading, loadingMore, error, moreError, loadMore, reload, update };
}

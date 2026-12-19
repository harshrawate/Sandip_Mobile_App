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
  const keepRef = useRef(0);
  const prevDeps = useRef<DependencyList | null>(null);

  useEffect(() => {
    const keep = keepRef.current;
    keepRef.current = 0;
    const same = prevDeps.current !== null && prevDeps.current.length === deps.length && prevDeps.current.every((d, i) => Object.is(d, deps[i]));
    prevDeps.current = deps;
    if (keep > 0 && same) {
      // Refresh: refetch everything already on screen so the list does not jump back to page 1.
      const mine = ++gen.current;
      busyMore.current = true;
      setLoadingMore(false);
      setMoreError(false);
      (async () => {
        let all: T[] = [];
        let n = 0;
        while (all.length < keep) {
          const page = await fetchRef.current(all.length, Math.min(100, keep - all.length));
          n = page.total;
          if (!page.items.length) break;
          all = [...all, ...page.items];
          if (all.length >= n) break;
        }
        return { all, n };
      })().then(
        ({ all, n }) => {
          if (mine !== gen.current) return;
          itemsRef.current = all;
          length.current = all.length;
          totalRef.current = n;
          busyMore.current = false;
          setItems(all);
          setTotal(n);
        },
        () => {
          if (mine !== gen.current) return;
          busyMore.current = false; // keep what is on screen
        },
      );
      return () => {
        if (gen.current === mine) gen.current++;
      };
    }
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
  /** Like `reload`, but keeps the rows already loaded (refetched in place) instead of going back to page 1. */
  const refresh = useCallback(() => {
    keepRef.current = length.current;
    setTick((n) => n + 1);
  }, []);

  return { items, total, loading, loadingMore, error, moreError, loadMore, reload, refresh, update };
}

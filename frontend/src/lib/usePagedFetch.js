import { useState, useEffect, useCallback, useRef } from 'react';
import { pageCache } from '@/lib/pageCache';

// a page fetched less than this long ago is shown as it is; an older one is shown at once and refreshed quietly
const FRESH_MS = 20 * 1000;

/**
 * usePagedFetch — click-through pagination (page 1, 2, 3 with Prev/Next/jump)
 * matching the app's existing {items, total, page, pages} convention.
 *
 * Behavior:
 * - A page is fetched when it is opened; the NEXT page is then fetched quietly, so "Next" is instant. (It used to
 *   fetch every page of the list in the background — hundreds of requests for a long list.)
 * - Pages already fetched are kept: going back to one shows it at once. With a `cacheKey` they are kept for the
 *   whole session, so opening the screen again shows the last data immediately while a fresh copy loads quietly.
 * - reload() fetches the current page again without blanking the list, and forgets the other pages (they may
 *   have shifted).
 *
 * @param {(page:number, limit:number) => Promise<any>} fetchFn
 *        Must return { <arrayKey>: [...], total, pages, summary? } (array key auto-detected; summary comes back as meta).
 * @param {object} opts
 * @param {number}  [opts.limit=20]
 * @param {boolean} [opts.enabled=true]
 * @param {boolean} [opts.prefetch=true] — when false, the next page is not fetched ahead
 * @param {any[]}   [opts.deps=[]]  — filters: changing these starts again from page 1
 * @param {string}  [opts.cacheKey] — a name for this list (unique per screen and login) to keep its pages for the session
 */
export function usePagedFetch(fetchFn, { limit = 20, enabled = true, prefetch = true, deps = [], cacheKey = '' } = {}) {
  const depsKey = JSON.stringify(deps);
  const storeKey = cacheKey ? `paged:${cacheKey}:${limit}:${depsKey}` : '';
  const localRef = useRef(new Map());     // page number -> { items, total, pages, meta, at }
  const storeFor = useCallback(() => {
    if (!storeKey) return localRef.current;
    const key = storeKey;
    let map = pageCache.get(key);
    if (!map) { map = new Map(); pageCache.set(key, map); }
    return map;
  }, [storeKey]);

  // kept from an earlier visit: shown (and counted) at once, even for a tab that is fetched a moment later
  const [first] = useState(() => (storeKey ? pageCache.get(storeKey)?.get(1) : null) || null);
  const [page, setPage]         = useState(1);
  // the filters changed: back to page 1 (decided while rendering, so the old page is never asked for with the new filters)
  const [seenDeps, setSeenDeps] = useState(depsKey);
  if (seenDeps !== depsKey) { setSeenDeps(depsKey); setPage(1); }
  const [items, setItems]       = useState(() => first?.items || []);
  const [total, setTotal]       = useState(() => first?.total || 0);
  const [pages, setPages]       = useState(() => first?.pages || 1);
  const [meta, setMeta]         = useState(() => first?.meta ?? null);   // anything else the endpoint returns, e.g. a summary
  const [loading, setLoading]   = useState(() => !first);
  const [bgLoading, setBgLoading] = useState(false);

  const pageRef  = useRef(1);           // the page on screen, readable while a request is out
  const genRef   = useRef(0);           // bumped when the filters change: answers of the old filters are dropped
  const depsRef  = useRef(depsKey);
  const fnRef    = useRef(fetchFn);
  const mineRef  = useRef(new Set());   // "store|page" fetched by this screen (not kept from an earlier visit)
  useEffect(() => { fnRef.current = fetchFn; });

  const extractArray = (res) => {
    if (Array.isArray(res)) return res;
    if (!res) return [];
    const arrKey = Object.keys(res).find(k => Array.isArray(res[k]));
    return arrKey ? res[arrKey] : [];
  };

  const fetchOnePage = useCallback(async (targetPage) => {
    const res = await fnRef.current(targetPage, limit);
    return { items: extractArray(res), total: res?.total ?? 0, pages: res?.pages ?? 1, meta: res?.summary ?? null, at: Date.now() };
  }, [limit]);

  const show = useCallback((result) => {
    setItems(result.items); setTotal(result.total); setPages(result.pages); setMeta(result.meta);
    setLoading(false);
  }, []);

  const loadPage = useCallback(async (targetPage, { force = false } = {}) => {
    const store = storeFor();
    const myGen = genRef.current;
    const cached = store.get(targetPage);
    if (cached) {
      show(cached);
      if (!force && mineRef.current.has(`${storeKey}|${targetPage}`) && Date.now() - cached.at < FRESH_MS) return cached;
      setBgLoading(true);                 // something is on screen: refresh it without a spinner
    } else {
      setLoading(true);
    }
    try {
      const result = await fetchOnePage(targetPage);
      if (myGen !== genRef.current) return null;           // the filters changed meanwhile
      store.set(targetPage, result);
      mineRef.current.add(`${storeKey}|${targetPage}`);
      if (pageRef.current === targetPage) show(result);
      return result;
    } catch {
      if (!cached && myGen === genRef.current && pageRef.current === targetPage) setItems([]);
      return null;
    } finally {
      if (myGen === genRef.current) { setBgLoading(false); if (pageRef.current === targetPage) setLoading(false); }
    }
  }, [storeFor, storeKey, fetchOnePage, show]);

  // the next page, fetched ahead (quietly) so that "Next" does not wait
  const fetchAhead = useCallback(async (nextPage) => {
    const store = storeFor();
    const myGen = genRef.current;
    if (store.has(nextPage)) return;
    try {
      const result = await fetchOnePage(nextPage);
      if (myGen !== genRef.current) return;
      if (!store.has(nextPage)) { store.set(nextPage, result); mineRef.current.add(`${storeKey}|${nextPage}`); }
      if (pageRef.current === nextPage) show(result);
    } catch { /* fetched when the page is opened */ }
  }, [storeFor, storeKey, fetchOnePage, show]);

  useEffect(() => {
    if (depsRef.current !== depsKey) {          // filters changed: answers of the old filters are dropped
      depsRef.current = depsKey;
      genRef.current += 1;
      if (!storeKey) localRef.current.clear();
    }
    pageRef.current = page;
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      const result = await loadPage(page);
      if (!cancelled && prefetch && result && result.pages > page) fetchAhead(page + 1);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, page, depsKey]);

  const reload = useCallback(() => {
    const store = storeFor();
    [...store.keys()].forEach(k => { if (k !== pageRef.current) store.delete(k); });
    return loadPage(pageRef.current, { force: true });
  }, [storeFor, loadPage]);

  return { items, setItems, total, page, setPage, pages, meta, loading, bgLoading, reload };
}

// Web parts loaded again after the page opened (simplicial#400, QA B1; moved from Simplicial, paperboat-ui#279): parts
// may come after the first load (a station's module built and placed its toolkits' parts; a toolkit installed), so the
// page asks the list again and takes only the parts it hasn't tried yet, so none is imported or registered twice.
// `version` goes up with each load that registered a part, and what draws with parts (`useWebPartsVersion`) draws
// again, so a face placed after the page loaded shows without a reload.
import { useSyncExternalStore } from "react";
import { loadWebParts, type WebPartLoad, type WebPartOptions } from "./index.ts";

export type WebPartsLoader = {
  /** Load the parts listed now that weren't before; the result names only those. Calls made meanwhile wait their turn. */
  load: () => Promise<WebPartLoad[]>;
  /** Goes up each time a load registered a part. */
  version: () => number;
  subscribe: (on: () => void) => () => void;
};

/** A loader of the parts the page's server lists, each tried once however often it is asked (`load`). */
export function webPartsLoader<Host>(o: WebPartOptions<Host>): WebPartsLoader {
  const tried = new Set<string>();
  const listeners = new Set<() => void>();
  let version = 0;
  let last: Promise<unknown> = Promise.resolve();
  const get = o.fetch ?? ((url: string) => fetch(url, { credentials: "same-origin" }));
  // the list without the parts already tried (loaded, or failed: said once)
  const fresh = async (url: string): Promise<Response> => {
    const r = await get(url);
    if (!r.ok) return r;
    const listed: unknown = await r.json();
    const left = Array.isArray(listed)
      ? listed.filter((p) => !(p && typeof p === "object" && tried.has((p as { name?: unknown }).name as string)))
      : listed;
    return new Response(JSON.stringify(left), { headers: { "content-type": "application/json" } });
  };
  const once = async () => {
    const loads = await loadWebParts({ ...o, fetch: fresh });
    for (const l of loads) tried.add(l.name);
    if (loads.some((l) => !l.error)) {
      version++;
      for (const on of [...listeners]) on();
    }
    return loads;
  };
  return {
    load: () => {
      const next = last.then(once, once);
      last = next.catch(() => {});
      return next;
    },
    version: () => version,
    subscribe: (on) => {
      listeners.add(on);
      return () => void listeners.delete(on);
    },
  };
}

/** The loader's version, read in a component: it draws again each time a part registers. */
export const useWebPartsVersion = (loader: WebPartsLoader): number =>
  useSyncExternalStore(loader.subscribe, loader.version, loader.version);

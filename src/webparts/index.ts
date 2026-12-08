// Web parts (simplicial#400): the UI that toolkits installed beside an app bring, loaded by its page at start.
// The app's server lists them (`[{ name, js, css? }]`, Simplicial's `/__paperboat/toolkits`) and serves each
// toolkit's bundle from its own folder; a bundle exports `register(host)`. It keeps React and the kit external
// (WEB_PART_SHARED), and the page supplies its own copies through an import map (`@paperboatlab/ui/webparts/build`).
//
// Only the page's own server is asked, and only for files under the list's path in the toolkit's own folder:
// never a URL that a page, a station or a list names elsewhere.

/** The modules a part's bundle keeps external, which the page shares with it: React and the kit's faces. */
export const WEB_PART_SHARED: readonly string[] = [
  "react", "react/jsx-runtime", "react-dom", "react-dom/client",
  "@paperboatlab/ui", "@paperboatlab/ui/plot", "@paperboatlab/ui/scope", "@paperboatlab/ui/stage",
];

/** One toolkit's part as the server lists it: its bundle, and its styles when it has any. */
export interface WebPart {
  name: string;
  js: string;
  css?: string;
}

/** How one part went: `error` says why it isn't loaded (its kinds then show as the host's fallback). */
export interface WebPartLoad {
  name: string;
  error?: string;
}

export interface WebPartOptions<Host> {
  /** The list's path on the page's own server, e.g. "/__paperboat/toolkits". */
  list: string;
  /** What each part's register(host) gets: the registries it may extend. */
  host: Host;
  /** The page's origin (location.origin). */
  origin?: string;
  document?: Document;
  fetch?: (url: string) => Promise<Response>;
  /** Imports a bundle (a dynamic import). */
  load?: (url: string) => Promise<unknown>;
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** A part's file as an absolute URL when it is `<list>/<name>/<file>` on the page's own server; else undefined. */
export function webPartUrl(list: string, name: string, file: "index.js" | "index.css", url: unknown, origin: string): string | undefined {
  if (typeof url !== "string" || !NAME.test(name) || !list.startsWith("/") || list.startsWith("//")) return undefined;
  let u: URL;
  try { u = new URL(url, origin); } catch { return undefined; }
  const want = `${list.replace(/\/+$/, "")}/${name}/${file}`;
  // the raw text too: URL folds "a/../b" away, and a listed path is the file's own, never one to resolve
  const raw = url.startsWith(origin + "/") ? url.slice(origin.length) : url;
  if (u.origin !== origin || u.pathname !== want || raw !== want || u.search || u.hash) return undefined;
  return u.href;
}

const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Loads the parts the page's server lists: links each one's CSS, imports every bundle, then calls each register(host)
 * in the list's order (a later kind replaces an earlier one). Await it before drawing what the parts register into.
 * Never throws: no list is no parts, and a part that fails is named in the result with why.
 */
export async function loadWebParts<Host>(o: WebPartOptions<Host>): Promise<WebPartLoad[]> {
  const origin = o.origin ?? globalThis.location?.origin ?? "";
  const doc = o.document ?? globalThis.document;
  const get = o.fetch ?? ((url: string) => fetch(url, { credentials: "same-origin" }));
  const load = o.load ?? ((url: string) => import(/* @vite-ignore */ url));
  if (!origin || !o.list.startsWith("/") || o.list.startsWith("//")) return [];
  let listed: unknown;
  try {
    const r = await get(o.list);
    if (!r.ok) return [];
    listed = await r.json();
  } catch {
    return [];
  }
  if (!Array.isArray(listed)) return [];
  const parts = listed.filter((p): p is WebPart => !!p && typeof p === "object" && typeof (p as WebPart).name === "string");
  const loads = parts.map(async (p): Promise<{ register?: (host: Host) => void } | string> => {
    const js = webPartUrl(o.list, p.name, "index.js", p.js, origin);
    const css = p.css === undefined ? undefined : webPartUrl(o.list, p.name, "index.css", p.css, origin);
    if (!js || (p.css !== undefined && !css)) return `"${p.name}": its files are not served by this page's server under ${o.list}/${p.name}/`;
    if (css && doc && !doc.querySelector(`link[data-web-part="${p.name}"]`)) {
      const link = doc.createElement("link");
      link.rel = "stylesheet";
      link.href = css;
      link.dataset.webPart = p.name;
      doc.head.append(link);
    }
    try {
      return (await load(js)) as { register?: (host: Host) => void };
    } catch (e) {
      return `"${p.name}": its bundle did not load: ${why(e)}`;
    }
  });
  const out: WebPartLoad[] = [];
  for (const [i, m] of (await Promise.all(loads)).entries()) {
    const name = parts[i].name;
    if (typeof m === "string") { out.push({ name, error: m }); continue; }
    if (typeof m?.register !== "function") { out.push({ name, error: `"${name}": its bundle exports no register(host)` }); continue; }
    try {
      m.register(o.host);
      out.push({ name });
    } catch (e) {
      out.push({ name, error: `"${name}": register(host) failed: ${why(e)}` });
    }
  }
  return out;
}

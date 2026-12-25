// The docs window's pure half (paperboat-ui#380): where an app's docs export is (its `reader`, in appDocs), what F1
// finds for a help id in the export's `reader/help.json`, the address of a page in the window's frame, the window's
// state, shared by F1, the app's docs command and the window (`docsWindowStore`), and where the window stands on the screen. No
// React, no reader parts: DocsWindow (reader/DocsWindow.tsx) draws it.

/** A page of the docs export and, optionally, a heading on it: `page` is the note's path without `.md`
 *  (`stations/wiring`, `index` for the root), `heading` the heading's anchor on the exported page. */
export type DocsPlace = { page: string; heading?: string };

/** The export's `reader/help.json` (docs/export.md): each help id to the page that documents it, `page#heading` for a
 *  section. Gathered from the notes' front matter (`help: [simplicial.block.lag#lag]`) by the site export. */
export type ReaderHelp = { schema: "malachite-reader-help/1"; help: Record<string, string> };

/** A help id's place in the export, or null when no note documents it. */
export function helpPlace(help: ReaderHelp | null | undefined, id: string): DocsPlace | null {
  const at = help?.help?.[id];
  if (typeof at !== "string" || !at) return null;
  const hash = at.indexOf("#");
  if (hash < 0) return { page: at };
  const page = at.slice(0, hash),
    heading = at.slice(hash + 1);
  return page ? (heading ? { page, heading } : { page }) : null;
}

/** Where an app's docs export is when the app doesn't say: beside its page. So it is the app's own server's `/docs/`,
 *  also under a shared hub, where the page is at `/h/<hub>/<app>/`. */
export const DOCS_BASE = "docs/";

/** Where an app's docs export is. A string is its folder's URL (`docs/`, served by the app's own server); the object
 *  can also say how its files are read and how a page is addressed (a demo, a test). */
export type DocsReader =
  | string
  | {
      /** The export's folder, ending in `/`. */
      base: string;
      /** Reads one of the export's files (`reader/help.json`, `reader/contents.json`): fetch by default. */
      load?: (file: string) => Promise<unknown>;
      /** A page's address for the window's frame: `pageUrl` by default. */
      url?: (place: DocsPlace) => string;
    };

/** A page's address in the export: `<base><page>.html?embed` (the reader as on the docs site, its bar, contents and
 *  search, without its window keys) and `#heading`. */
export function pageUrl(base: string, place: DocsPlace): string {
  const page = place.page.split("/").map(encodeURIComponent).join("/");
  return `${base}${page}.html?embed${place.heading ? `#${encodeURIComponent(place.heading)}` : ""}`;
}

/** The message the reader's page posts to the window around its frame on every page it shows (`?embed`), so the docs
 *  window knows where a link followed inside it went: `{ type: READER_PAGE, page }`. */
export const READER_PAGE = "malachite-reader:page";

/** The page a reader's message names, or null for any other message. */
export function pageFromMessage(data: unknown): string | null {
  const d = data as { type?: unknown; page?: unknown } | null;
  return d && d.type === READER_PAGE && typeof d.page === "string" && d.page ? d.page : null;
}

/** The export's `reader/contents.json` (docs/export.md): the contents as the kit's reader takes them (`ReaderContents`
 *  of @paperboatlab/ui/reader), reader.toml's title, and the page the docs open on when that isn't the root. Typed
 *  loosely here, as help/ doesn't import the reader. */
export type ReaderContentsFile = {
  schema: "malachite-reader-contents/1";
  title?: string;
  start?: string;
  contents: { root: { id: string; title: string } & Record<string, unknown>; other?: unknown[] };
};

/** The docs window's state: shown or not, the place it shows (none until it was first opened), and `go`, counted up
 *  each time something sends the frame there (so the same place sent twice scrolls it back). */
export type DocsWindowState = { open: boolean; at: DocsPlace | null; go: number };

/** The export's contents.json. "none": there is no export (nothing at its address, or something else than the file: a
 *  build without its docs). "unread": it couldn't be asked for (the server is gone, or refuses). */
export type DocsContents = ReaderContentsFile | "none" | "unread";

export type DocsWindowStore = ReturnType<typeof docsWindowStore>;

/** The window's state and the export it reads, one per app (appDocs makes it from its `reader`): F1 shows it at a help
 *  id's page (`place`, `show`), F1 with nothing that has one shows or hides it (`toggle`). */
export function docsWindowStore(reader: DocsReader = DOCS_BASE) {
  const r = typeof reader === "string" ? { base: reader } : reader;
  const base = r.base.endsWith("/") ? r.base : `${r.base}/`;
  const load =
    r.load ??
    (async (file: string) => {
      const res = await fetch(`${base}${file}`);
      // 404: it isn't there. Another refusal left it unread, as a server that is gone does (fetch's TypeError)
      if (!res.ok) throw new (res.status === 404 ? Error : TypeError)(`${file}: ${res.status}`);
      return res.json();
    });
  const files = new Map<string, Promise<unknown>>();
  /** One of the export's files, read once; a failed read is tried again next time. */
  const file = (name: string): Promise<unknown> => {
    let p = files.get(name);
    if (!p) {
      p = load(name).catch((e) => {
        files.delete(name);
        throw e;
      });
      files.set(name, p);
    }
    return p;
  };
  const contents = async (): Promise<DocsContents> => {
    try {
      return (await file("reader/contents.json")) as ReaderContentsFile;
    } catch (e) {
      return e instanceof TypeError ? "unread" : "none";
    }
  };
  /** The page the docs open on: contents.json's `start`, else the root. */
  const start = async (): Promise<DocsPlace> => {
    const f = await contents();
    return { page: (typeof f === "object" && (f.start || f.contents.root.id)) || "index" };
  };
  let state: DocsWindowState = { open: false, at: null, go: 0 };
  const seen = new Set<() => void>();
  const set = (next: DocsWindowState) => {
    state = next;
    for (const f of seen) f();
  };
  /** Shows the window, at `at` when given, else where it was, else (the first time) on the start page. */
  const show = (at?: DocsPlace) => {
    if (at) return set({ open: true, at, go: state.go + 1 });
    set({ ...state, open: true });
    if (!state.at) void start().then((s) => state.at || set({ ...state, at: s, go: state.go + 1 }));
  };
  const hide = () => set({ ...state, open: false });
  /** A help id's place in the export, or null: none documents it, or the export has no `help.json`. */
  const place = async (id: string): Promise<DocsPlace | null> => {
    try {
      return helpPlace((await file("reader/help.json")) as ReaderHelp, id);
    } catch {
      return null;
    }
  };
  return {
    base,
    /** For useSyncExternalStore. */
    get: () => state,
    subscribe: (f: () => void) => {
      seen.add(f);
      return () => void seen.delete(f);
    },
    /** A page's address for the window's frame. */
    url: (place: DocsPlace) => (r.url ? r.url(place) : pageUrl(base, place)),
    show,
    hide,
    toggle: () => (state.open ? hide() : show()),
    /** A link followed in the frame: the place it is at now, without sending the frame anywhere. */
    moved: (page: string) => {
      if (page !== state.at?.page) set({ ...state, at: { page } });
    },
    start,
    place,
    /** The export's search.json (guideHelp.ts), or null: a build without docs. */
    search: (): Promise<unknown> => file("reader/search.json").catch(() => null),
    /** Shows a help id's page and heading; the start page for one no note documents (F1, a toast's Learn more). */
    open: async (id: string) => show((await place(id)) ?? (await start())),
    contents,
  };
}

// The window the app draws (DocsWindow), for what opens it without being handed it: a toast's Learn more.
let drawn: DocsWindowStore | undefined;
const watching = new Set<() => void>();
const tell = () => {
  for (const f of watching) f();
};
export const drawnDocs = () => drawn;
/** For useSyncExternalStore. */
export const watchDrawnDocs = (f: () => void) => {
  watching.add(f);
  return () => void watching.delete(f);
};
/** `docs`' window is on the page, until what this returns is called. */
export function drawDocs(docs: DocsWindowStore) {
  drawn = docs;
  tell();
  return () => {
    if (drawn !== docs) return;
    drawn = undefined;
    tell();
  };
}

// ── where the window stands ──

/** A box in the app's window, in its CSS pixels. */
export type Rect = { x: number; y: number; w: number; h: number };
/** The app's window: its size, the room its bar takes at the top (the window keys float over it) and the gutter. */
export type View = { width: number; height: number; top: number; gutter: number };
/** The edge or corner a resize drags. */
export type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export const EDGES: readonly Edge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** The smallest the docs window gets, where the app's window has the room. */
export const DOCS_MIN = { w: 360, h: 280 };
/** Its size before a person ever gave it one: a page, its contents folded away. */
export const DOCS_SIZE = { w: 620, h: 760 };
/** Below this width of the app's window (a phone, a slim split) the docs window covers it under its bar. */
export const DOCS_NARROW = 640;
/** The room beside a dialog that is enough for the window to stand there, narrower than it is. */
export const DOCS_BESIDE = 420;

/** The mark on the window's frame: the reader drawn in it is the window's own (inDocsWindow). */
export const DOCS_FRAME = "data-docs-window";
/** What the reader in the window tells it: it draws the bar the window is moved by, and its × was pressed. */
export const DOCS_BAR = "paperboat-docs:bar";
export const DOCS_CLOSE = "paperboat-docs:close";

/** Whether this page is the one in the docs window's frame: the app's own, so of its origin. */
export function inDocsWindow(): boolean {
  try {
    return typeof window !== "undefined" && !!window.frameElement?.hasAttribute(DOCS_FRAME);
  } catch {
    return false;
  }
}

export const isRect = (v: unknown): v is Rect => {
  const r = v as Rect | null;
  return !!r && [r.x, r.y, r.w, r.h].every((n) => typeof n === "number" && Number.isFinite(n));
};

const between = (v: number, least: number, most: number) => Math.min(Math.max(v, least), most);

/** The room under the bar and inside the gutters. */
const room = (view: View) => ({
  w: Math.max(0, view.width - 2 * view.gutter),
  h: Math.max(0, view.height - view.top - view.gutter),
});

/** Where the window stands: what was kept, made to fit the app's window; before that, at its right under the bar. In a
 *  narrow window, the whole of it under the bar. */
export function placeWindow(kept: Rect | undefined, view: View): Rect {
  const most = room(view);
  if (view.width < DOCS_NARROW) return { x: view.gutter, y: view.top, w: most.w, h: most.h };
  const w = between(kept?.w ?? DOCS_SIZE.w, Math.min(DOCS_MIN.w, most.w), most.w),
    h = between(kept?.h ?? DOCS_SIZE.h, Math.min(DOCS_MIN.h, most.h), most.h);
  return {
    x: between(kept?.x ?? view.width - view.gutter - w, view.gutter, view.width - view.gutter - w),
    y: between(kept?.y ?? view.top, view.top, view.height - view.gutter - h),
    w,
    h,
  };
}

/** Where the window stands so as not to cover a dialog (`over`): beside it, at the side with more room, as wide as it
 *  is or as that side is. Undefined when it covers nothing of it as it is, or neither side has room. */
export function besideRect(r: Rect, over: Rect, view: View): Rect | undefined {
  if (r.x >= over.x + over.w || r.x + r.w <= over.x || r.y >= over.y + over.h || r.y + r.h <= over.y) return;
  const left = over.x - 2 * view.gutter,
    right = view.width - over.x - over.w - 2 * view.gutter,
    room = Math.max(left, right);
  if (room < Math.min(r.w, DOCS_BESIDE)) return;
  const w = Math.min(r.w, room);
  return { ...r, w, x: right >= left ? over.x + over.w + view.gutter : over.x - view.gutter - w };
}

/** The window moved by `dx`, `dy`, still whole in the app's window. */
export const moveRect = (r: Rect, dx: number, dy: number, view: View): Rect =>
  placeWindow({ ...r, x: r.x + dx, y: r.y + dy }, view);

/** The window with an edge or a corner dragged by `dx`, `dy`: the other side stays, down to the smallest size, up to the
 *  room. */
export function resizeRect(r: Rect, edge: Edge, dx: number, dy: number, view: View): Rect {
  let { x, y, w, h } = r;
  if (edge.includes("e")) w = between(r.w + dx, DOCS_MIN.w, view.width - view.gutter - r.x);
  if (edge.includes("s")) h = between(r.h + dy, DOCS_MIN.h, view.height - view.gutter - r.y);
  if (edge.includes("w")) {
    x = between(r.x + dx, view.gutter, r.x + r.w - DOCS_MIN.w);
    w = r.x + r.w - x;
  }
  if (edge.includes("n")) {
    y = between(r.y + dy, view.top, r.y + r.h - DOCS_MIN.h);
    h = r.y + r.h - y;
  }
  return placeWindow({ x, y, w, h }, view);
}

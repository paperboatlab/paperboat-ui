// The F1 docs panel's pure half (Malachite reader, stage 9: paperboat-ui#301; the approved mockup malachite-reader-4ed7,
// section 7): where an app's docs export is (its `reader`, in appDocs), what F1 finds for a help id in the export's
// `reader/help.json`, the address of a page in the panel's frame, and the panel's state, shared by F1, the Docs key and
// the panel (`docsPanel`). No React, no reader parts: DocsPanel (reader/DocsPanel.tsx) draws it.

/** A page of the docs export and, optionally, a heading on it: `page` is the note's path without `.md`
 *  (`stations/wiring`, `index` for the start note), `heading` the heading's anchor on the exported page. */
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

/** Where an app's docs export is. A string is its folder's URL (`/docs/`, served by the app's own server); the object
 *  can also say how its files are read and how a page is addressed (a demo, a test). */
export type DocsReader =
  | string
  | {
      /** The export's folder, ending in `/`. */
      base: string;
      /** Reads one of the export's files (`reader/help.json`, `reader/contents.json`): fetch by default. */
      load?: (file: string) => Promise<unknown>;
      /** A page's address for the panel's frame (`bare`) or a reader window: `pageUrl` by default. */
      url?: (place: DocsPlace, bare: boolean) => string;
    };

/** A page's address in the export: `<base><page>.html`, in the panel `?embed&bare` (the reader's page without its bar,
 *  contents or foot), and `#heading`. */
export function pageUrl(base: string, place: DocsPlace, bare: boolean): string {
  const page = place.page.split("/").map(encodeURIComponent).join("/");
  return `${base}${page}.html${bare ? "?embed&bare" : ""}${place.heading ? `#${encodeURIComponent(place.heading)}` : ""}`;
}

/** The message the reader's page posts to the window around its frame on every page it shows (`?embed`), so the panel's
 *  foot follows a link followed inside it: `{ type: READER_PAGE, page }`. */
export const READER_PAGE = "malachite-reader:page";

/** The page a reader's message names, or null for any other message. */
export function pageFromMessage(data: unknown): string | null {
  const d = data as { type?: unknown; page?: unknown } | null;
  return d && d.type === READER_PAGE && typeof d.page === "string" && d.page ? d.page : null;
}

/** The panel's state: shown or not, the place it shows, and `go`, counted up at every F1 that sends it somewhere (so
 *  the same place sent twice scrolls the frame back to it). */
export type DocsPanelState = { open: boolean; at: DocsPlace; go: number };

export type DocsPanelStore = ReturnType<typeof docsPanel>;

/** The panel's state and the export it reads, one per app (appDocs makes it from its `reader`): F1 shows it at a help
 *  id's page (`place`, `show`), the Docs key and F1 with no help id at the focus show or hide it (`toggle`). */
export function docsPanel(reader: DocsReader) {
  const r = typeof reader === "string" ? { base: reader } : reader;
  const base = r.base.endsWith("/") ? r.base : `${r.base}/`;
  const load =
    r.load ??
    (async (file: string) => {
      const res = await fetch(`${base}${file}`);
      if (!res.ok) throw new Error(`${file}: ${res.status}`);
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
  let state: DocsPanelState = { open: false, at: { page: "index" }, go: 0 };
  const seen = new Set<() => void>();
  const set = (next: DocsPanelState) => {
    state = next;
    for (const f of seen) f();
  };
  return {
    base,
    /** For useSyncExternalStore. */
    get: () => state,
    subscribe: (f: () => void) => {
      seen.add(f);
      return () => void seen.delete(f);
    },
    /** A page's address: in the panel's frame (`bare`), or the whole reader (Open in reader). */
    url: (place: DocsPlace, bare: boolean) => (r.url ? r.url(place, bare) : pageUrl(base, place, bare)),
    /** Shows the panel, at `at` when given, else where it was. */
    show: (at?: DocsPlace) => set({ open: true, at: at ?? state.at, go: at ? state.go + 1 : state.go }),
    hide: () => set({ ...state, open: false }),
    toggle: () => set({ ...state, open: !state.open }),
    /** A link followed in the frame: the place the foot names, without sending the frame anywhere. */
    moved: (page: string) => {
      if (page !== state.at.page) set({ ...state, at: { page } });
    },
    /** A help id's place in the export, or null: none documents it, or the export has no `help.json`. */
    place: async (id: string): Promise<DocsPlace | null> => {
      try {
        return helpPlace((await file("reader/help.json")) as ReaderHelp, id);
      } catch {
        return null;
      }
    },
    /** The export's `reader/contents.json`, or null when it can't be read. */
    contents: async () => {
      try {
        return (await file("reader/contents.json")) as ReaderContentsFile;
      } catch {
        return null;
      }
    },
  };
}

/** The export's `reader/contents.json` (docs/export.md): the contents as the kit's reader takes them (`ReaderContents`
 *  of @paperboatlab/ui/reader), and reader.toml's title and icon. Typed loosely here, as help/ doesn't import the reader. */
export type ReaderContentsFile = {
  schema: "malachite-reader-contents/1";
  title?: string;
  icon?: string;
  contents: { root: { id: string; title: string } & Record<string, unknown>; other?: unknown[] };
};

// A file keeps its undo history while other files show (the hub's Undo history note, paperboat-ui#205). An editor
// leaves what it needs to come back here when it unmounts (its history, selection and scroll, with the text they
// belong to) and takes it again on its next mount. One store per window, handed to every editor of its tab strip.
// It knows no editor: the kit's Editor keeps CodeMirror's JSON, Malachite's note editor its ProseMirror state.

export type DocLimits = {
  /** Files kept, open or closed; past it the one used longest ago goes first. */
  files: number;
  /** Kept text in all, in characters (about bytes for code and notes). */
  bytes: number;
  /** A file longer than this keeps no history once it leaves the screen. */
  fileMax: number;
};

export const DOC_LIMITS: DocLimits = { files: 20, bytes: 8 * 1024 * 1024, fileMax: 2 * 1024 * 1024 };

/** What a showing editor would keep now; undefined when it has nothing worth keeping. */
export type Snapshot = () => { text: string; data: unknown } | undefined;
type Live = { key: string; snap: Snapshot; gone: boolean };

/** What `take` gives back: the kept data, the text it belongs to, and whether that is the text the file has now. */
export type Kept<T = unknown> = { text: string; data: T; same: boolean };

/** A key's file: `notes/a.md#blocks` belongs to `notes/a.md` (one file, two views, two entries). */
const fileOf = (key: string) => {
  const i = key.indexOf("#");
  return i < 0 ? key : key.slice(0, i);
};
const under = (p: string, dir: string) => p === dir || p.startsWith(`${dir}/`);

/** Kept editor states by path, in memory only, within `limits`. */
export class DocStates {
  readonly limits: DocLimits;
  /** A file never dropped for room: the shown tab, a pinned tab, one with unsaved changes (the host's rule). */
  hold: (path: string) => boolean = () => false;
  // insertion order is use order: the last used last
  private entries = new Map<string, { text: string; data: unknown }>();
  // the editors showing a file now: a rename moves them, a trash forgets them, before they unmount and keep
  private live = new Set<Live>();

  constructor(limits: Partial<DocLimits> = {}) {
    this.limits = { ...DOC_LIMITS, ...limits };
  }

  /** Keeps `data` for `key` (a path, or `path#view`), with the text it belongs to. */
  keep(key: string, text: string, data: unknown) {
    this.entries.delete(key);
    if (text.length > this.limits.fileMax) return;
    this.entries.set(key, { text, data });
    this.trim();
  }

  /** The entry kept for `key`, now the last used; `same` says whether `text` (the file now) is what it belongs to. */
  take<T = unknown>(key: string, text: string): Kept<T> | undefined {
    const e = this.entries.get(key);
    if (!e) return undefined;
    this.entries.delete(key);
    this.entries.set(key, e);
    return { text: e.text, data: e.data as T, same: e.text === text };
  }

  /** An editor showing `key` now (on mount). The returned function (on unmount) keeps its snapshot under the key it
   *  has then: a `rename` meanwhile moves it, a `drop` or `clear` means it keeps nothing. */
  attach(key: string, snap: Snapshot): () => void {
    const live: Live = { key, snap, gone: false };
    this.live.add(live);
    return () => {
      this.live.delete(live);
      if (live.gone) return;
      const now = live.snap();
      if (now) this.keep(live.key, now.text, now.data);
    };
  }

  has(key: string) {
    return this.entries.has(key);
  }

  /** The kept keys, the last used first. */
  paths() {
    return [...this.entries.keys()].reverse();
  }

  /** The kept text in all. */
  bytes() {
    let n = 0;
    for (const e of this.entries.values()) n += e.text.length;
    return n;
  }

  /** A file or folder renamed or moved: its entries (and those of the files inside) follow. */
  rename(from: string, to: string) {
    const moved = [...this.entries].map(([k, e]): [string, typeof e] => {
      const f = fileOf(k);
      return [under(f, from) ? to + k.slice(from.length) : k, e];
    });
    this.entries = new Map(moved);
    for (const l of this.live) if (under(fileOf(l.key), from)) l.key = to + l.key.slice(from.length);
  }

  /** Moved to the trash or deleted: its entries go (a restored file starts a new history). */
  drop(path: string) {
    for (const k of [...this.entries.keys()]) if (under(fileOf(k), path)) this.entries.delete(k);
    for (const l of this.live) if (under(fileOf(l.key), path)) l.gone = true;
  }

  /** Another folder or hub: nothing kept, and what shows now keeps nothing either. */
  clear() {
    this.entries.clear();
    for (const l of this.live) l.gone = true;
  }

  private trim() {
    const files = () => new Set([...this.entries.keys()].map(fileOf));
    while (files().size > this.limits.files || this.bytes() > this.limits.bytes) {
      // the file used longest ago that may go: all its entries leave together
      const oldest = [...this.entries.keys()].map(fileOf).find((f) => !this.hold(f));
      if (oldest === undefined) return;
      for (const k of [...this.entries.keys()]) if (fileOf(k) === oldest) this.entries.delete(k); // kept ones only: a showing editor keeps its own
    }
  }
}

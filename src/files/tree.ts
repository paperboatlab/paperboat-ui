// Where a dragged file lands (pure, so it is tested without a browser). A row's drop target is the folder
// that holds it: a folder row is its own target, a row inside an expanded folder lands in that folder, a
// root-level row lands at the root. Parents come from the tree's order and depths, not from path syntax
// (hosts name their entries their own way: Modelica classes, files).
import type { ReactNode } from "react";
import type { PersonState } from "../people/PersonDisc.tsx";

/** A person shown beside a file, drawn as a small disc (`PersonDisc`): the same choices as its props, but its size. */
export type FilePerson = {
  /** Stable identifier for this person (e.g. an actor or session ID), used as the React key so distinct people sharing
   *  a display name in the same file never collide. */
  id?: string;
  /** The person's name; its first letter is on the disc. */
  name: string;
  /** Which colour they have: 1 for the first person; past five the colours repeat. */
  color?: number;
  /** Filled for here, outlined for away, dashed and grey for lost. */
  state?: PersonState;
  /** The names of the others they are shown with: names that start alike get more letters. */
  others?: readonly string[];
  /** What the disc says when pointed at and to a screen reader, when it is more than the name. */
  label?: string;
};

export type FileEntry = {
  path: string;
  name: string;
  /** 0 for a root row, +1 per folder level. */
  depth: number;
  kind: "folder" | "file";
  /** A host-drawn glyph that replaces the file type's icon (Articula's class kinds, a language mark). */
  glyph?: ReactNode;
  /** A `.pbr`'s manifest `kind`, as the host read it (`pbrHead`): its icon (`fileIconFor`); unread, results. */
  container?: string;
  /** A short right-hand label ("jl", "package", …). */
  badge?: string;
  /** The people who have this file open, drawn as small discs at the row's end, after the name and before its badge
   *  or warning. Without it, or empty, the row is as it was. */
  people?: readonly FilePerson[];
  /** The entry it belongs under (a flow's station, by path): the picker's "By station" view. `null`: it
   *  should have one, but it wasn't found (it shows under the orphans' group). */
  parent?: string | null;
  /** A short warning on the row ("pump-rig 0.1.0 not found"), with the warning icon; never red. */
  warn?: string;
  /** A row that is no file: a line in the host's own list that names none (Malachite's toctree line to no note),
   *  drawn where the line stands. Its name dashed and its icon faint; it is never dragged, takes no file, and a
   *  press (or Enter) opens the host's menu for it (`menu`) instead of opening it. */
  ghost?: boolean;
  /** A folder row that is no folder on the disk, as a Modelica package kept in one file: it unfolds, and a drop from
   *  outside goes to the folder that holds it. */
  inFile?: boolean;
  /** A folder's own icon, an emoji the host keeps (a hub's `.paperboat/icons.toml`): drawn in place of the folder
   *  icon, open or closed. Only folders take one; `glyph` still wins. */
  icon?: string;
  /** When the file was last changed (milliseconds since 1970, a date, or its ISO string): the Open file… picker says
   *  it. */
  modifiedAt?: Date | number | string;
  /** Its size in bytes: the picker says it too. */
  size?: number;
};

/** Each entry's folder (undefined at the root), for entries in tree order. */
export function parentsOf(entries: readonly FileEntry[]): Map<string, FileEntry | undefined> {
  const out = new Map<string, FileEntry | undefined>();
  const stack: FileEntry[] = [];
  for (const e of entries) {
    stack.length = e.depth;
    out.set(e.path, e.depth > 0 ? stack[e.depth - 1] : undefined);
    if (e.kind === "folder") stack[e.depth] = e;
  }
  return out;
}

/** True when `folder` is `source` or lies inside it (a folder can't move into itself). */
export function within(
  parents: Map<string, FileEntry | undefined>,
  folder: FileEntry | undefined,
  source: string,
): boolean {
  for (let f = folder; f; f = parents.get(f.path)) if (f.path === source) return true;
  return false;
}

/**
 * The folder a drop on `row` moves `source` into: `{ ok: true, folder }` (folder undefined = the root), or
 * `{ ok: false }` when the move makes no sense (into itself or its own subfolder, or where it already is).
 */
export function dropTarget(
  entries: readonly FileEntry[],
  parents: Map<string, FileEntry | undefined>,
  row: FileEntry | undefined,
  source: string,
): { ok: true; folder: FileEntry | undefined } | { ok: false } {
  const folder = row ? (row.kind === "folder" ? row : parents.get(row.path)) : undefined;
  if (within(parents, folder, source)) return { ok: false };
  const from = entries.find((e) => e.path === source);
  if (!from || parents.get(from.path)?.path === folder?.path) return { ok: false };
  return { ok: true, folder };
}

/** Where over a row a drop lands: on its line `before` or `after` it, or `into` the folder that holds it. */
export type DropSpot = "before" | "after" | "into";

/**
 * Where a drop at `y` (0 at the row's top, `height` its bottom) lands. Without reordering (`reorder` false) always
 * `into`, as before; with it, a file's (or a ghost's) upper half is before it and its lower half after it, and a
 * folder keeps its middle half for `into`, its top and bottom quarters for before and after.
 */
export function dropSpot(row: FileEntry, y: number, height: number, reorder: boolean): DropSpot {
  if (!reorder) return "into";
  if (row.kind === "folder") return y < height / 4 ? "before" : y > (height * 3) / 4 ? "after" : "into";
  return y < height / 2 ? "before" : "after";
}

/** Whether `source` can be put on a line beside `row`: not beside itself, nor among what it holds, nor a ghost moved. */
export function reorderOk(
  entries: readonly FileEntry[],
  parents: Map<string, FileEntry | undefined>,
  row: FileEntry,
  source: string,
): boolean {
  const from = entries.find((e) => e.path === source);
  if (!from || from.ghost || row.path === source) return false;
  return !within(parents, parents.get(row.path), source);
}

/** A row's indent in pixels before its caret: 14 a level for the first three levels (depth 0 to 2, as before), then
 *  6 a level, so a deep row keeps its name in a narrow panel (paperboat-ui#359). */
export const indentOf = (depth: number) => 14 * Math.min(depth, 2) + 6 * Math.max(0, depth - 2);

/** The depth from which rows take the narrow indent and the tree draws its guide lines: the fourth level. */
export const DEEP = 3;

/** The depth from which a folder whose row scrolled away is named in the band at the tree's top: the third level. */
export const BAND_DEPTH = 2;

/**
 * A name split for a cut in the middle: the head, which the row shortens with "…" when the name doesn't fit, and the
 * tail it always keeps, the extension with a little of what comes before it (`thermocou…nal.csv`). A short name, or
 * one with nothing worth keeping at its end, is all head.
 */
export function splitName(name: string): [string, string] {
  const g = graphemes(name);
  if (g.length <= 12) return [name, ""];
  const dot = name.lastIndexOf(".");
  const e = dot > 0 ? graphemes(name.slice(dot)).length : 0;
  const ext = e <= 8 ? e : 0;
  const tail = Math.min(ext + (ext ? 3 : 5), Math.floor(g.length / 2));
  return [g.slice(0, g.length - tail).join(""), g.slice(g.length - tail).join("")];
}

/** A string's user-perceived characters (an emoji with its joiners, a flag, a letter with its marks: one each), so a cut
 *  never splits one. */
export function graphemes(s: string): string[] {
  const Seg = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (Seg) return Array.from(new Seg(undefined, { granularity: "grapheme" }).segment(s), (x) => x.segment);
  return Array.from(s);
}

/**
 * A name cut in the middle to at most `n` characters (graphemes), its end and extension kept (`th….csv`). `more`
 * gives the tail that many more characters, from the head: what tells two siblings apart that cut the same
 * (`…draft.csv`, `…final.csv`).
 */
export function midCut(name: string, n: number, more = 0): string {
  const g = graphemes(name);
  if (g.length <= n) return name;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? graphemes(name.slice(dot)).length : 0;
  // too short for the extension and a character before it: the start
  if (n < 5 && !(ext && ext <= n - 2)) return `${g.slice(0, Math.max(1, n - 1)).join("")}…`;
  const most = n - 2; // one character of the head at least
  const tail = Math.min(most, Math.max(Math.floor((n - 1) * 0.45), Math.min(ext, most)) + more);
  return `${g.slice(0, n - 1 - tail).join("")}…${g.slice(g.length - tail).join("")}`;
}

/** A row as drawn: an entry, or several folders joined into one (`chain`, outermost first, each as the host gave it;
 *  the row stands for the last). */
export type TreeRow = FileEntry & { chain?: readonly FileEntry[] };

/**
 * Compact folders (as VS Code's explorer): a folder whose one entry is a folder is drawn with it as one row, named
 * `a/b/c`, standing for the last folder of the chain, and what that folder holds moves up by the levels joined. A
 * folder holding nothing yet (a host that lists lazily) is not joined. Entries in tree order.
 */
export function compactFolders(entries: readonly FileEntry[]): TreeRow[] {
  const out: TreeRow[] = [];
  // the levels joined above each depth of the input, and the row each chain is drawn as
  let shift: number[] = [];
  let chain: { row: TreeRow; depth: number; folders: FileEntry[] } | null = null;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    shift = shift.slice(0, e.depth + 1);
    const up = e.depth > 0 ? (shift[e.depth - 1] ?? 0) : 0;
    if (chain && e.depth === chain.depth + 1 && e.kind === "folder" && only(entries, i - 1)) {
      // the folder joins the row above it
      const row: TreeRow = chain.row;
      const folders: FileEntry[] = [...chain.folders, e];
      out[out.length - 1] = { ...e, depth: row.depth, name: `${row.name}/${e.name}`, chain: folders };
      chain = { row: out[out.length - 1], depth: e.depth, folders };
      shift[e.depth] = up + 1;
      continue;
    }
    const row = up ? { ...e, depth: e.depth - up } : e;
    out.push(row);
    shift[e.depth] = up;
    chain = e.kind === "folder" && !e.ghost && !e.icon ? { row, depth: e.depth, folders: [e] } : null;
  }
  return out;
}

/** The folders drawn inside a joined row before its last: the ones with no row of their own. */
export function joinedIn(rows: readonly TreeRow[]): Set<string> {
  return new Set(rows.flatMap((r) => r.chain?.slice(0, -1).map((f) => f.path) ?? []));
}

/** Whether the folder at `i` holds exactly one entry, a folder (with no icon of its own, which a joined row would hide). */
function only(entries: readonly FileEntry[], i: number): boolean {
  const f = entries[i];
  const next = entries[i + 1];
  if (f.kind !== "folder" || !next || next.depth !== f.depth + 1 || next.kind !== "folder" || next.ghost || next.icon)
    return false;
  for (let j = i + 2; j < entries.length && entries[j].depth > f.depth; j++)
    if (entries[j].depth === f.depth + 1) return false;
  return true;
}

/**
 * The band over a scrolled tree: the folders holding `top` (the first row in view under the band), outermost first,
 * when the innermost of them is at `BAND_DEPTH` or deeper; else none, and no band shows. A folder row on top is its
 * own last crumb only once it has scrolled away, so the chain is of its holders.
 */
export function bandChain(parents: Map<string, FileEntry | undefined>, top: FileEntry | undefined): FileEntry[] {
  const chain: FileEntry[] = [];
  for (let f = top && parents.get(top.path); f; f = parents.get(f.path)) chain.unshift(f);
  return chain.length && chain[chain.length - 1].depth >= BAND_DEPTH ? chain : [];
}

/** The folders that hold `path` ("a/b/c.md" → "a", "a/b"). */
export const holdersOf = (path?: string) =>
  new Set(
    path
      ? path
          .split("/")
          .slice(0, -1)
          .map((_, i, a) => a.slice(0, i + 1).join("/"))
      : [],
  );
/** Whether a folder is shut: how it starts (open; with `closed`, closed but for those in `holding`), turned by a click. */
export const isShut = (path: string, closed: boolean, holding: ReadonlySet<string>, turned: ReadonlySet<string>) =>
  (closed && !holding.has(path)) !== turned.has(path);

/** The folders a closed tree keeps open on this machine, by its `keep` key (paperboat-ui#359): read. */
export function keptOpen(key: string | undefined): Set<string> | null {
  if (!key) return null;
  try {
    const v = JSON.parse(localStorage.getItem(`pb-tree-open:${key}`) ?? "null");
    return Array.isArray(v) ? new Set(v.filter((p): p is string => typeof p === "string")) : null;
  } catch {
    return null;
  }
}

/** The folders a closed tree keeps open on this machine: written. */
export function keepOpen(key: string | undefined, open: ReadonlySet<string>) {
  if (!key) return;
  try {
    localStorage.setItem(`pb-tree-open:${key}`, JSON.stringify([...open].sort()));
  } catch {
    // no storage (a private window): the folders are kept for this visit only
  }
}

/** A move or rename from `from` to `to`: the turned folders at or under it, moved with it (paperboat-ui#361). The
 *  same set when none were. */
export function movedTurned(turned: ReadonlySet<string>, from: string, to: string): ReadonlySet<string> {
  if (!from || from === to) return turned;
  let changed = false;
  const next = new Set<string>();
  for (const p of turned) {
    if (p === from || p.startsWith(`${from}/`)) {
      next.add(to + p.slice(from.length));
      changed = true;
    } else next.add(p);
  }
  return changed ? next : turned;
}

/** The turned folders the entries no longer hold: gone where the folder that would hold them is listed (its other
 *  entries are there), so a host that lists lazily keeps what it hasn't listed yet. None while there are no entries. */
export function staleTurned(turned: ReadonlySet<string>, entries: readonly { path: string }[]): string[] {
  if (!entries.length) return [];
  const paths = new Set(entries.map((e) => e.path));
  const listed = new Set<string>([""]);
  for (const e of entries) {
    const i = e.path.lastIndexOf("/");
    listed.add(i < 0 ? "" : e.path.slice(0, i));
  }
  return [...turned].filter((p) => {
    if (paths.has(p)) return false;
    const i = p.lastIndexOf("/");
    return listed.has(i < 0 ? "" : p.slice(0, i));
  });
}

/** The rows a tree draws: every entry but those under a shut folder. */
export function visible<T extends FileEntry>(entries: readonly T[], shut: (path: string) => boolean): T[] {
  const out: T[] = [];
  let hiddenBelow: number | null = null;
  for (const entry of entries) {
    if (hiddenBelow !== null && entry.depth > hiddenBelow) continue;
    hiddenBelow = null;
    out.push(entry);
    if (entry.kind === "folder" && shut(entry.path)) hiddenBelow = entry.depth;
  }
  return out;
}

/** How a press chooses rows: a plain press ("one"), Ctrl or Cmd ("toggle"), Shift ("range"). */
export type ChooseHow = "one" | "toggle" | "range";

/**
 * The rows chosen after a press on `path` (paths in the tree's order) and the row the next Shift press runs from.
 * A plain press chooses nothing beyond the row it opens; Ctrl adds or takes away one row, counting the last row
 * pressed as chosen when nothing else is; Shift takes every shown row from the anchor to `path`.
 */
export function choose(
  rows: readonly FileEntry[],
  chosen: readonly string[],
  anchor: string | undefined,
  path: string,
  how: ChooseHow,
): { chosen: string[]; anchor: string } {
  const order = rows.map((r) => r.path);
  const at = order.indexOf(path);
  if (how === "one") return { chosen: [], anchor: path };
  if (how === "toggle") {
    const base = new Set(chosen.length ? chosen : anchor && order.includes(anchor) ? [anchor] : []);
    if (base.has(path)) base.delete(path);
    else base.add(path);
    return { chosen: order.filter((p) => base.has(p)), anchor: path };
  }
  const from = anchor ? order.indexOf(anchor) : -1;
  if (from < 0 || at < 0) return { chosen: [path], anchor: path };
  return { chosen: order.slice(Math.min(from, at), Math.max(from, at) + 1), anchor: anchor! };
}

// Where a dragged file lands (pure, so it is tested without a browser). A row's drop target is the folder
// that holds it: a folder row is its own target, a row inside an expanded folder lands in that folder, a
// root-level row lands at the root. Parents come from the tree's order and depths, not from path syntax
// (hosts name their entries their own way: Modelica classes, files).
import type { ReactNode } from "react";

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
  /** The entry it belongs under (a flow's station, by path): the picker's "By station" view. `null`: it
   *  should have one, but it wasn't found (it shows under the orphans' group). */
  parent?: string | null;
  /** A short warning on the row ("pump-rig 0.1.0 not found"), with the warning icon; never red. */
  warn?: string;
  /** A row that is no file: a line in the host's own list that names none (Malachite's toctree line to no note),
   *  drawn where the line stands. Its name dashed and its icon faint; it is never dragged, takes no file, and a
   *  press (or Enter) opens the host's menu for it (`menu`) instead of opening it. */
  ghost?: boolean;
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

/** The rows a tree draws: every entry but those under a shut folder. */
export function visible(entries: readonly FileEntry[], shut: (path: string) => boolean): FileEntry[] {
  const out: FileEntry[] = [];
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

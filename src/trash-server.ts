/// <reference types="node" />
// Server code, Node only: no UI, never imported by a page (`@paperboatlab/ui/trash-server`). The trash and the disk
// check, written once for Malachite's and Julix's servers (paperboat-ui#205, the hub's Undo history note); Articula's
// C++ server writes the same format. A trashed file or folder sits at `<trash>/<id>/<path>` with `trashed.json`
// `{ path, kind, time, actor }` beside it: in a hub the hub's `.malachite/trash/` whichever app trashed it, in a
// plain folder the app's own (`.julix/trash/`, `.articula/trash/`). Undo and redo in Files hand back the stamp an
// action left (a file's size and time, a folder's entries); a step that no longer fits the disk is refused with a
// reason (`TrashError`), and nothing changes.
import fs from "node:fs";
import path from "node:path";

export type TrashEntry = { id: string; path: string; kind: "file" | "folder"; time: string; actor: string };

/** What an action left behind: a file's size and modification time, a folder's entries. */
export type Stamp = { size: number; mtime: number } | { entries: string[] };

/** Why a step can't run, as `FileOps` in the page reads it: `taken` (something is in the way; try again later),
 *  `missing` (the file isn't there any more), `trash-gone` (deleted forever or emptied), `refused` (not allowed). */
export type TrashReason = "taken" | "missing" | "trash-gone" | "refused";
const STATUS: Record<TrashReason, number> = { taken: 409, missing: 404, "trash-gone": 410, refused: 403 };

export class TrashError extends Error {
  readonly reason: TrashReason;
  /** The HTTP status a server answers with. */
  readonly status: number;
  constructor(message: string, reason: TrashReason) {
    super(message);
    this.reason = reason;
    this.status = STATUS[reason];
  }
}

/** The stamp of what is at `abs` now, or null when nothing is. */
export function stampOf(abs: string): Stamp | null {
  let st: fs.Stats;
  try { st = fs.statSync(abs); } catch { return null; }
  return st.isDirectory() ? { entries: fs.readdirSync(abs).sort() } : { size: st.size, mtime: Math.round(st.mtimeMs) };
}

export function sameStamp(a?: Stamp | null, b?: Stamp | null): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** `rel` inside `root`, or a refusal: never above it. */
function inside(root: string, rel: string) {
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new TrashError(`${rel} is outside the folder`, "refused");
  return abs;
}

/** Moves `from` to `to` inside `root` (folders made), checked first: a file in the way or a file gone refuses with
 *  nothing changed. `changed` says that what moved isn't what `expect` stamped (a move never loses content, so it
 *  still happens). Returns the stamp of what is at `to` now. */
export function moveChecked(root: string, from: string, to: string, expect?: Stamp): { expect: Stamp; changed: boolean } {
  root = path.resolve(root);
  const a = inside(root, from), b = inside(root, to);
  const now = stampOf(a);
  if (!now) throw new TrashError(`${from} isn't there now`, "missing");
  if (fs.existsSync(b)) throw new TrashError(`${to} is there now`, "taken");
  fs.mkdirSync(path.dirname(b), { recursive: true });
  fs.renameSync(a, b);
  return { expect: stampOf(b)!, changed: expect !== undefined && !sameStamp(expect, now) };
}

export type FolderTrashOptions = {
  /** The folder whose files go to the trash (the hub, the workspace). */
  root: string;
  /** The trash folder itself (`<hub>/.malachite/trash`, `<folder>/.julix/trash`). */
  dir: string;
  /** Who trashes: the app's name, or the hub's author. */
  actor?: string;
};

/** One folder's trash. */
export class FolderTrash {
  readonly root: string;
  readonly dir: string;
  actor: string;

  constructor({ root, dir, actor = "" }: FolderTrashOptions) {
    this.root = path.resolve(root);
    this.dir = path.resolve(dir);
    this.actor = actor;
  }

  private entry(id: string) {
    if (!/^[\w-]+$/.test(id)) return null;   // an id is a name, never a path
    const at = path.join(this.dir, id);
    return fs.existsSync(at) ? at : null;
  }

  /** To the trash. `expect`: the stamp the step left; when what is there differs it still goes (nothing is lost
   *  there) and `changed` says so. */
  put(rel: string, { expect, actor, now = new Date() }: { expect?: Stamp; actor?: string; now?: Date } = {}): { id: string; path: string; changed: boolean } {
    const abs = inside(this.root, rel);
    if (abs === this.root) throw new TrashError("the folder itself can't go to the trash", "refused");
    const st = stampOf(abs);
    if (!st) throw new TrashError(`${rel} isn't there now`, "missing");
    const p = path.relative(this.root, abs).split(path.sep).join("/");
    let id = now.toISOString().replace(/[:.]/g, "-");
    while (fs.existsSync(path.join(this.dir, id))) id += "x";
    const dest = path.join(this.dir, id, p);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(abs, dest);
    const kind = "entries" in st ? "folder" : "file";
    fs.writeFileSync(path.join(this.dir, id, "trashed.json"), JSON.stringify({ path: p, kind, time: now.toISOString(), actor: actor ?? this.actor }) + "\n");
    return { id, path: p, changed: expect !== undefined && !sameStamp(expect, st) };
  }

  /** What is in the trash, newest first. An entry from before trashed.json is read from its folders. */
  list(): TrashEntry[] {
    if (!fs.existsSync(this.dir)) return [];
    return fs.readdirSync(this.dir).filter((id) => /^[\w-]+$/.test(id)).flatMap((id): TrashEntry[] => {
      const at = path.join(this.dir, id);
      try {
        const m = JSON.parse(fs.readFileSync(path.join(at, "trashed.json"), "utf8"));
        return [{ id, path: m.path, kind: m.kind, time: m.time, actor: m.actor ?? "" }];
      } catch { /* an older entry, or not one at all */ }
      try {
        let rel = "";
        for (let names = fs.readdirSync(at); names.length === 1 && fs.statSync(path.join(at, rel, names[0])).isDirectory(); ) { rel = rel ? `${rel}/${names[0]}` : names[0]; names = fs.readdirSync(path.join(at, rel)); }
        const names = fs.readdirSync(path.join(at, rel));
        const one = names.length === 1 ? (rel ? `${rel}/${names[0]}` : names[0]) : rel;
        return [{ id, path: one, kind: fs.statSync(path.join(at, one)).isDirectory() ? "folder" : "file", time: fs.statSync(at).mtime.toISOString(), actor: "" }];
      } catch { return []; }
    }).sort((a, b) => b.time.localeCompare(a.time));
  }

  /** Back to `to` (where it was, unless asked elsewhere); if something new has that name, beside it as
   *  "<name> (restored)". Missing folders are made again. Returns its path and stamp. */
  restore(id: string, to?: string): { path: string; expect: Stamp } {
    const at = this.entry(id);
    const t = at ? this.list().find((x) => x.id === id) : undefined;
    if (!at || !t) throw new TrashError(`${this.label(id)} isn't in the trash any more`, "trash-gone");
    let dest = to ?? t.path;
    inside(this.root, dest);
    const ext = path.posix.extname(dest), stem = dest.slice(0, dest.length - ext.length);
    for (let n = 1; fs.existsSync(inside(this.root, dest)); n++) dest = `${stem} (restored${n > 1 ? ` ${n}` : ""})${ext}`;
    const abs = inside(this.root, dest);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.renameSync(path.join(at, t.path), abs);
    fs.rmSync(at, { recursive: true, force: true });
    this.known.set(id, t.path);
    return { path: dest, expect: stampOf(abs)! };
  }

  /** Gone for good: one entry, or (no id) the whole trash. Returns what went. */
  purge(id?: string): TrashEntry[] {
    const all = this.list(), gone = id ? all.filter((x) => x.id === id) : all;
    if (id && !gone.length) throw new TrashError(`${this.label(id)} isn't in the trash any more`, "trash-gone");
    for (const t of gone) { fs.rmSync(path.join(this.dir, t.id), { recursive: true, force: true }); this.known.set(t.id, t.path); }
    return gone;
  }

  /** Clears what was trashed longer than `keepMs` ago (when the server starts). Returns how many went. */
  clear(keepMs: number, now = new Date()): number {
    const old = this.list().filter((t) => now.getTime() - Date.parse(t.time) > keepMs);
    for (const t of old) { fs.rmSync(path.join(this.dir, t.id), { recursive: true, force: true }); this.known.set(t.id, t.path); }
    return old.length;
  }

  // a missing entry named by what it held when its trashed.json is still known, else by its id
  private label(id: string) {
    if (!/^[\w-]+$/.test(id)) return id;
    try { return JSON.parse(fs.readFileSync(path.join(this.dir, id, "trashed.json"), "utf8")).path as string; } catch { return this.known.get(id) ?? id; }
  }

  /** Paths of entries this trash removed, so a later refusal can name them. */
  private known = new Map<string, string>();
}

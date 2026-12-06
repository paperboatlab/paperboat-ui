// Server code, Node only, in plain JavaScript (Node won't strip a package's types, and the apps' servers run without a
// bundle; its types are trash-server.d.ts): no UI, never imported by a page (`@paperboatlab/ui/trash-server`). The trash and the disk
// check, written once for Malachite's and Julix's servers (paperboat-ui#205, the hub's Undo history note); Articula's
// C++ server writes the same format. A trashed file or folder sits at `<trash>/<id>/<path>` with `trashed.json`
// `{ path, kind, time, actor }` beside it: in a hub the hub's `.malachite/trash/` whichever app trashed it, in a
// plain folder the app's own (`.julix/trash/`, `.articula/trash/`). Undo and redo in Files hand back the stamp an
// action left (a file's size and time, a folder's entries); a step that no longer fits the disk is refused with a
// reason (`TrashError`), and nothing changes.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** @typedef {import("./trash-server.d.ts").Stamp} Stamp */
/** @typedef {import("./trash-server.d.ts").TrashEntry} TrashEntry */
/** @typedef {import("./trash-server.d.ts").TrashReason} TrashReason */

/** @type {Record<TrashReason, number>} */
const STATUS = { taken: 409, missing: 404, "trash-gone": 410, refused: 403 };

/** Why a step can't run, with its reason (`taken`, `missing`, `trash-gone`, `refused`) and the HTTP status a server
 *  answers with. */
export class TrashError extends Error {
  /** @param {string} message @param {TrashReason} reason */
  constructor(message, reason) {
    super(message);
    this.reason = reason;
    this.status = STATUS[reason];
  }
}

/** The stamp of what is at `abs` now, or null when nothing is.
 *  @param {string} abs @returns {Stamp | null} */
export function stampOf(abs) {
  let st;
  try { st = fs.statSync(abs); } catch { return null; }
  return st.isDirectory() ? { entries: fs.readdirSync(abs).sort() } : { size: st.size, mtime: Math.round(st.mtimeMs) };
}

/** @param {Stamp | null | undefined} a @param {Stamp | null | undefined} b */
export function sameStamp(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** `rel` inside `root`, or a refusal: never above it. @param {string} root @param {string} rel */
function inside(root, rel) {
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new TrashError(`${rel} is outside the folder`, "refused");
  return abs;
}

/** Moves `from` to `to` inside `root` (folders made), checked first: a file in the way or a file gone refuses with
 *  nothing changed. `changed` says that what moved isn't what `expect` stamped (a move never loses content, so it
 *  still happens). Returns the stamp of what is at `to` now.
 *  @param {string} root @param {string} from @param {string} to @param {Stamp} [expect] */
export function moveChecked(root, from, to, expect) {
  root = path.resolve(root);
  const a = inside(root, from), b = inside(root, to);
  const now = stampOf(a);
  if (!now) throw new TrashError(`${from} isn't there now`, "missing");
  if (fs.existsSync(b)) throw new TrashError(`${to} is there now`, "taken");
  fs.mkdirSync(path.dirname(b), { recursive: true });
  fs.renameSync(a, b);
  return { expect: /** @type {Stamp} */ (stampOf(b)), changed: expect !== undefined && !sameStamp(expect, now) };
}

/** One folder's trash. Keep one per folder: it remembers what it removed, to name it in a later refusal. */
export class FolderTrash {
  /** @param {{ root: string; dir: string; actor?: string }} options */
  constructor({ root, dir, actor = "" }) {
    this.root = path.resolve(root);
    this.dir = path.resolve(dir);
    this.actor = actor;
    /** Paths of entries this trash removed, so a later refusal can name them. @type {Map<string, string>} */
    this.known = new Map();
  }

  /** @param {string} id */
  entry(id) {
    if (!/^[\w-]+$/.test(id)) return null;   // an id is a name, never a path
    const at = path.join(this.dir, id);
    return fs.existsSync(at) ? at : null;
  }

  /** To the trash. `expect`: the stamp the step left; when what is there differs it still goes (nothing is lost
   *  there) and `changed` says so.
   *  @param {string} rel @param {{ expect?: Stamp; actor?: string; now?: Date }} [options] */
  put(rel, { expect, actor, now = new Date() } = {}) {
    const abs = inside(this.root, rel);
    if (abs === this.root) throw new TrashError("the folder itself can't go to the trash", "refused");
    const st = stampOf(abs);
    if (!st) throw new TrashError(`${rel} isn't there now`, "missing");
    const p = path.relative(this.root, abs).split(path.sep).join("/");
    // the time, and a random part: an id is never used twice, so an undo step's id can't reach a later entry
    let id;
    do id = `${now.toISOString().replace(/[:.]/g, "-")}-${randomBytes(3).toString("hex")}`; while (fs.existsSync(path.join(this.dir, id)));
    const dest = path.join(this.dir, id, p);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(abs, dest);
    const kind = "entries" in st ? "folder" : "file";
    fs.writeFileSync(path.join(this.dir, id, "trashed.json"), JSON.stringify({ path: p, kind, time: now.toISOString(), actor: actor ?? this.actor }) + "\n");
    return { id, path: p, changed: expect !== undefined && !sameStamp(expect, st) };
  }

  /** What is in the trash, newest first. An entry from before trashed.json is read from its folders.
   *  @returns {TrashEntry[]} */
  list() {
    if (!fs.existsSync(this.dir)) return [];
    return fs.readdirSync(this.dir).filter((id) => /^[\w-]+$/.test(id)).flatMap((id) => {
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
        return [{ id, path: one, kind: /** @type {"file" | "folder"} */ (fs.statSync(path.join(at, one)).isDirectory() ? "folder" : "file"), time: fs.statSync(at).mtime.toISOString(), actor: "" }];
      } catch { return []; }
    }).sort((a, b) => b.time.localeCompare(a.time));
  }

  /** Back to `to` (where it was, unless asked elsewhere); if something new has that name, beside it as
   *  "<name> (restored)". Missing folders are made again. Returns its path and stamp.
   *  @param {string} id @param {string} [to] */
  restore(id, to) {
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
    return { path: dest, expect: /** @type {Stamp} */ (stampOf(abs)) };
  }

  /** Gone for good: one entry, or (no id) the whole trash. Returns what went. @param {string} [id] */
  purge(id) {
    const all = this.list(), gone = id ? all.filter((x) => x.id === id) : all;
    if (id && !gone.length) throw new TrashError(`${this.label(id)} isn't in the trash any more`, "trash-gone");
    for (const t of gone) { fs.rmSync(path.join(this.dir, t.id), { recursive: true, force: true }); this.known.set(t.id, t.path); }
    return gone;
  }

  /** Clears what was trashed longer than `keepMs` ago (when the server starts). Returns how many went.
   *  @param {number} keepMs @param {Date} [now] */
  clear(keepMs, now = new Date()) {
    const old = this.list().filter((t) => now.getTime() - Date.parse(t.time) > keepMs);
    for (const t of old) { fs.rmSync(path.join(this.dir, t.id), { recursive: true, force: true }); this.known.set(t.id, t.path); }
    return old.length;
  }

  /** A missing entry named by what it held when its trashed.json is still known, else by its id. @param {string} id */
  label(id) {
    if (!/^[\w-]+$/.test(id)) return id;
    try { return String(JSON.parse(fs.readFileSync(path.join(this.dir, id, "trashed.json"), "utf8")).path); } catch { return this.known.get(id) ?? id; }
  }
}

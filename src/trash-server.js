// Server code, Node only, in plain JavaScript (Node won't strip a package's types, and the apps' servers run without a
// bundle; its types are trash-server.d.ts): no UI, never imported by a page (`@paperboatlab/ui/trash-server`). The trash and the disk
// check, written once for Malachite's and Julix's servers (paperboat-ui#205, the hub's Undo history note); Articula's
// C++ server writes the same format. A trashed file or folder sits at `<trash>/<id>/<path>` with `trashed.json`
// `{ path, kind, time, actor, seq }` beside it (`seq`: the order put in, for a tie in the time; optional) (when `<path>` itself starts with a `trashed.json`, the item sits at
// `<trash>/<id>/<stored>` and `trashed.json` says `stored`, so the two never meet): in a hub the hub's `.malachite/trash/` whichever app trashed it, in a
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

/** The system's reasons a step can fail, in plain words. An app's toast shows an error's message as it is, so these
 *  replace "ENOSPC: no space left on device, write"; the error keeps its `code`.
 *  @type {Record<string, string>} */
const PLAIN = {
  ENOSPC: "the disk is full",
  EDQUOT: "the disk quota is used up",
  EROFS: "the disk is read-only",
  EACCES: "permission is denied",
  EPERM: "permission is denied",
  EBUSY: "it is in use",
};

/** `error` saying `what` couldn't be done and why, when the why is one of the system's above.
 *  @param {unknown} error @param {string} what */
function plain(error, what) {
  const why = error instanceof Error ? PLAIN[/** @type {NodeJS.ErrnoException} */ (error).code ?? ""] : undefined;
  if (why) /** @type {Error} */ (error).message = `${what}: ${why}`;
  return error;
}

/** The stamp of what is at `abs` now, or null when nothing is. A symlink is stamped as the link (where it points),
 *  never as what it points to.
 *  @param {string} abs @returns {Stamp | null} */
export function stampOf(abs) {
  let st;
  try {
    st = fs.lstatSync(abs);
  } catch {
    return null;
  }
  if (st.isSymbolicLink()) return { link: fs.readlinkSync(abs) };
  return st.isDirectory() ? { entries: fs.readdirSync(abs).sort() } : { size: st.size, mtime: Math.round(st.mtimeMs) };
}

/** @param {Stamp | null | undefined} a @param {Stamp | null | undefined} b */
export function sameStamp(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Whether anything is at `abs`, a broken symlink included. @param {string} abs */
const present = (abs) => {
  try {
    fs.lstatSync(abs);
    return true;
  } catch {
    return false;
  }
};
/** `p` is `dir` or inside it (a `dir` of `/` holds every absolute path). @param {string} p @param {string} dir */
const under = (p, dir) => p === dir || p.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);

/** A path as the disk holds it: links followed and, on a case-insensitive disk (macOS's, Windows'), each name in the
 *  case it has there, so `.JULIX/trash` is `.julix/trash` and can't slip past a check for the trash. Node's own
 *  `realpathSync` keeps the case it was given. @param {string} p */
const onDisk = (p) => fs.realpathSync.native(p);

/** Where a write at `abs` lands: the real path of its deepest existing parent, with the rest after it (the last part
 *  itself isn't followed: a symlink there is moved as the link). @param {string} abs */
function landing(abs) {
  const rest = [path.basename(abs)];
  for (let dir = path.dirname(abs); ; ) {
    try {
      return path.join(onDisk(dir), ...rest);
    } catch {
      /* not there yet: one up */
    }
    const up = path.dirname(dir);
    if (up === dir) return abs;
    rest.unshift(path.basename(dir));
    dir = up;
  }
}
/** A folder's real path, or where it would land while it doesn't exist. @param {string} dir */
const real = (dir) => {
  try {
    return onDisk(dir);
  } catch {
    return landing(dir);
  }
};

/** `rel` inside `root`, or a refusal: never above it, never out through a symlink, never under `keepOut` (the
 *  trash itself). @param {string} root @param {string} rel @param {readonly string[]} [keepOut] */
function inside(root, rel, keepOut = []) {
  const abs = path.resolve(root, rel),
    at = landing(abs),
    top = real(root);
  if (!under(abs, root) || !under(at, top)) throw new TrashError(`${rel} is outside the folder`, "refused");
  if (keepOut.some((d) => under(at, real(d)))) throw new TrashError(`${rel} is inside the trash`, "refused");
  return abs;
}

/** The same file under two names (a case-insensitive disk sees `A.jl` as `a.jl`). @param {string} a @param {string} b */
function sameFile(a, b) {
  try {
    const x = fs.lstatSync(a),
      y = fs.lstatSync(b);
    return x.ino === y.ino && x.dev === y.dev;
  } catch {
    return false;
  }
}

/** A name and its extension, a double one kept whole ("archive" and ".tar.gz"). @param {string} p */
function splitExt(p) {
  const base = path.posix.basename(p),
    m = /\.tar\.(gz|bz2|xz|zst)$/i.exec(base);
  const ext = m && m.index > 0 ? m[0] : path.posix.extname(base);
  return [p.slice(0, p.length - ext.length), ext];
}

/** Moves `from` to `to` inside `root` (folders made), checked first: a file in the way (a broken symlink too) or a
 *  file gone refuses with nothing changed, as does a folder into itself or a path under `keepOut`. A server's move
 *  route uses `FolderTrash.move`, which always keeps the trash out; call this directly only where there is no trash.
 *  `changed` says that what moved isn't what `expect` stamped (a move never loses content, so it still
 *  happens). Returns the stamp of what is at `to` now.
 *  @param {string} root @param {string} from @param {string} to @param {Stamp} [expect] @param {readonly string[]} [keepOut] */
export function moveChecked(root, from, to, expect, keepOut = []) {
  root = path.resolve(root);
  const a = inside(root, from, keepOut),
    b = inside(root, to, keepOut);
  const now = stampOf(a);
  if (!now) throw new TrashError(`${from} isn't there now`, "missing");
  if (b !== a && under(b, a)) throw new TrashError(`${from} can't go inside itself`, "refused");
  if (present(b) && !sameFile(a, b)) throw new TrashError(`${to} is there now`, "taken");
  try {
    fs.mkdirSync(path.dirname(b), { recursive: true });
    fs.renameSync(a, b);
  } catch (e) {
    throw plain(e, `${from} couldn't be moved`);
  }
  return { expect: /** @type {Stamp} */ (stampOf(b)), changed: expect !== undefined && !sameStamp(expect, now) };
}

/** The order entries are put in within this process: two trashed in the same millisecond (a multi-file Move to trash)
 *  share a time, and the random part of their ids says nothing about which came first (paperboat-ui#212). */
let putCount = 0;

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
    if (!/^[\w-]+$/.test(id)) return null; // an id is a name, never a path
    const at = path.join(this.dir, id);
    return fs.existsSync(at) ? at : null;
  }

  /** A move in the folder for a server's move route (undo in Files included): `moveChecked`, never into or out of
   *  this trash. @param {string} from @param {string} to @param {Stamp} [expect] */
  move(from, to, expect) {
    return moveChecked(this.root, from, to, expect, [this.dir]);
  }

  /** `trashed.json` of an entry, or null. @param {string} at */
  meta(at) {
    try {
      return JSON.parse(fs.readFileSync(path.join(at, "trashed.json"), "utf8"));
    } catch {
      return null;
    }
  }

  /** To the trash. `expect`: the stamp the step left; when what is there differs it still goes (nothing is lost
   *  there) and `changed` says so.
   *  @param {string} rel @param {{ expect?: Stamp; actor?: string; now?: Date }} [options] */
  put(rel, { expect, actor, now = new Date() } = {}) {
    const abs = inside(this.root, rel, [this.dir]);
    if (abs === this.root) throw new TrashError("the folder itself can't go to the trash", "refused");
    if (under(real(this.dir), landing(abs))) throw new TrashError(`${rel} holds the trash`, "refused");
    const st = stampOf(abs);
    if (!st) throw new TrashError(`${rel} isn't there now`, "missing");
    const p = path.relative(this.root, abs).split(path.sep).join("/");
    // a path that starts with trashed.json would meet the entry's own: it sits one folder down, and trashed.json says so
    const stored = p.split("/")[0] === "trashed.json" ? `_/${p}` : undefined;
    // the time, and a random part: an id is never used twice, so an undo step's id can't reach a later entry
    let id;
    do id = `${now.toISOString().replace(/[:.]/g, "-")}-${randomBytes(3).toString("hex")}`;
    while (fs.existsSync(path.join(this.dir, id)));
    const dest = path.join(this.dir, id, stored ?? p);
    const kind = "entries" in st ? "folder" : "file";
    let moved = false;
    try {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.renameSync(abs, dest);
      moved = true;
      fs.writeFileSync(
        path.join(this.dir, id, "trashed.json"),
        JSON.stringify({
          path: p,
          kind,
          time: now.toISOString(),
          actor: actor ?? this.actor,
          seq: ++putCount,
          ...(stored ? { stored } : {}),
        }) + "\n",
      );
    } catch (e) {
      // back where it was, and no entry: one with no word of its place could not be restored (paperboat-ui#455)
      try {
        if (moved) fs.renameSync(dest, abs);
        fs.rmSync(path.join(this.dir, id), { recursive: true, force: true });
      } catch {
        /* it can't go back: the entry keeps it, and is listed by the path it holds */
      }
      throw plain(e, `${p} couldn't go to the trash`);
    }
    return { id, path: p, changed: expect !== undefined && !sameStamp(expect, st) };
  }

  /** What is in the trash, newest first (the same millisecond: the one put last, by `seq`). An entry from before
   *  trashed.json, or whose trashed.json is empty or unreadable (a full disk, before paperboat-ui#455), is read from
   *  its folders.
   *  @returns {TrashEntry[]} */
  list() {
    if (!fs.existsSync(this.dir)) return [];
    return fs
      .readdirSync(this.dir)
      .filter((id) => /^[\w-]+$/.test(id))
      .flatMap((id) => {
        const at = path.join(this.dir, id);
        try {
          const m = JSON.parse(fs.readFileSync(path.join(at, "trashed.json"), "utf8"));
          if (typeof m.path !== "string") throw new Error("no path");
          return [
            {
              id,
              path: m.path,
              kind: m.kind,
              time: m.time,
              actor: m.actor ?? "",
              seq: Number.isFinite(m.seq) ? m.seq : 0,
            },
          ];
        } catch {
          /* an older entry, a damaged one, or not one at all */
        }
        try {
          // what a folder of the entry holds; at its top, not the entry's own trashed.json beside what was trashed
          const held = (/** @type {string} */ sub) => {
            const all = fs.readdirSync(path.join(at, sub));
            return !sub && all.length > 1 ? all.filter((n) => n !== "trashed.json") : all;
          };
          let rel = "",
            names = held(rel);
          // down the single folders, never through a link: it was trashed as the link
          while (names.length === 1 && fs.lstatSync(path.join(at, rel, names[0])).isDirectory()) {
            rel = rel ? `${rel}/${names[0]}` : names[0];
            names = held(rel);
          }
          const one = names.length === 1 ? (rel ? `${rel}/${names[0]}` : names[0]) : rel;
          return [
            {
              id,
              path: one,
              kind: /** @type {"file" | "folder"} */ (
                fs.lstatSync(path.join(at, one)).isDirectory() ? "folder" : "file"
              ),
              time: fs.statSync(at).mtime.toISOString(),
              actor: "",
              seq: 0,
            },
          ];
        } catch {
          return [];
        }
      })
      .sort((a, b) => b.time.localeCompare(a.time) || b.seq - a.seq || b.id.localeCompare(a.id));
  }

  /** Back to `to` (where it was, unless asked elsewhere); if something new has that name, beside it as
   *  "<name> (restored)". Missing folders are made again. Only what was trashed moves: the entry's `trashed.json`
   *  and the folders left empty go after it, anything else in the entry stays. Returns its path and stamp.
   *  @param {string} id @param {string} [to] */
  restore(id, to) {
    const at = this.entry(id);
    const t = at ? this.list().find((x) => x.id === id) : undefined;
    if (!at || !t) throw new TrashError(`${this.label(id)} isn't in the trash any more`, "trash-gone");
    // where the entry says it is: inside the entry, never the entry's own trashed.json (a bad or hand-edited entry)
    const m = this.meta(at),
      item = path.resolve(at, String(m?.stored ?? t.path));
    if (
      typeof t.path !== "string" ||
      path.isAbsolute(t.path) ||
      item === at ||
      !under(item, at) ||
      (m && item === path.join(at, "trashed.json")) ||
      !under(landing(item), real(at))
    )
      throw new TrashError(`${this.label(id)}: its trash entry names a path outside it`, "refused");
    if (!present(item)) throw new TrashError(`${this.label(id)} isn't in the trash any more`, "trash-gone");
    let dest = to ?? t.path;
    inside(this.root, dest, [this.dir]);
    const [stem, ext] = splitExt(dest);
    for (let n = 1; present(inside(this.root, dest, [this.dir])); n++)
      dest = `${stem} (restored${n > 1 ? ` ${n}` : ""})${ext}`;
    const abs = inside(this.root, dest, [this.dir]);
    try {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.renameSync(item, abs);
    } catch (e) {
      throw plain(e, `${t.path} couldn't be restored`);
    }
    fs.rmSync(path.join(at, "trashed.json"), { force: true });
    for (let d = path.dirname(item); under(d, at); d = path.dirname(d)) {
      try {
        fs.rmdirSync(d);
      } catch {
        break;
      }
    }
    this.known.set(id, t.path);
    return { path: dest, expect: /** @type {Stamp} */ (stampOf(abs)) };
  }

  /** Gone for good: one entry, or (no id) the whole trash. Returns what went. @param {string} [id] */
  purge(id) {
    const all = this.list(),
      gone = id ? all.filter((x) => x.id === id) : all;
    if (id && !gone.length) throw new TrashError(`${this.label(id)} isn't in the trash any more`, "trash-gone");
    for (const t of gone) {
      try {
        fs.rmSync(path.join(this.dir, t.id), { recursive: true, force: true });
      } catch (e) {
        throw plain(e, `${t.path} couldn't be deleted`);
      }
      this.known.set(t.id, t.path);
    }
    return gone;
  }

  /** Clears what was trashed longer than `keepMs` ago (when the server starts). Returns how many went.
   *  @param {number} keepMs @param {Date} [now] */
  clear(keepMs, now = new Date()) {
    const old = this.list().filter((t) => now.getTime() - Date.parse(t.time) > keepMs);
    for (const t of old) {
      fs.rmSync(path.join(this.dir, t.id), { recursive: true, force: true });
      this.known.set(t.id, t.path);
    }
    return old.length;
  }

  /** A missing entry named by what it held when its trashed.json is still known, else by its id. @param {string} id */
  label(id) {
    if (!/^[\w-]+$/.test(id)) return id;
    try {
      return String(JSON.parse(fs.readFileSync(path.join(this.dir, id, "trashed.json"), "utf8")).path);
    } catch {
      return this.known.get(id) ?? id;
    }
  }
}

// Server code, Node only, in plain JavaScript (Node won't strip a package's types; they are write-server.d.ts): a file
// saved or read by an app's server (`@paperboatlab/ui/write-server`). The new bytes go into a temporary file beside the
// file, of a random name and made only where nothing is, which then takes its place: a reader never sees half of it,
// and a save that fails (a full disk) leaves the file as it was and nothing beside it. A read-only file is refused, not
// replaced, and one replaced keeps its mode. A link in the file's place is replaced, or with `followLink` stays, its
// file saved. With `within` a save stays in that folder; `checkWithin` and `removeWithin` are the same for what a
// server renames, moves or deletes itself. `readWithin` and `openWithin` read a file of a folder: what is read is the
// file that was opened, and that is one in the folder. A failure says why in plain words and names the file, never the
// temporary one (`WriteError`).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { landing, real, remove, under } from "./trash-server.js";

/** @typedef {import("./write-server.d.ts").WriteReason} WriteReason */

/** The system's reasons a save can fail, in the trash's words (trash-server.js): an app's toast shows an error's message
 *  as it is, so these replace "ENOSPC: no space left on device, write".
 *  @type {Record<string, string>} */
const PLAIN = {
  ENOSPC: "the disk is full",
  EDQUOT: "the disk quota is used up",
  EROFS: "the disk is read-only",
  EACCES: "permission is denied",
  EPERM: "permission is denied",
  EBUSY: "it is in use",
};

/** @type {Record<WriteReason, number>} */
const STATUS = { "read-only": 403, "no-permission": 403, "disk-full": 507, link: 403, "too-large": 413, failed: 500 };
/** @type {Record<string, WriteReason>} */
const REASON = {
  ENOSPC: "disk-full",
  EDQUOT: "disk-full",
  EROFS: "no-permission",
  EACCES: "no-permission",
  EPERM: "no-permission",
};

/** Why a file wasn't saved, with its reason and the HTTP status a server answers with; a system error keeps its `code`. */
export class WriteError extends Error {
  /** @param {string} message @param {WriteReason} reason @param {string} [code] */
  constructor(message, reason, code) {
    super(message);
    this.reason = reason;
    this.status = STATUS[reason];
    if (code) this.code = code;
  }
}

/** `error` as a save's (or `did`'s): the system's own (it names the call that failed) in plain words; anything else, as
 *  a `check`'s refusal, as it is.
 *  @param {unknown} error @param {string} file */
function failed(error, file, did = "saved") {
  const { code, syscall, message } = /** @type {NodeJS.ErrnoException} */ (error);
  if (!code || !syscall) return error;
  // "ENAMETOOLONG: name too long, open '…'": the words, without the path
  const why = PLAIN[code] ?? message.replace(/^\w+: /, "").split(",")[0];
  return new WriteError(`${path.basename(file)} couldn't be ${did}: ${why}`, REASON[code] ?? "failed", code);
}

/** Why a file wasn't read: one that isn't there is the caller's 404. @param {unknown} error @param {string} file */
function unread(error, file) {
  const e = failed(error, file, "read");
  if (e instanceof WriteError && (e.code === "ENOENT" || e.code === "ENOTDIR")) e.status = 404;
  return e;
}

/** `abs` as a message names it: from `root` when it is in it, else whole. @param {string} root @param {string} abs */
const named = (root, abs) =>
  under(abs, root) && abs !== root ? path.relative(root, abs).split(path.sep).join("/") : abs;

/** Whether the way to `dir` stops at a link to nothing: where that leads can't be told. @param {string} dir */
function leadsNowhere(dir) {
  for (let d = dir; !fs.existsSync(d) && path.dirname(d) !== d; d = path.dirname(d)) {
    try {
      if (fs.lstatSync(d).isSymbolicLink()) return true;
    } catch {
      /* not there: one up */
    }
  }
  return false;
}

/** Refuses (`WriteError`) `at` when the folder that holds it really lies outside `within`. `at` itself isn't followed: a
 *  link there is renamed or removed as the link. Ask right before the step: the disk can change at any time.
 *  @param {string} within @param {string} at */
export function checkWithin(within, at) {
  const root = path.resolve(within),
    abs = path.resolve(at);
  if (!under(landing(abs), real(root)) || leadsNowhere(path.dirname(abs)))
    throw new WriteError(`${named(root, abs)} is outside the folder`, "link");
}

/** Removes what is at `at` (a file, or a folder and all in it) inside `within`, never through a link: a link in its
 *  place is taken away itself, what it points to stays. Refused as `checkWithin` refuses; nothing there is nothing to do.
 *  @param {string} within @param {string} at */
export function removeWithin(within, at) {
  checkWithin(within, at);
  const base = real(path.resolve(within)),
    abs = landing(path.resolve(at));
  if (abs === base) throw new WriteError(`${at} is the folder itself`, "failed");
  try {
    fs.lstatSync(abs);
    remove(base, abs);
  } catch (e) {
    const { code } = /** @type {NodeJS.ErrnoException} */ (e);
    if (code === "ENOENT" || code === "ENOTDIR") return checkWithin(within, at); // gone, or changed meanwhile
    throw failed(e, at, "deleted");
  }
}

/** Refuses a file a save may not replace: one with no write permission at all (to the administrator too), or that this
 *  user may not write (another's, or on a read-only disk). Returns its mode; undefined when no file is there.
 *  @param {string} file */
export function checkWritable(file) {
  return writable(file, file);
}

/** `checkWritable` of the file at `at`, refused by the name it is saved under. @param {string} at @param {string} file */
function writable(at, file) {
  try {
    const st = fs.statSync(at, { throwIfNoEntry: false });
    if (!st?.isFile()) return undefined;
    if (!(st.mode & 0o222)) throw new WriteError(`${path.basename(file)} is read-only`, "read-only");
    fs.accessSync(at, fs.constants.W_OK);
    return st.mode & 0o7777;
  } catch (e) {
    throw failed(e, file);
  }
}

/** The file a save through `file` writes: the one the link there points to, else `file` itself. A link to no file, or
 *  to one outside `within`, is refused.
 *  @param {string} file @param {string} [within] */
function pointed(file, within) {
  const name = path.basename(file);
  const no = (/** @type {string} */ why) => new WriteError(`${name} is a link ${why}`, "link");
  try {
    if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) return file;
    const to = fs.realpathSync.native(file);
    if (within !== undefined && !under(to, fs.realpathSync.native(within))) throw no("that leads out of the folder");
    if (!fs.statSync(to).isFile()) throw no("to something that isn't a file");
    return to;
  } catch (e) {
    const { code } = /** @type {NodeJS.ErrnoException} */ (e);
    if (code === "ENOENT" || code === "ELOOP") throw no("to a file that isn't there");
    throw failed(e, file);
  }
}

/** Removes what a failed save made, when the disk lets it. @param {string} made */
function takeBack(made) {
  try {
    fs.rmSync(made, { force: true });
  } catch {
    /* a folder that takes no change: the save's own error says so */
  }
}

/** Saves `data` as `file`, its folders made. A link in the file's place is replaced, never written through; with
 *  `followLink` it stays and the file it points to is saved. With `within`, a file whose folder really lies outside it
 *  is refused (`checkWithin`).
 *  @param {string} file @param {string | Uint8Array} data
 *  @param {{ mode?: number; check?: () => void; followLink?: boolean; within?: string }} [options] */
export function writeWhole(file, data, { mode, check, followLink, within } = {}) {
  const stays = () => {
    if (within !== undefined) checkWithin(within, file);
  };
  stays();
  const to = followLink ? pointed(file, within) : file;
  const kept = writable(to, file);
  const tmp = `${to}.${crypto.randomBytes(8).toString("hex")}.tmp`;
  let made = false;
  try {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    const fd = fs.openSync(tmp, "wx", mode ?? kept); // what is at a name already is left as it is
    made = true;
    try {
      fs.writeFileSync(fd, data);
      if (mode === undefined && kept !== undefined)
        try {
          fs.fchmodSync(fd, kept); // what the umask and the write took
        } catch {
          /* a disk without modes */
        }
    } finally {
      fs.closeSync(fd);
    }
    check?.();
    stays(); // the folder as it is now
    // the link as it is now: one made, removed or pointed elsewhere since stops the save
    if (followLink && pointed(file, within) !== to)
      throw new WriteError(`${path.basename(file)} changed while it was being saved`, "link");
    fs.renameSync(tmp, to);
  } catch (e) {
    if (made) takeBack(tmp);
    throw failed(e, file);
  }
}

/** Saves `data` as a new `file`, its folders made: never over one that is there (`code` "EEXIST"); one cut off half way
 *  doesn't stay. With `within`, as `writeWhole`.
 *  @param {string} file @param {string | Uint8Array} data @param {{ within?: string }} [options] */
export function writeNew(file, data, { within } = {}) {
  const stays = () => {
    if (within !== undefined) checkWithin(within, file);
  };
  let fd;
  try {
    stays();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    stays(); // again, right before the file is made
    fd = fs.openSync(file, "wx");
  } catch (e) {
    throw failed(e, file); // nothing was made
  }
  try {
    try {
      fs.writeFileSync(fd, data);
    } finally {
      fs.closeSync(fd);
    }
  } catch (e) {
    takeBack(file);
    throw failed(e, file);
  }
}

/** Saves what `source` streams as a new `file`, its folders made: whole or not at all, and never over one that is there
 *  (`code` "EEXIST"), one made meanwhile included. It is written beside its place and then given its name. A source that
 *  fails (a request cut off) leaves nothing. One of more than `limit` bytes is refused ("too-large"), read to its end
 *  so that the answer reaches who sends it. With `within`, as `writeWhole`.
 *  @param {string} file @param {AsyncIterable<Uint8Array>} source
 *  @param {{ within?: string; limit?: number }} [options] */
export async function writeNewFrom(file, source, { within, limit = Infinity } = {}) {
  const stays = () => {
    if (within !== undefined) checkWithin(within, file);
  };
  const tmp = `${file}.${crypto.randomBytes(8).toString("hex")}.tmp`;
  let made = false,
    size = 0;
  try {
    stays();
    // said before a byte is read: `claim` is what keeps it
    if (fs.lstatSync(file, { throwIfNoEntry: false }))
      throw Object.assign(new Error("EEXIST: file already exists"), { code: "EEXIST", syscall: "open" });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    stays(); // again, right before the file is made
    const to = await fs.promises.open(tmp, "wx");
    made = true;
    try {
      for await (const bytes of source) {
        size += bytes.length;
        if (size <= limit) await to.writeFile(bytes);
      }
    } finally {
      await to.close();
    }
    if (size > limit) throw new WriteError(`${path.basename(file)} is larger than the limit`, "too-large");
    stays(); // the folder as it is now
    claim(tmp, file);
  } catch (e) {
    if (made) takeBack(tmp);
    throw failed(e, file);
  }
}

/** Gives the whole file `tmp` the name `file`, never one that is there. @param {string} tmp @param {string} file */
function claim(tmp, file) {
  try {
    fs.linkSync(tmp, file); // fails where a name is, also one the disk takes for it (another case on a Mac)
  } catch (e) {
    if (/** @type {NodeJS.ErrnoException} */ (e).code === "EEXIST") throw e;
    // a disk with no hard links (exFAT, some network shares): the name is made first, only where nothing is, and the
    // whole file then takes its place
    fs.closeSync(fs.openSync(file, "wx"));
    try {
      fs.renameSync(tmp, file);
    } catch (again) {
      takeBack(file);
      throw again;
    }
    return;
  }
  takeBack(tmp);
}

const { O_RDONLY, O_DIRECTORY = 0, O_NOFOLLOW = 0, O_NONBLOCK = 0 } = fs.constants;
/** To read a file, never through a link in its place, nor waiting for one that is no file (a pipe). */
const READ = O_RDONLY | O_NOFOLLOW | O_NONBLOCK;

/** Where the open file `fd` is, as the system has it, whatever is at its name by now (one replaced or deleted since: where
 *  it was); undefined where it doesn't say (macOS). @param {number} fd */
function placeOf(fd) {
  const gone = " (deleted)";
  try {
    const at = fs.readlinkSync(`/proc/self/fd/${fd}`);
    return at.endsWith(gone) && fs.fstatSync(fd).nlink === 0 ? at.slice(0, -gone.length) : at;
  } catch {
    return undefined;
  }
}

/** Opens `to`, a real path in the real folder `root`, by going down from `root` a folder at a time: each is opened where
 *  the last one led, never through a link, and gone into only as that same folder. The process's working folder moves with
 *  it and is put back before other code runs (a relative path given to an async call may be looked up in between; a
 *  worker thread can't move it, and is refused). Undefined when the way changed meanwhile.
 *  @param {string} root @param {string} to */
function openFrom(root, to) {
  const back = process.cwd(),
    names = path.relative(root, to).split(path.sep),
    file = /** @type {string} */ (names.pop());
  try {
    process.chdir(root);
    for (const name of names) {
      const folder = fs.openSync(name, O_RDONLY | O_DIRECTORY | O_NOFOLLOW);
      try {
        process.chdir(name);
        const is = fs.fstatSync(folder, { bigint: true }),
          here = fs.statSync(".", { bigint: true });
        if (is.dev !== here.dev || is.ino !== here.ino) return undefined;
      } finally {
        fs.closeSync(folder);
      }
    }
    return fs.openSync(file, READ);
  } finally {
    process.chdir(back);
  }
}

/** Opens a file in `within` to read it; the caller closes it. A link is followed when it stays in the folder. Refused
 *  (`WriteError`): a file that lies outside it, also one that does so only while it is opened, and what is no file.
 *  `check` gets where the opened file is in the folder, and what it throws refuses it.
 *  @param {string} within @param {string} file @param {import("./write-server.d.ts").ReadOptions} [options]
 *  @returns {number} */
export function openWithin(within, file, { check } = {}) {
  const top = path.resolve(within),
    abs = path.resolve(file),
    name = named(top, abs);
  const outside = () => new WriteError(`${name} is outside the folder`, "link");
  /** @type {number | undefined} */
  let fd;
  try {
    const root = fs.realpathSync.native(top),
      to = fs.realpathSync.native(abs);
    if (!under(to, root)) throw outside();
    if (!fs.lstatSync(to).isFile()) throw new WriteError(`${name} isn't a file`, "failed");
    fd = fs.openSync(to, READ);
    let at = process.platform === "win32" ? to : placeOf(fd);
    if (at === undefined) {
      fs.closeSync(fd);
      fd = undefined;
      fd = openFrom(root, to);
      at = to;
    }
    if (fd === undefined || !under(at, root)) throw outside();
    if (!fs.fstatSync(fd).isFile()) throw new WriteError(`${name} isn't a file`, "failed");
    check?.(path.relative(root, at).split(path.sep).join("/"));
    return fd;
  } catch (e) {
    if (fd !== undefined) fs.closeSync(fd);
    // a link where the file was: it changed since it was looked at
    throw /** @type {NodeJS.ErrnoException} */ (e).code === "ELOOP" ? outside() : unread(e, file);
  }
}

/** The bytes of a file in `within`, opened as `openWithin` opens it. @param {string} within @param {string} file
 *  @param {import("./write-server.d.ts").ReadOptions} [options] */
export function readWithin(within, file, options) {
  const fd = openWithin(within, file, options);
  try {
    return fs.readFileSync(fd);
  } catch (e) {
    throw unread(e, file);
  } finally {
    fs.closeSync(fd);
  }
}

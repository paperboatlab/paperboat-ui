// Server code, Node only, in plain JavaScript (Node won't strip a package's types; they are write-server.d.ts): a file
// saved by an app's server (`@paperboatlab/ui/write-server`). The new bytes go into a temporary file beside the file,
// which then takes its place, so a reader never sees half of it, and a save that fails (a full disk) leaves the file as
// it was and nothing beside it. A read-only file is refused, not replaced, and one replaced keeps its mode. A link in
// the file's place is replaced, or with `followLink` stays, its file saved. A failure says why in plain words and names
// the file, never the temporary one (`WriteError`).
import fs from "node:fs";
import path from "node:path";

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
const STATUS = { "read-only": 403, "no-permission": 403, "disk-full": 507, link: 403, failed: 500 };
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

/** `error` as a save's: the system's own (it names the call that failed) in plain words; anything else, as a `check`'s
 *  refusal, as it is.
 *  @param {unknown} error @param {string} file */
function failed(error, file) {
  const { code, syscall, message } = /** @type {NodeJS.ErrnoException} */ (error);
  if (!code || !syscall) return error;
  // "ENAMETOOLONG: name too long, open '…'": the words, without the path
  const why = PLAIN[code] ?? message.replace(/^\w+: /, "").split(",")[0];
  return new WriteError(`${path.basename(file)} couldn't be saved: ${why}`, REASON[code] ?? "failed", code);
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
    if (within !== undefined) {
      const rel = path.relative(fs.realpathSync.native(within), to);
      if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel))
        throw no("that leads out of the folder");
    }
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
 *  `followLink` it stays and the file it points to is saved.
 *  @param {string} file @param {string | Uint8Array} data
 *  @param {{ mode?: number; check?: () => void; followLink?: boolean; within?: string }} [options] */
export function writeWhole(file, data, { mode, check, followLink, within } = {}) {
  const to = followLink ? pointed(file, within) : file;
  const kept = writable(to, file);
  const tmp = `${to}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.rmSync(tmp, { force: true }); // a link left at the temporary name goes, never written through
    fs.writeFileSync(tmp, data, { flag: "wx", mode: mode ?? kept });
    if (mode === undefined && kept !== undefined)
      try {
        fs.chmodSync(tmp, kept); // what the umask took
      } catch {
        /* a disk without modes */
      }
    check?.();
    // the link as it is now: one made, removed or pointed elsewhere since stops the save
    if (followLink && pointed(file, within) !== to)
      throw new WriteError(`${path.basename(file)} changed while it was being saved`, "link");
    fs.renameSync(tmp, to);
  } catch (e) {
    takeBack(tmp);
    throw failed(e, file);
  }
}

/** Saves `data` as a new `file`, its folders made: never over one that is there (`code` "EEXIST"); one cut off half way
 *  doesn't stay. @param {string} file @param {string | Uint8Array} data */
export function writeNew(file, data) {
  let fd;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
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

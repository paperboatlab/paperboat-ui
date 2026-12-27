// Server code, Node only, in plain JavaScript (Node won't strip a package's types, and the apps' servers run without a
// bundle; its types are boards-server.d.ts): no UI, never imported by a page (`@paperboatlab/ui/boards-server`). A
// folder's Boards on disk, moved here from Julix (paperboat-ui#378): each Board in `<file>.toml` of the folder the app
// keeps them in, and what a pinned card keeps beside it in `<file>/<card id>.json`. The files are the record and can be
// edited by hand: a file that isn't a Board is reported and left exactly as it is, never written over. What a card
// holds, and what a pin keeps, is the app's (`files`, from boardFile.js, and `readPin`).
// A write is gathered: the Board changes often while it is arranged (a card dragged, resized), so `put` keeps the
// newest and writes it once, a short time after the first of a burst; every other call writes what is waiting first.
// A write that fails (the folder can't be written) is kept and tried again, sooner and then less often, and `onWrite`
// says so (and says when it is written after all): the Board the server holds is the one the page sees.
// Two pages on one folder: each Board has a revision (`revOf`, a hash of its content), and a change names the one it
// was made on; a change made on an older one is refused (`BoardChanged`, a 409 with the Board as it is now), and the
// page makes it again on that, so neither page writes over the other's change. A Board removed (or renamed away) here
// stays gone: a change made on it is refused, and so is one sent as made on no Board, unless the page says it makes a
// new Board there (`fresh`: New board, a drop on it, Undo of a removal).
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { BoardInvalid, boardFile, isBoardFile, TomlError } from "./board/boardFile.js";
import { under } from "./trash-server.js";
import { checkWithin, checkWritable, readWithin, removeWithin, WriteError, writeWhole } from "./write-server.js";

/** How long a write waits for the rest of a burst of changes. */
const GATHER_MS = 150;
/** A failed write is tried again after this, then twice as long each time, up to `RETRY_MAX_MS`. */
const RETRY_MS = 1000;
const RETRY_MAX_MS = 10_000;
const EXT = ".toml";

const STATUS = {
  name: 400,
  invalid: 400,
  unknown: 404,
  file: 409,
  changed: 409,
  "pin-unknown": 404,
  "pin-invalid": 400,
};

/** Why the Boards refuse something: its reason, and the HTTP status a server answers with. */
export class BoardError extends Error {
  constructor(message, reason, status = STATUS[reason]) {
    super(message);
    this.reason = reason;
    this.status = status;
  }
}

/** A change made on a revision of the Board that isn't the one now (another page's, or the file edited): a 409 that
 *  carries the Board as it is now and its revision (null: there is none). */
export class BoardChanged extends BoardError {
  constructor(file, board, rev) {
    super(`${file} changed since this page read it`, "changed");
    this.board = board;
    this.rev = rev;
  }
}

const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const why = (e) => (e instanceof TomlError || e instanceof BoardInvalid ? e.message : `can't be read: ${e.message}`);
const gone = (file) => new BoardError(`No Board called ${file}`, "unknown");
const noPin = (e, status) => new BoardError(`That isn't a pinned card's copy: ${why(e)}`, "pin-invalid", status);

export class Boards {
  /** What `put` has taken and not yet written, by file. */
  pending = new Map();
  timer = undefined;
  /** The Boards whose last write failed, and why. */
  failing = new Map();
  /** The Boards removed or renamed away while the server runs: a change on no Board there is a new one only when said. */
  removed = new Set();
  tries = 0;
  onWrite = undefined;

  constructor(dir, { files, readPin, app, gather, retry, scratch, within, closed, tells }) {
    this.dir = dir;
    this.files = files;
    this.readPin = readPin;
    this.app = app;
    this.gather = gather ?? GATHER_MS;
    this.retry = retry ?? RETRY_MS;
    this.scratch = !!scratch;
    this.within = within;
    this.closed = closed;
    this.tells = tells ?? ((why) => why);
  }

  /** A Board's revision: a hash of the file written for it; "" for no Board. */
  revOf(board) {
    return board ? createHash("sha256").update(this.files.writeBoard(board)).digest("hex").slice(0, 16) : "";
  }

  /** The Board the server holds for `file` now: what waits to be written, else its file's (null: none). A 409 when the
   *  file isn't a Board. */
  current(file) {
    const waiting = this.pending.get(file);
    if (waiting) return waiting;
    if (!fs.existsSync(this.path(file))) return null;
    return this.load(file);
  }

  /** The path of a Board's file; a 400 when `file` can't be a file's name here. */
  path(file, ext = EXT) {
    if (!isBoardFile(file)) throw new BoardError(`${file} can't be the name of a Board's file`, "name");
    return path.join(this.dir, file + ext);
  }

  /** The Board in a file: 404 when there is none, 409 when the file isn't a Board (it is left as it is). */
  load(file) {
    let text;
    try {
      text = this.text(this.path(file));
    } catch (e) {
      if (e.code === "ENOENT") throw gone(file);
      throw e;
    }
    try {
      return this.files.parseBoard(text);
    } catch (e) {
      throw new BoardError(`${file}.toml isn't a Board file (${why(e)}); ${this.app} leaves it as it is`, "file");
    }
  }

  /** Every Board, by file name, with its revision, and every file that is none (and why). What is waiting to be
   *  written goes first; a Board that can't be written now is listed as the server holds it, and in `failing`. */
  list() {
    this.flush();
    const out = { boards: [], bad: [], dir: this.closed ?? this.dir, scratch: this.scratch };
    let names = [];
    try {
      names = fs
        .readdirSync(this.dir, { withFileTypes: true })
        .flatMap((d) =>
          ((d.isFile() && !this.closed) ||
            ((d.isFile() || d.isSymbolicLink()) && this.fileInside(path.join(this.dir, d.name)))) &&
          d.name.endsWith(EXT)
            ? [d.name.slice(0, -EXT.length)]
            : [],
        );
    } catch {
      // no boards folder yet
    }
    for (const file of this.pending.keys()) if (!names.includes(file)) names.push(file);
    for (const file of names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
      try {
        if (!isBoardFile(file)) throw new BoardInvalid("the file's name can't be a Board's");
        const board = this.pending.get(file) ?? this.files.parseBoard(this.text(path.join(this.dir, file + EXT)));
        out.boards.push({ file, board, rev: this.revOf(board) });
      } catch (e) {
        out.bad.push({ file, error: this.tells(why(e)) });
      }
    }
    if (this.failing.size) out.failing = [...this.failing].map(([file, error]) => ({ file, error }));
    return out;
  }

  /** Whether `p` is a file where it may be saved: no link, at it or above it, leads out of the folder. */
  fileInside(p) {
    try {
      const to = fs.realpathSync(p);
      return (!this.within || under(to, fs.realpathSync(this.within))) && fs.statSync(to).isFile();
    } catch {
      return false; // to nothing
    }
  }

  /** A file's text. In a shared hub it is read beneath the folder, as it is written: what a link leads to outside it
   *  reads as no file. */
  text(p) {
    if (!this.closed || !this.within) return fs.readFileSync(p, "utf8");
    const none = () => Object.assign(new Error(`${p}: not a file of the folder`), { code: "ENOENT" });
    if (!this.fileInside(p)) throw none();
    try {
      return readWithin(this.within, p).toString("utf8");
    } catch (e) {
      throw e instanceof WriteError && (e.reason === "link" || e.status === 404) ? none() : e;
    }
  }

  /** One Board, as the server holds it (what is waiting to be written goes first). */
  read(file) {
    this.flush();
    const board = this.pending.get(file) ?? this.load(file);
    return { file, board, rev: this.revOf(board) };
  }

  /** `value` as a Board; a 400 saying why it is none. */
  asBoard(value) {
    try {
      return this.files.readBoard(value);
    } catch (e) {
      throw new BoardError(`That isn't a Board: ${why(e)}`, "invalid");
    }
  }

  /** Takes the Board `value` as the content of `file` (a new file when there is none), and writes it in a moment. A 400
   *  when `value` isn't a Board, a 409 when the file is there and isn't one: it is left as it is. `base`: the revision
   *  the change was made on (null: made on no Board, a new one); a 409 `BoardChanged` when the Board is at another one
   *  now, or when it was removed and the change isn't `fresh` (a page that missed the removal). Left out, the Board is
   *  taken whatever it is now. Returns the Board as it will be kept, and its revision. */
  put(file, value, base, fresh = false) {
    this.path(file);
    const board = this.asBoard(value);
    const now = this.current(file); // a file that isn't a Board isn't written over
    if (base !== undefined && ((base ?? "") !== this.revOf(now) || (!now && !fresh && this.removed.has(file))))
      throw new BoardChanged(file, now, this.revOf(now) || null);
    this.removed.delete(file);
    this.pending.set(file, board);
    this.timer ??= setTimeout(() => this.flush(), this.gather).unref();
    return { file, board, rev: this.revOf(board) };
  }

  /** Writes what `put` is holding, now. One that fails is kept, and tried again in a while. */
  flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    const waiting = this.pending;
    this.pending = new Map();
    for (const [file, board] of waiting) {
      try {
        this.write(file, board);
        if (this.failing.delete(file)) this.onWrite?.(file, board.name, null);
      } catch (e) {
        const error = this.tells(e.message);
        this.pending.set(file, board);
        if (this.failing.get(file) !== error) {
          console.error(`${this.app.toLowerCase()}: Board ${file}: ${error}`);
          this.onWrite?.(file, board.name, error);
        }
        this.failing.set(file, error);
      }
    }
    if (!this.failing.size) this.tries = 0;
    else if (this.pending.size) {
      const wait = Math.min(RETRY_MAX_MS, this.retry * 2 ** this.tries++);
      this.timer = setTimeout(() => this.flush(), wait).unref();
    }
  }

  /** A file written whole: a reader never sees half of it, and a read-only one is refused. */
  write(file, board) {
    this.save(this.path(file), this.files.writeBoard(board));
  }

  /** A link stays a link: its file is saved. */
  save(p, text) {
    writeWhole(p, text, { followLink: true, within: this.within });
  }

  /** Refuses a rename or a removal of `p` that would not stay in the folder. */
  stays(p) {
    if (this.within) checkWithin(this.within, p);
  }

  move(from, to) {
    this.stays(from);
    this.stays(to);
    fs.renameSync(from, to);
  }

  /** A file, or a card data folder with all in it, gone. */
  unlink(p) {
    if (this.within) removeWithin(this.within, p);
    else fs.rmSync(p, { recursive: true, force: true });
  }

  /** The Board renamed: its file takes the name the new one makes (`-2`, `-3`… when that is taken), its pinned data
   *  goes with it. The file stays when the name makes the same one. Returns the file and Board as they are now. */
  rename(file, name) {
    this.flush();
    const board = this.pending.get(file) ?? this.load(file);
    const renamed = this.asBoard({ ...board, name });
    checkWritable(this.path(file)); // a read-only Board isn't written under another name, its file removed
    const base = boardFile(renamed.name);
    let next = base;
    for (let n = 2; next !== file && fs.existsSync(this.path(next)); n++) next = `${base}-${n}`;
    // a linked Board is written through its link, which then takes the new name
    const link = next !== file && fs.lstatSync(this.path(file), { throwIfNoEntry: false })?.isSymbolicLink();
    this.write(link ? file : next, renamed);
    if (link) this.move(this.path(file), this.path(next));
    this.pending.delete(file);
    if (this.failing.delete(file)) this.onWrite?.(file, renamed.name, null);
    if (next !== file) {
      this.removed.add(file);
      this.removed.delete(next);
      const pinned = this.path(file, ""),
        there = this.path(next, "");
      if (isDir(pinned) && !fs.existsSync(there)) this.move(pinned, there);
      if (!link) this.unlink(this.path(file));
    }
    return { file: next, board: renamed, rev: this.revOf(renamed) };
  }

  /** The Board and its pinned data gone (404 when there is none). */
  remove(file) {
    const p = this.path(file);
    const there = !!fs.lstatSync(p, { throwIfNoEntry: false });
    // the file first: a removal refused keeps what waits to be written
    if (there) {
      this.stays(p);
      fs.unlinkSync(p);
    }
    const waiting = this.pending.delete(file);
    this.failing.delete(file);
    this.removed.add(file);
    if (there) this.unlink(this.path(file, ""));
    else if (!waiting) throw gone(file); // else never written
  }

  /** Where a pinned card's data is: its own file, whatever the card's id holds. */
  pin(file, id) {
    return path.join(this.path(file, ""), `${encodeURIComponent(id)}.json`);
  }

  /** A pinned card's data (what it keeps of its run), or undefined when there is none. */
  pinned(file, id) {
    try {
      return JSON.parse(this.text(this.pin(file, id)));
    } catch {
      return undefined;
    }
  }

  /** A pinned card's data, as the page shows it: a 404 when there is none (never pinned, or its file is gone), a 409
   *  when its file isn't a card's data (it is left as it is). */
  pinOf(file, id) {
    const p = this.pin(file, id);
    let text;
    try {
      text = this.text(p);
    } catch {
      throw new BoardError(`No pinned copy for ${id}`, "pin-unknown");
    }
    try {
      return this.readPin(JSON.parse(text));
    } catch (e) {
      throw noPin(e, 409);
    }
  }

  /** Keeps what the page sends as a card's pinned data (Undo, a split carrying a pin, a variable pinned); a 400 when
   *  it isn't a card's. */
  putPin(file, id, value) {
    let pin;
    try {
      pin = this.readPin(value);
    } catch (e) {
      throw noPin(e, 400);
    }
    this.keepPinned(file, id, pin);
    return pin;
  }

  /** Keeps `data` as a card's pinned data (`undefined`: forgets it). */
  keepPinned(file, id, data) {
    const p = this.pin(file, id);
    if (data === undefined) return this.unlink(p);
    this.save(p, JSON.stringify(data));
  }

  /** Calls `changed` with the file names of the Boards whose file changed on disk (written, edited, removed, by anyone,
   *  this server's own writes too), or what a card of theirs keeps, a moment after a burst. `floor`: the folder that is
   *  always there, which the watch falls back to while the Boards' folder isn't (and finds it when it comes). */
  watch(floor, changed) {
    let w;
    let at = "";
    let queue = new Set();
    let timer;
    /** The watch on the folder of what each Board's cards keep, by the Board's file. */
    const cards = new Map();
    const note = (file) => {
      queue.add(file);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const files = [...queue].sort();
        queue = new Set();
        changed(files);
      }, 120);
    };
    /** Watches `<file>/` while it is a folder; whether it is one, or was. */
    const inside = (file) => {
      const was = cards.get(file);
      was?.close();
      cards.delete(file);
      const d = path.join(this.dir, file);
      if (!isDir(d)) return !!was;
      try {
        const c = fs.watch(d, () => note(file));
        c.on("error", () => {});
        cards.set(file, c);
      } catch {
        /* as below */
      }
      return true;
    };
    const arm = () => {
      w?.close();
      w = undefined;
      for (const file of [...cards.keys()]) inside(file);
      let d = this.dir;
      while (!isDir(d) && d !== floor && path.dirname(d) !== d) d = path.dirname(d);
      at = d;
      try {
        w = fs.watch(d, (_ev, f) => {
          if (!f) return;
          const name = f.toString();
          if (at === this.dir) {
            if (inside(name)) note(name);
            else if (name.endsWith(EXT)) note(name.slice(0, -EXT.length));
            if (!isDir(this.dir)) arm(); // the folder itself went
          } else if (name === path.relative(at, this.dir).split(path.sep)[0]) {
            arm(); // a folder on the way came or went
            if (at === this.dir)
              for (const f of fs.readdirSync(this.dir)) if (f.endsWith(EXT)) note(f.slice(0, -EXT.length));
          }
        });
        w.on("error", () => {});
        if (at === this.dir)
          for (const d of fs.readdirSync(at, { withFileTypes: true })) if (!d.isFile()) inside(d.name);
      } catch {
        /* out of watches, or gone already: no events, the page still reads on demand */
      }
    };
    arm();
    return {
      close: () => {
        clearTimeout(timer);
        w?.close();
        for (const c of cards.values()) c.close();
        cards.clear();
      },
    };
  }

  /** Writes what is waiting, for good (the folder closes). */
  close() {
    this.flush();
    clearTimeout(this.timer);
    this.timer = undefined;
    this.onWrite = undefined;
  }
}

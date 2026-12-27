// The types of boards-server.js (`@paperboatlab/ui/boards-server`): server code, Node only, in plain JavaScript.
import type { BoardFile, BoardFiles, BoardList, KeptBoard, KeptCard } from "./board/boardFile.js";

/** Why the Boards refuse something: `name` (it can't be a Board's file's name), `invalid` (what was sent is no Board),
 *  `unknown` (no Board there), `file` (the file isn't a Board: it is left as it is), `changed` (`BoardChanged`),
 *  `pin-unknown` (the card has no pinned copy), `pin-invalid` (what was sent, or its file, is no pinned copy). */
export type BoardReason = "name" | "invalid" | "unknown" | "file" | "changed" | "pin-unknown" | "pin-invalid";

export declare class BoardError extends Error {
  readonly reason: BoardReason;
  /** The HTTP status a server answers with: 400, 400, 404, 409, 409, 404, and 400 (sent) or 409 (its file). */
  readonly status: number;
  constructor(message: string, reason: BoardReason, status?: number);
}

/** A change made on a revision of the Board that isn't the one now. */
export declare class BoardChanged<C extends KeptCard = KeptCard> extends BoardError {
  /** The Board as it is now, and its revision; null: there is none. */
  readonly board: KeptBoard<C> | null;
  readonly rev: string | null;
  constructor(file: string, board: KeptBoard<C> | null, rev: string | null);
}

export type BoardsOptions<C extends KeptCard, P> = {
  /** How the app's Boards are read and written (`boardFiles` of `@paperboatlab/ui/board/file`). */
  files: BoardFiles<C>;
  /** What a pinned card keeps, checked: `BoardInvalid` (with `fieldsOf`'s words) for what is none. */
  readPin: (v: unknown) => P;
  /** The app's name, for a file it leaves as it is and the server's log ("Julix"). */
  app: string;
  /** How long a write waits for the rest of a burst, in ms (150), and a failed one before it is tried again (1000). */
  gather?: number;
  retry?: number;
  /** The Boards are kept in a scratch folder (a read-only example's). */
  scratch?: boolean;
  /** The folder every change stays in. A server always gives it. */
  within?: string;
  /** A shared hub's: the place in the hub that is said for `dir`. Nothing outside `within` is read then either. */
  closed?: string;
  /** What went wrong, as it may be told: a shared hub's leaves out where the hub is. */
  tells?: (why: string) => string;
};

/** The Boards of one folder. */
export declare class Boards<C extends KeptCard = KeptCard, P = unknown> {
  /** `dir`: the folder their files are in, made with the first one. */
  constructor(dir: string, options: BoardsOptions<C, P>);
  readonly dir: string;
  /** Told when a Board's write fails (`error`: why; it is kept and tried again) and when it is written after that
   *  (`error` null). */
  onWrite: ((file: string, name: string, error: string | null) => void) | undefined;
  /** A Board's revision: a hash of the file written for it; "" for no Board. */
  revOf(board: KeptBoard<C> | null | undefined): string;
  /** Every Board, by file name, with its revision, and every file that is none (and why). */
  list(): BoardList<C>;
  read(file: string): BoardFile<C>;
  /** Takes `value` as the content of `file` (a new file when there is none), and writes it in a moment. `base`: the
   *  revision the change was made on (null: on no Board, a new one); `BoardChanged` when the Board is at another now, or
   *  was removed and the change isn't `fresh`. Left out, the Board is taken whatever it is now. */
  put(file: string, value: unknown, base?: string | null, fresh?: boolean): BoardFile<C>;
  /** Its file takes the name the new one makes (`-2`, `-3`… when that is taken); what its cards keep goes with it. */
  rename(file: string, name: string): BoardFile<C>;
  /** The Board, and what its cards keep, gone. */
  remove(file: string): void;
  /** What a pinned card keeps: `pinned` as its file has it (undefined: none), `pinOf` checked (`BoardError` for none). */
  pinned(file: string, id: string): unknown;
  pinOf(file: string, id: string): P;
  /** Keeps what the page sends as a card's pinned copy. */
  putPin(file: string, id: string, value: unknown): P;
  /** Keeps `data`, the server's own, as it is (undefined: forgets the card's). */
  keepPinned(file: string, id: string, data: P | undefined): void;
  /** Calls `changed` with the file names of the Boards whose file, or what a card of theirs keeps, changed on disk, by
   *  anyone, a moment after a burst. `floor`: the folder that is always there, which the watch falls back to while the
   *  Boards' folder isn't. */
  watch(floor: string, changed: (files: string[]) => void): { close(): void };
  /** Writes what `put` is holding, now. */
  flush(): void;
  /** Writes it for good (the folder closes). */
  close(): void;
}

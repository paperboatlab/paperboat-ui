// The types of trash-server.js (`@paperboatlab/ui/trash-server`): server code, Node only, in plain JavaScript.
/// <reference types="node" />

export type TrashEntry = {
  id: string;
  path: string;
  kind: "file" | "folder";
  time: string;
  actor: string;
  /** The order it was put in, among entries of the same millisecond (`trashed.json`'s `seq`); 0 for an entry without one. */
  seq: number;
};

/** What an action left behind: a file's size and modification time, a folder's entries, a symlink's target. */
export type Stamp = { size: number; mtime: number } | { entries: string[] } | { link: string };

/** Why a step can't run, as `FileOps` in the page reads it: `taken` (something is in the way; try again later),
 *  `missing` (the file isn't there any more), `trash-gone` (deleted forever or emptied), `refused` (not allowed). */
export type TrashReason = "taken" | "missing" | "trash-gone" | "refused";

export declare class TrashError extends Error {
  readonly reason: TrashReason;
  /** The HTTP status a server answers with: 409, 404, 410, 403. */
  readonly status: number;
  constructor(message: string, reason: TrashReason);
}

/** The stamp of what is at `abs` now, or null when nothing is. */
export declare function stampOf(abs: string): Stamp | null;
export declare function sameStamp(a?: Stamp | null, b?: Stamp | null): boolean;

/** Moves `from` to `to` inside `root` (folders made), checked first: a file in the way (`taken`), a file gone
 *  (`missing`), a folder into itself, a path out of `root` through a symlink or under `keepOut` (pass the trash's
 *  `dir`) (`refused`) changes nothing. A server's move route uses `FolderTrash.move`, which always passes the trash. `changed`: what moved isn't what `expect` stamped (it still moves). */
export declare function moveChecked(
  root: string,
  from: string,
  to: string,
  expect?: Stamp,
  keepOut?: readonly string[],
): { expect: Stamp; changed: boolean };

export type FolderTrashOptions = {
  /** The folder whose files go to the trash (the hub, the workspace). */
  root: string;
  /** The trash folder itself (`<hub>/.malachite/trash`, `<folder>/.julix/trash`). */
  dir: string;
  /** Who trashes: the app's name, or the hub's author. */
  actor?: string;
  /** Folders, from the root, that no Delete, Restore or `move` goes into or out of, besides the trash and `.git`. */
  keepOut?: readonly string[];
};

/** One folder's trash: `<dir>/<id>/<path>` plus `trashed.json` `{ path, kind, time, actor }`; a path starting with
 *  `trashed.json` (as macOS or Windows would read the name) sits at `<dir>/<id>/<stored>` (`_/<path>`) and `trashed.json` adds `stored`. Never reaches outside
 *  `root` (symlinks resolved) or into `dir`. The trash never goes through a link: every folder from `root` to `dir`
 *  (for a `dir` outside `root`, `dir` itself) is a real folder, else nothing is listed or changed and `put` says why;
 *  an entry is a real folder too; removing one follows no link. Delete and Restore stay out of `.git`, however Windows
 *  or macOS spell it, and of `keepOut`; a hub's trash (a `dir` of `.malachite/trash`) also stays out of
 *  `.malachite/history`, `log` and `out` without being asked. A restored file keeps the mode it had. A step that fails leaves the file where it was; a system error then says
 *  why in plain words ("fit.jl couldn't go to the trash: the disk is full") and keeps its `code`. Keep one per folder. */
export declare class FolderTrash {
  readonly root: string;
  readonly dir: string;
  readonly keepOut: readonly string[];
  actor: string;
  constructor(options: FolderTrashOptions);
  /** A move in the folder for a server's move route (undo in Files included): `moveChecked` that never goes into or
   *  out of this trash. Use it rather than `moveChecked` wherever there is a trash. */
  move(from: string, to: string, expect?: Stamp): { expect: Stamp; changed: boolean };
  /** To the trash; `changed` when what is there differs from `expect` (it still goes: nothing is lost there). */
  put(
    rel: string,
    options?: { expect?: Stamp; actor?: string; now?: Date },
  ): { id: string; path: string; changed: boolean };
  /** What is in the trash, newest first. */
  list(): TrashEntry[];
  /** Back to `to` (or where it was), beside a newcomer as "name (restored)"; missing folders made again. Only what
   *  was trashed moves; anything else in the entry stays. An entry whose path leaves it is `refused`. */
  restore(id: string, to?: string): { path: string; expect: Stamp };
  /** Gone for good: one entry, or (no id) the whole trash. An empty id is `trash-gone`, never the whole trash. */
  purge(id?: string): TrashEntry[];
  /** Clears what was trashed longer than `keepMs` ago. Returns how many went. */
  clear(keepMs: number, now?: Date): number;
}

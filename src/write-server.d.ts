// The types of write-server.js (`@paperboatlab/ui/write-server`): server code, Node only, in plain JavaScript.
/// <reference types="node" />

/** Why a file wasn't saved or read: `read-only` (the file has no write permission), `no-permission` (the system said
 *  no: the file or its folder, or a read-only disk), `disk-full`, `link` (it lies outside `within`; with `followLink`:
 *  a link to no file, or one changed while saving), `too-large` (more bytes than `writeNewFrom`'s `limit`), `failed`
 *  (another of the system's reasons, or no file at all). */
export type WriteReason = "read-only" | "no-permission" | "disk-full" | "link" | "too-large" | "failed";

export declare class WriteError extends Error {
  readonly reason: WriteReason;
  /** The HTTP status a server answers with: 403, 403, 507, 403, 413, 500; 404 for a file to read that isn't there. */
  readonly status: number;
  /** The system's code, when the system said no (`ENOSPC`, `EEXIST`…). */
  readonly code?: string;
  constructor(message: string, reason: WriteReason, code?: string);
}

/** Refuses (`WriteError`) a file a save may not replace: one with no write permission at all, to the administrator too,
 *  or that this user may not write. Returns its mode; undefined when no file is there. */
export declare function checkWritable(file: string): number | undefined;

export type WriteOptions = {
  /** The mode asked for, as a new file's (the umask applies); without it a file replaced keeps its own. */
  mode?: number;
  /** Run once the new bytes are whole beside the file, right before they take its place: what it throws stops the save
   *  and reaches the caller as it is. */
  check?: () => void;
  /** A link at `file` stays, and the file it points to is saved: its permissions are the ones checked, its mode the one
   *  kept. A link to no file is refused. */
  followLink?: boolean;
  /** The folder the save stays in: a file whose folder really lies outside it is refused, with or without
   *  `followLink`, looked at again right before the new bytes take its place. With `followLink` a link's file must be
   *  in it too. Without `within`, where `file` is is the caller's to check. */
  within?: string;
};

/** Saves `data` as `file` whole, its folders made: a reader never sees half of it, a save that fails leaves the file as
 *  it was and nothing beside it, and a read-only file is refused. A link in the file's place is replaced, never written
 *  through, unless `followLink` asks for it. A failure is a `WriteError` that names the file. */
export declare function writeWhole(file: string, data: string | Uint8Array, options?: WriteOptions): void;

/** Saves `data` as a new `file`, its folders made: never over one that is there (`code` "EEXIST"), and one cut off half
 *  way doesn't stay. A failure is a `WriteError` that names the file. `within`: as `writeWhole`'s. */
export declare function writeNew(file: string, data: string | Uint8Array, options?: { within?: string }): void;

/** Saves what `source` streams (a request's body) as a new `file`, its folders made: whole or not at all, and never over
 *  one that is there (`code` "EEXIST"), one made meanwhile included. A source that fails leaves nothing. One of more than
 *  `limit` bytes is refused ("too-large"), read to its end so that the answer reaches who sends it. `within`: as
 *  `writeWhole`'s. */
export declare function writeNewFrom(
  file: string,
  source: AsyncIterable<Uint8Array>,
  options?: { within?: string; limit?: number },
): Promise<void>;

/** Refuses (`WriteError`) `at` when the folder that holds it really lies outside `within`: what a server asks right
 *  before it renames, moves or deletes a file or folder itself. `at` is not followed. */
export declare function checkWithin(within: string, at: string): void;

/** Removes the file or folder at `at` inside `within`, never through a link: a link in its place is taken away itself.
 *  Refused as `checkWithin` refuses; nothing there is nothing to do. */
export declare function removeWithin(within: string, at: string): void;

export interface ReadOptions {
  /** Called with where the opened file is, from the folder and with `/`: not the path asked for when a link leads
   *  there. What it throws refuses the file, and arrives as it is. */
  check?: (at: string) => void;
}

/** Opens a file in the folder `within` to read it, and answers its descriptor, which the caller closes: what is read
 *  from it is the file that was opened, in that folder, whatever changes at its name meanwhile. A link is followed when
 *  it stays in the folder. Refused (`WriteError`): a file outside it (`link`), one that isn't there (404), and what is
 *  no file, a pipe or a device, without waiting for it. */
export declare function openWithin(within: string, file: string, options?: ReadOptions): number;

/** The bytes of a file in the folder `within`, opened as `openWithin` opens it. */
export declare function readWithin(within: string, file: string, options?: ReadOptions): Buffer;

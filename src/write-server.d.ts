// The types of write-server.js (`@paperboatlab/ui/write-server`): server code, Node only, in plain JavaScript.
/// <reference types="node" />

/** Why a file wasn't saved: `read-only` (the file has no write permission), `no-permission` (the system said no: the
 *  file or its folder, or a read-only disk), `disk-full`, `link` (with `followLink`: a link to no file, one that leads
 *  out of `within`, or one changed while saving), `failed` (another of the system's reasons). */
export type WriteReason = "read-only" | "no-permission" | "disk-full" | "link" | "failed";

export declare class WriteError extends Error {
  readonly reason: WriteReason;
  /** The HTTP status a server answers with: 403, 403, 507, 403, 500. */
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
  /** With `followLink`: the folder a link's file must be in; one that leads out of it is refused, also when the link is
   *  changed while saving. A `file` that is no link is the caller's to check. */
  within?: string;
};

/** Saves `data` as `file` whole, its folders made: a reader never sees half of it, a save that fails leaves the file as
 *  it was and nothing beside it, and a read-only file is refused. A link in the file's place is replaced, never written
 *  through, unless `followLink` asks for it. A failure is a `WriteError` that names the file. */
export declare function writeWhole(file: string, data: string | Uint8Array, options?: WriteOptions): void;

/** Saves `data` as a new `file`, its folders made: never over one that is there (`code` "EEXIST"), and one cut off half
 *  way doesn't stay. A failure is a `WriteError` that names the file. */
export declare function writeNew(file: string, data: string | Uint8Array): void;

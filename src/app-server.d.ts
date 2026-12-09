// The types of app-server.js (`@paperboatlab/ui/app-server`): server code, Node only, in plain JavaScript.
/// <reference types="node" />

/** The hello a server sends first on each connection to its event stream (the page's ServerHello), as an SSE `data:`
 *  block: make it once when the server starts (a new id each start) and write it to every connection. */
export declare function serverHello(): string;

/** How `reveal` opens `dir`: the command, its arguments, and the environment without PAPERBOAT_SESSION. */
export declare function revealCommand(
  dir: string,
  platform?: NodeJS.Platform,
  env?: NodeJS.ProcessEnv,
): {
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
};

/** `dir` in the OS file manager (open, explorer, xdg-open), detached and without the session's tag, so paperboat's
 *  session stop never ends the user's file manager; a failure to start one is ignored. */
export declare function reveal(dir: string): void;

/** A screenshot `writeShots` refuses; `message` says why, in words a server sends back (its bad-request). */
export declare class ShotError extends Error {}

/** Screenshot and annotate's Save, `files` (paths relative to `root`, the open folder, and their bytes): every one
 *  checked before any is written (a screenshots/ path the page names, bytes of that kind, at most SHOT_MAX), never
 *  through a link, each written whole (to a temporary name, then renamed). Where the folder may not be written (an
 *  example) is the caller's to refuse first. Returns the paths written; throws ShotError on a refused file. */
export declare function writeShots(root: string, files: readonly { path: string; bytes: Uint8Array }[]): string[];

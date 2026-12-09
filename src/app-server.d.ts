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

/** Where a server serves its folder's or hub's files to the browser: `/page/<path>` (webPage.ts's PAGE_ROUTE). */
export declare const PAGE_ROUTE: "/page/";

/** The file `pathname` (`/page/<path>`) names under `root`, or null: never a hidden name (`.malachite`, `.git`), never
 *  out of `root` (through a link neither), only a file. */
export declare function pageFile(root: string, pathname: string): string | null;

/** The headers a page file goes with: its type, a CSP `sandbox` (its scripts can't call the app's API as the app),
 *  nosniff, no-store; and `Access-Control-Allow-Origin: null` for a module script or fetch from one of this server's
 *  own pages. */
export declare function pageHeaders(abs: string, req: import("node:http").IncomingMessage): Record<string, string>;

/** Whether the request names this server by its own host (localhost, 127.0.0.1 or [::1], with the port it came in on;
 *  none only on port 80): a guard against DNS rebinding. */
export declare function isOwnHost(req: import("node:http").IncomingMessage): boolean;

/** Answer a GET (or HEAD) for `/page/<path>` from `root`, the open folder or hub (none: 404); a request to another
 *  host (isOwnHost) gets 421. */
export declare function servePage(
  req: import("node:http").IncomingMessage,
  res: import("node:http").ServerResponse,
  root: string | null | undefined,
  pathname: string,
): void;

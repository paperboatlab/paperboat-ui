// The types of app-server.js (`@paperboatlab/ui/app-server`): server code, Node only, in plain JavaScript.
/// <reference types="node" />

export { closeUpgraded, eventUpgrade, socketOnly } from "./events-server.js";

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

/** The file `pathname` (`/page/<path>`) names under `root`, or null: never a hidden name (`.paperboat`, `.git`), never
 *  out of `root` (through a link neither), only a file. Both hold for where a link leads, too. */
export declare function pageFile(root: string, pathname: string): string | null;

/** Whether the request names this server by its own host (localhost, 127.0.0.1 or [::1], with the port it came in on;
 *  none only on port 80): a guard against DNS rebinding. */
export declare function isOwnHost(req: import("node:http").IncomingMessage): boolean;

/** Answer a GET (or HEAD) for `/page/<path>` from `root`, the open folder or hub (none: 404). The file goes with a CSP
 *  `sandbox` without allow-same-origin, so the page is never the app's and can't call its API as the app. A request to
 *  another host (isOwnHost) gets 421.
 *
 *  Its scripts run and load what another host gives any page (a library from a CDN), but read no other file of the
 *  folder: a plot that is one file draws, one that loads its data, a module or a font from beside it goes without. The
 *  folder's styles, pictures, media, pages and plain `.js` files show and run.
 *
 *  With `scripts: true` they read the folder too, but no hidden file: a navigation is first sent on to
 *  `/page/~<key>/<path>`, a key of this run and that folder, and only a request with it is let read a file
 *  (`Access-Control-Allow-Origin: null`, for the page's module scripts, imports and fetches). */
export declare function servePage(
  req: import("node:http").IncomingMessage,
  res: import("node:http").ServerResponse,
  root: string | null | undefined,
  pathname: string,
  options?: {
    /** The page's scripts read the folder's files: only for a folder the user trusts. Left out, they run and read none. */
    scripts?: boolean;
  },
): void;

/** A hub's own file, `.paperboat/hub.toml`, is there and can't be read: no access, a drive that is busy or gone, or an
 *  empty file (a sync client's placeholder). `message` names the file and why. */
export declare class HubUnreadable extends Error {
  constructor(dir: string, why: string, code?: string);
  /** The hub's folder. */
  readonly dir: string;
  /** The reason in words: what the system said, or that the file is empty. */
  readonly why: string;
  /** The system's error code; none for an empty file. */
  readonly code?: string;
}

/** The text of `dir`'s own `.paperboat/hub.toml`, in three answers (paperboat#751): the text; `undefined` when it isn't
 *  there; a thrown `HubUnreadable` when it is and can't be read, or is empty. A folder with such a file is never a plain
 *  folder, nor one to make a hub of: say what is wrong, and open and write nothing. */
export declare function hubToml(dir: string): string | undefined;

/** The hub `dir` is by its own hub.toml: its id, name (else the folder's) and folder; `undefined` when it is none (no such
 *  file, or no id in it). Throws `HubUnreadable`, as `hubToml` does. */
export declare function hubAt(dir: string): { id: string; name: string; path: string } | undefined;

/** Whether the hub in `root`, whose hub.toml claims `id`, is one the user trusts: Paperboat's list
 *  (`$PAPERBOAT_HOME/trusted-hubs.json`) has it with that id and that folder, links resolved. Reads the list afresh and
 *  never writes it; false when it is missing or can't be read, and for a folder that is no hub (no `id`). What
 *  `servePage`'s `scripts` asks. */
export declare function isTrustedHub(
  id: string | null | undefined,
  root: string | null | undefined,
  env?: NodeJS.ProcessEnv,
): boolean;

/** Where a server relays its pages' `.pbr` requests to the pbr service (pbrClient's default base). */
export declare const PBR_ROUTE: "/__paperboat/pbr/";

/** Paperboat's runtime folder, as paperboatd resolves it. */
export declare function runtimeDir(env?: NodeJS.ProcessEnv): string;

export type PbrRelayOptions = {
  /** The open folder or hub, or a function answering it; none: every route answers 404. */
  folder: string | (() => string | null | undefined);
  /** Whether it may be written (default yes; an example may not). */
  write?: boolean | (() => boolean);
  /** Paths in it never written (default `.paperboat`). */
  readonlyPaths?: readonly string[];
  /** The app whose kept runs the page may reach (none without it). */
  spool?: string;
  /** The service's socket (default `pbr.sock` in the runtime folder; paperboatd is started when it isn't there). */
  socket?: string;
  /** In a shared hub, the name of the guest a request is from, when the server's own sign-in check says it came through
   *  the share gateway, else undefined: an edit's mark then says that name at this computer. */
  person?: (req: import("node:http").IncomingMessage) => string | undefined;
  /** Whether the server has checked by itself that this request may be answered, whatever host it names: a page on
   *  another computer, which the server listens for, by the host and origin it is reached at and its sign-in. Only `true`
   *  says so. Without it, only a request to the server's own host is relayed (`isOwnHost`). One let in that names an
   *  Origin names `http://` and its own Host. */
  letIn?: (req: import("node:http").IncomingMessage) => boolean;
  env?: NodeJS.ProcessEnv;
};

/** The relay of this server's pages' `.pbr` requests to the pbr service, on the open folder only. Call the function it
 *  answers first in the request handler: true when the request was `/__paperboat/pbr/…`, which it then answers.
 *
 *  A request that names an Origin other than the server's is refused (403): the server's is `http://` and the Host the
 *  request names, or on its own host `http://` and any of localhost, 127.0.0.1 and [::1] with its port. The bodies of
 *  `POST write`, `subset` and `export` are taken only as `application/json` (415). */
export declare function pbrRelay(
  server: import("node:http").Server | null | undefined,
  options: PbrRelayOptions,
): (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => boolean;

/** One request to the pbr service on the folder `withPbrFolder` opened: its answer as JSON. An object goes as JSON, a
 *  text as CSV or what `type` says. What the service refuses is thrown, with its `status` and `reason`. */
export type PbrAsk = <T = unknown>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  route: string,
  request?: { query?: Record<string, string>; body?: string | Uint8Array | object; type?: string },
) => Promise<T>;

/** The pbr service on the folder `dir` for what this server itself does there, such as the one file a person has named
 *  in the system's dialog: open while `use` runs and closed again after it, whatever came of it. */
export declare function withPbrFolder<T>(
  options: { dir: string } & Pick<PbrRelayOptions, "readonlyPaths" | "socket" | "env"> & { write?: boolean },
  use: (ask: PbrAsk) => Promise<T>,
): Promise<T>;

/** Whether a program of the user this server runs as, or of root's, has the other end of `socket`, a connection within
 *  this computer (127.0.0.1 or ::1), as the system lists it: Linux in /proc/net/tcp, macOS through lsof, which shows
 *  root's programs only to root. False when no program has it any more. Rejects with the reason when the system gives no
 *  answer. */
export declare function isOwnConnection(socket: import("node:net").Socket): Promise<boolean>;

/** `server` answers only the connections `isOwnConnection` is true for, whatever they ask: a page, a stream, a
 *  WebSocket. The system is asked once for each connection, before a byte of it is read. Another gets a 403 with a
 *  sentence that names `app`, and so does one the system says nothing about; the log has the reason, each once.
 *
 *  Call it before `listen`, for a server on 127.0.0.1: a connection from another computer, or through a proxy that runs
 *  as a user of its own, is not this user's. Linux and macOS; elsewhere it changes nothing. */
export declare function ownUserOnly(server: import("node:http").Server, app: string): void;

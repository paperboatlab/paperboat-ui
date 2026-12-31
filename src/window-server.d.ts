// The types of window-server.js (`@paperboatlab/ui/window-server`): server code, Node only, in plain JavaScript.
/// <reference types="node" />

/** An app server's session in paperboatd's list of what runs, and the count of its windows. Paperboat ends the session,
 *  with all it started, once its last window has been closed for a moment; a server started in a terminal stays. A
 *  window that goes to another app (the switcher's morph) stays counted for Settings' "Keep the previous app running",
 *  and past that while `running` says that something does. Call it before the server starts its first process, and not
 *  in a server a shared hub runs: closing a window ends nothing there. */
export declare function holdWindows(o: {
  /** The app's name, as `paperboat app open` has it. */
  app: string;
  port: number;
  /** The folder or hub the server is on: a function where it can change while the server runs. */
  project?: string | (() => string);
  /** Whether something still runs that a person waits for. */
  running?: () => boolean | Promise<boolean>;
  /** A server a person started has no window left: what it may end. */
  idle?: () => void;
  env?: NodeJS.ProcessEnv;
}): {
  /** The page's plain request: true, having answered it, when `req` is one. */
  request(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse): boolean;
  /** The window's socket: true, having taken the upgrade, when `req` is one. */
  upgrade(req: import("node:http").IncomingMessage, socket: import("node:stream").Duplex, head: Buffer): boolean;
  /** The entry goes, as when the process ends. */
  close(): void;
};

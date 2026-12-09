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

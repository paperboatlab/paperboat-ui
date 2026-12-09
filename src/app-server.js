// Server code, Node only, in plain JavaScript (as trash-server.js; its types are app-server.d.ts): no UI, never imported
// by a page (`@paperboatlab/ui/app-server`). What every app's server does the same way for its windows and its session:
// - who it is, first on each event-stream connection (ServerHello, QA of paperboat 0.5.0, U2 and Julix N1): a page whose
//   stream reconnects to another id was opened from a server that stopped, and says so (ServerGone);
// - a folder shown in the OS file manager, never with the session's tag: paperboat's session stop ends every process
//   started with PAPERBOAT_SESSION, and a file manager this starts is the user's, not the session's (QA S1).
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";

/** The hello a server sends first on each connection to its event stream, as an SSE `data:` block: make it once when
 *  the server starts (a new id each start) and write it to every connection. */
export function serverHello() {
  return `data: ${JSON.stringify({ type: "server", id: randomUUID() })}\n\n`;
}

/** How `reveal` opens `dir` on `platform`: the command, its arguments, and the environment without the session's tag. */
export function revealCommand(dir, platform = process.platform, env = process.env) {
  const { PAPERBOAT_SESSION: _tag, ...rest } = env;
  return {
    command: platform === "darwin" ? "open" : platform === "win32" ? "explorer" : "xdg-open",
    args: [dir],
    env: rest,
  };
}

/** `dir` in the OS file manager, detached; a failure to start one is ignored. */
export function reveal(dir) {
  const { command, args, env } = revealCommand(dir);
  spawn(command, args, { detached: true, stdio: "ignore", env })
    .on("error", () => {})
    .unref();
}

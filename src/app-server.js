// Server code, Node only, in plain JavaScript (as trash-server.js; its types are app-server.d.ts): no UI, never imported
// by a page (`@paperboatlab/ui/app-server`). What every app's server does the same way for its windows and its session:
// - who it is, first on each event-stream connection (ServerHello, QA of paperboat 0.5.0, U2 and Julix N1): a page whose
//   stream reconnects to another id was opened from a server that stopped, and says so (ServerGone);
// - a folder shown in the OS file manager, never with the session's tag: paperboat's session stop ends every process
//   started with PAPERBOAT_SESSION, and a file manager this starts is the user's, not the session's (QA S1);
// - Screenshot and annotate's Save written into the open folder (`writeShots`, paperboat-ui#277), by the rule the page
//   names its files by (annotate/shotRule.js).
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { SHOT_MAX, SHOTS_DIR, shotKind, shotPathKind } from "./annotate/shotRule.js";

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

/** A screenshot `writeShots` refuses; `message` says why, in words a server sends back (its bad-request). */
export class ShotError extends Error {}

const within = (file, dir) => file === dir || file.startsWith(dir + path.sep);

/** Screenshot and annotate's Save, `files` (paths relative to `root`, the open folder, and their bytes): every one
 *  checked before any is written (a screenshots/ path the page names, bytes of that kind, at most SHOT_MAX), never
 *  through a link (screenshots/ leading out of `root`, or a link in a file's place), each written whole (to a
 *  temporary name, then renamed). Where the folder may not be written (an example) is the caller's to refuse first.
 *  Returns the paths written. */
export function writeShots(root, files) {
  if (!files.length) throw new ShotError("no files");
  for (const f of files) {
    const kind = shotPathKind(f.path);
    if (!kind) throw new ShotError(`not a screenshot: ${f.path}`);
    if (f.bytes.length > SHOT_MAX) throw new ShotError(`a screenshot is at most ${SHOT_MAX >> 20} MiB: ${f.path}`);
    if (!shotKind(f.path, f.bytes)) throw new ShotError(`not a ${kind}: ${f.path}`);
  }
  const dir = path.join(root, SHOTS_DIR);
  const throughLink = () => {
    const real = fs.realpathSync(root);
    if (fs.existsSync(dir) && !within(fs.realpathSync(dir), real)) return SHOTS_DIR;
    return files.find((f) => fs.lstatSync(path.join(root, f.path), { throwIfNoEntry: false })?.isSymbolicLink())?.path;
  };
  const refuse = () => {
    const link = throughLink();
    if (link) throw new ShotError(`${SHOTS_DIR}/ leads out of the folder: ${link}`);
  };
  refuse();
  fs.mkdirSync(dir, { recursive: true });
  refuse();
  for (const f of files) {
    const abs = path.join(root, f.path),
      tmp = `${abs}.saving`;
    fs.rmSync(tmp, { force: true }); // a link left at the temporary name goes, never written through
    try {
      fs.writeFileSync(tmp, f.bytes, { flag: "wx" });
      fs.renameSync(tmp, abs);
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      throw e;
    }
  }
  return files.map((f) => f.path);
}

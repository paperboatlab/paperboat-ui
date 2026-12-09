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

// ── a web page in the open folder or hub, for the user's browser (webPage.ts) ──

/** Where a server serves its folder's or hub's files to the browser: `/page/<path>`, so a page's relative links,
 *  pictures and scripts resolve beside it. webPage.ts's PAGE_ROUTE is the same. */
export const PAGE_ROUTE = "/page/";

const PAGE_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".map": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".xml": "application/xml",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
};

/** The file `pathname` (`/page/<path>`, as the request has it) names under `root`, or null: never a hidden name (a
 *  segment starting with a dot: `.malachite`, `.git`), never out of `root`, through a link neither, only a file. */
export function pageFile(root, pathname) {
  if (!pathname.startsWith(PAGE_ROUTE)) return null;
  let parts;
  try {
    parts = pathname.slice(PAGE_ROUTE.length).split("/").map(decodeURIComponent);
  } catch {
    return null;
  }
  if (!parts.length || parts.some((p) => !p || p.startsWith(".") || p.includes("\\") || p.includes("\0"))) return null;
  try {
    const real = fs.realpathSync(root),
      abs = fs.realpathSync(path.join(real, ...parts));
    return abs.startsWith(real + path.sep) && fs.statSync(abs).isFile() ? abs : null;
  } catch {
    return null;
  }
}

/** The headers a page file goes with. The page is sandboxed (CSP `sandbox` without allow-same-origin): its scripts run
 *  in an origin of their own, so they can't call the app's API as the app; the files beside it still load. Its module
 *  scripts and fetches are CORS requests from that origin (`Origin: null`): they are let in when the request comes from
 *  one of this server's own pages (its Referer on this host), never from another site's. */
export function pageHeaders(abs, req) {
  const h = {
    "content-type": PAGE_TYPES[path.extname(abs).toLowerCase()] ?? "application/octet-stream",
    "content-security-policy": "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  };
  let from = "";
  try {
    from = new URL(req.headers.referer ?? "").host;
  } catch {}
  if (req.headers.origin === "null" && from && from === req.headers.host) h["access-control-allow-origin"] = "null";
  return h;
}

/** Whether the request names this server by its own host: localhost, 127.0.0.1 or [::1], with the port it came in on
 *  (none only on port 80). Anything else is refused: a site the user visits can point its own name at 127.0.0.1 (DNS
 *  rebinding) and would read the answer as a same-origin page. */
export function isOwnHost(req) {
  const port = req.socket?.localPort;
  const m = /^(localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/i.exec(req.headers.host ?? "");
  if (!m || !port) return false;
  return m[2] === undefined ? port === 80 : Number(m[2]) === port;
}

/** Answer a GET for `/page/<path>` from `root` (the open folder or hub): the file with pageHeaders; 421 for a request
 *  to another host (isOwnHost), 404 for a file it doesn't serve. */
export function servePage(req, res, root, pathname) {
  if (!isOwnHost(req)) {
    res.writeHead(421, { "content-type": "text/plain; charset=utf-8" });
    res.end("Misdirected request");
    return;
  }
  const abs = root ? pageFile(root, pathname) : null;
  if (!abs) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  res.writeHead(200, { ...pageHeaders(abs, req), "content-length": fs.statSync(abs).size });
  if (req.method === "HEAD") res.end();
  else
    fs.createReadStream(abs)
      .on("error", () => res.destroy())
      .pipe(res);
}

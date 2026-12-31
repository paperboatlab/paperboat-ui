// Server code, Node only, in plain JavaScript (as trash-server.js; its types are app-server.d.ts): no UI, never imported
// by a page (`@paperboatlab/ui/app-server`). What every app's server does the same way for its windows and its session:
// - who it is, first on each event-stream connection (ServerHello, QA of paperboat 0.5.0, U2 and Julix N1): a page whose
//   stream reconnects to another id was opened from a server that stopped, and says so (ServerGone);
// - a folder shown in the OS file manager, never with the session's tag: paperboat's session stop ends every process
//   started with PAPERBOAT_SESSION, and a file manager this starts is the user's, not the session's (QA S1);
// - Screenshot and annotate's Save written into the open folder (`writeShots`, paperboat-ui#277), by the rule the page
//   names its files by (annotate/shotRule.js);
// - what a folder's own `.paperboat/hub.toml` says, in three answers: a hub, no hub, or one that can't be read (`hubAt`);
// - whether the open hub is one the user trusts, from the list Paperboat and Malachite keep (`isTrustedHub`);
// - an event stream over a WebSocket, so that it holds none of a browser's connections (`eventUpgrade`, `socketOnly`,
//   in events-server.js);
// - its pages' `.pbr` requests relayed to the pbr service in paperboatd, on the open folder only (`pbrRelay`), and the
//   service on another folder for one thing the server itself does there (`withPbrFolder`);
// - whose program has the other end of a connection, as the system says (`isOwnConnection`, `ownUserOnly`).
import { execFile, spawn } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { SHOT_MAX, SHOTS_DIR, shotKind, shotPathKind } from "./annotate/shotRule.js";
import { socketOnly } from "./events-server.js";
import { checkWritable, writeWhole } from "./write-server.js";

export { closeUpgraded, eventUpgrade, socketOnly } from "./events-server.js";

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
 *  through a link (screenshots/ leading out of `root`, or a link in a file's place), none over a read-only file, each
 *  written whole (write-server.js). Where the folder may not be written (an example) is the caller's to refuse first.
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
  for (const f of files) checkWritable(path.join(root, f.path)); // none is written while one of them is read-only
  fs.mkdirSync(dir, { recursive: true });
  refuse();
  for (const f of files) writeWhole(path.join(root, f.path), f.bytes, { within: root });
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

const hidden = (names) => names.some((n) => n.startsWith("."));

/** The file `pathname` (`/page/<path>`, as the request has it) names under `root`, or null: never a hidden name (a
 *  segment starting with a dot: `.paperboat`, `.git`), never out of `root`, through a link neither, only a file. Both
 *  hold for where a link leads, too. */
export function pageFile(root, pathname) {
  if (!pathname.startsWith(PAGE_ROUTE)) return null;
  let parts;
  try {
    parts = pathname.slice(PAGE_ROUTE.length).split("/").map(decodeURIComponent);
  } catch {
    return null;
  }
  if (hidden(parts) || parts.some((p) => !p || /[/\\\0]/.test(p))) return null; // one name each: no encoded separator
  try {
    const real = fs.realpathSync(root),
      abs = fs.realpathSync(path.join(real, ...parts));
    if (!abs.startsWith(real + path.sep) || hidden(abs.slice(real.length + 1).split(path.sep))) return null;
    return fs.statSync(abs).isFile() ? abs : null;
  } catch {
    return null;
  }
}

// A page's module scripts, imports and fetches are CORS requests from an origin of its own (`Origin: null`), and the
// browser sends no Referer with them: nothing but the address can say whose page asks. So for a folder whose pages may
// read it, a navigation to `/page/<path>` is sent on to `/page/~<key>/<path>`, which the page's relative links keep.
// The key is this run's and the open folder's: another site's page has none, and one left from the folder open before
// gets nothing with its own.
const PAGE_SECRET = randomBytes(32);
const PAGE_KEY = /^~[A-Za-z0-9_-]{32}$/;
const pageKey = (root) =>
  `~${createHmac("sha256", PAGE_SECRET).update(fs.realpathSync(root)).digest("base64url").slice(0, 32)}`;

/** The request's own address with `key` (none: "") after its first segment, in place of an old one: the address's, not
 *  `pathname`'s, so a server's other route through servePage (Malachite's `/site/…`) keeps its own name. */
function keyed(url, key) {
  const { pathname, search } = new URL(url, "http://localhost");
  const [, route, ...rest] = pathname.split("/");
  if (PAGE_KEY.test(rest[0])) rest.shift();
  return `/${[route, ...(key ? [key] : []), ...rest].join("/")}${search}`;
}

// What a page may do, said in the answer itself, so it holds wherever the page is opened: in a tab or in a frame.
// Its scripts run, sandboxed without allow-same-origin: the page is in an origin of its own, never the app's, and reads
// no file of the folder but what is said to it below.
const SANDBOX = "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads";

/** The headers a page file goes with. `read`: a request from the page's own origin is let read the file. */
const pageHeaders = (abs, req, read) => ({
  "content-type": PAGE_TYPES[path.extname(abs).toLowerCase()] ?? "application/octet-stream",
  "content-security-policy": SANDBOX,
  // a file that is no script or no style is never run or read as one
  "x-content-type-options": "nosniff",
  "cache-control": "no-store",
  ...(read && req.headers.origin === "null" && { "access-control-allow-origin": "null" }),
});

/** Whether `host`, as a Host header or an Origin writes it, is localhost, 127.0.0.1 or [::1] with `port` (none only for
 *  port 80). */
function ownName(host, port) {
  const m = /^(localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/i.exec(host);
  if (!m || !port) return false;
  return m[2] === undefined ? port === 80 : Number(m[2]) === port;
}

/** Whether the request names this server by its own host: localhost, 127.0.0.1 or [::1], with the port it came in on
 *  (none only on port 80). Anything else is refused: a site the user visits can point its own name at 127.0.0.1 (DNS
 *  rebinding) and would read the answer as a same-origin page. */
export function isOwnHost(req) {
  return ownName(req.headers.host ?? "", req.socket?.localPort);
}

/** Answer a GET for `/page/<path>` from `root` (the open folder or hub): the file with pageHeaders; 421 for a request
 *  to another host (isOwnHost), 404 for a file it doesn't serve and for a key that isn't this folder's. `scripts`: the
 *  page's scripts read the folder too, by its key, to which a navigation is first sent on; only `true` says so
 *  (app-server.d.ts). Without, they run and read nothing of it. */
export function servePage(req, res, root, pathname, { scripts } = {}) {
  const plain = (status, text) => {
    res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
    res.end(text);
  };
  if (!isOwnHost(req)) return plain(421, "Misdirected request");
  const [first, ...rest] = pathname.slice(PAGE_ROUTE.length).split("/");
  const key = PAGE_KEY.test(first) ? first : "";
  const abs = root ? pageFile(root, key ? PAGE_ROUTE + rest.join("/") : pathname) : null;
  if (!abs) return plain(404, "Not found");
  const reads = scripts === true,
    own = key === pageKey(root);
  if ((reads ? !own : key) && req.headers["sec-fetch-mode"] === "navigate") {
    res.writeHead(302, { location: keyed(req.url, reads ? pageKey(root) : ""), "cache-control": "no-store" });
    res.end();
    return;
  }
  if (key && !own) return plain(404, "Not found");
  res.writeHead(200, { ...pageHeaders(abs, req, reads && own), "content-length": fs.statSync(abs).size });
  if (req.method === "HEAD") res.end();
  else
    fs.createReadStream(abs)
      .on("error", () => res.destroy())
      .pipe(res);
}

// ── the hubs the user trusts ──

/** Paperboat's data folder, as Paperboat resolves it (paperboat src/lib/paths.cpp): an empty variable is unset. */
function dataDir(env) {
  if (env.PAPERBOAT_HOME) return env.PAPERBOAT_HOME;
  if (process.platform === "win32" && env.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, "paperboat");
  return path.join(env.XDG_DATA_HOME || path.join(env.HOME || os.homedir(), ".local", "share"), "paperboat");
}

/** A hub's own file, `.paperboat/hub.toml`, is there and can't be read: no access, a drive that is busy or gone, or an
 *  empty file (a sync client's placeholder). `dir`: the hub's folder; `why`: the reason in words; `code`: the system's. */
export class HubUnreadable extends Error {
  constructor(dir, why, code) {
    super(`${path.join(dir, ".paperboat", "hub.toml")} can't be read: ${why}`);
    this.dir = dir;
    this.why = why;
    this.code = code;
  }
}

/** What the system said of a failed read, in its words: "permission denied" (not "EACCES: permission denied, open …"). */
const reasonOf = (e) => /^[A-Z0-9_]+: ([^,]+)/.exec(e.message)?.[1] ?? e.code ?? "it failed";

/** The text of `dir`'s own `.paperboat/hub.toml`, in three answers (paperboat#751): the text; `undefined` when it isn't
 *  there; a thrown `HubUnreadable` for any other error and an empty file. A folder whose hub.toml can't be read may be a
 *  hub on a cloud or network drive that hasn't loaded it yet: never a plain folder, nor one to make a hub of. */
export function hubToml(dir) {
  let text;
  try {
    text = fs.readFileSync(path.join(dir, ".paperboat", "hub.toml"), "utf8");
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "ENOTDIR") return undefined;
    throw new HubUnreadable(dir, reasonOf(e), e.code);
  }
  if (!text.trim()) throw new HubUnreadable(dir, "the file is empty");
  return text;
}

/** The hub `dir` is by its own hub.toml: its id, name (else the folder's) and folder; `undefined` when it is none, with no
 *  such file or no id in it (a folder of notes with its own settings). Throws `HubUnreadable`, as `hubToml` does. */
export function hubAt(dir) {
  const top = hubToml(dir)?.split(/^\s*\[/m)[0]; // its own settings end at the first table
  const value = (key) => {
    const m = new RegExp(`^\\s*${key}\\s*=\\s*"((?:[^"\\\\]|\\\\.)*)"\\s*(?:#.*)?$`, "m").exec(top);
    if (!m) return undefined;
    try {
      return JSON.parse(`"${m[1]}"`);
    } catch {
      return m[1];
    }
  };
  const id = top === undefined ? undefined : value("id");
  return id ? { id, name: value("name") || path.basename(dir), path: dir } : undefined;
}

/** Whether the hub in `root`, whose hub.toml claims `id`, is one the user trusts: it is in Paperboat's list
 *  (`trusted-hubs.json` in its data folder) with that id and that folder, links resolved. A hub can claim any id, and a
 *  copy of a trusted hub is not trusted. The list is only read here, afresh each time; one that is missing or can't be
 *  read trusts nothing. */
export function isTrustedHub(id, root, env = process.env) {
  if (!id || !root) return false;
  try {
    const at = fs.realpathSync(root);
    const { hubs } = JSON.parse(fs.readFileSync(path.join(dataDir(env), "trusted-hubs.json"), "utf8"));
    return hubs.some((h) => h?.id === id && h.path === at);
  } catch {
    return false;
  }
}

// ── the pbr service, for this server's pages (paperboat docs/pbr/api.md 1.1) ──

/** Where a server relays its pages' `.pbr` requests (pbr/client.ts's default base is the same). */
export const PBR_ROUTE = "/__paperboat/pbr/";

/** Paperboat's runtime folder, as paperboatd resolves it (paperboat src/lib/paths.cpp): an empty variable is unset. */
export function runtimeDir(env = process.env) {
  if (env.PAPERBOAT_RUNTIME_DIR) return env.PAPERBOAT_RUNTIME_DIR;
  if (env.XDG_RUNTIME_DIR) return path.join(env.XDG_RUNTIME_DIR, "paperboat");
  return path.join(os.tmpdir(), `paperboat-${process.getuid?.() ?? 0}`);
}

/** Whether something listens on the Unix socket `socket`. */
const listening = (socket) =>
  new Promise((resolve) => {
    const s = net.connect(socket);
    s.once("connect", () => {
      s.destroy();
      resolve(true);
    });
    s.once("error", () => resolve(false));
  });

/** Starts paperboatd, detached (`$PAPERBOATD`, else on PATH), unless one already listens beside `socket`; then waits
 *  for `socket`, up to 20 s (a first start probes podman and docker). */
export async function startDaemon(socket, env) {
  const control = path.join(path.dirname(socket), "control.sock");
  if (!(await listening(control))) {
    const exe =
      env.PAPERBOATD ??
      (env.PATH ?? "")
        .split(path.delimiter)
        .map((dir) => path.join(dir, "paperboatd"))
        .find((p) => fs.existsSync(p));
    if (!exe) throw new Error("paperboatd not found: install Paperboat (the paperboat-cli package) or set PAPERBOATD");
    fs.mkdirSync(path.dirname(socket), { recursive: true });
    spawn(exe, ["--socket", control], { detached: true, stdio: "ignore", env })
      .on("error", () => {}) // the wait below says it did not start
      .unref();
  }
  for (let i = 0; i < 200; i++) {
    if (await listening(socket)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`the pbr service did not start (${socket})`);
}

const sent = (res, status, code, message) => {
  res.writeHead(status, { "content-type": "application/json", "x-content-type-options": "nosniff" });
  res.end(JSON.stringify({ error: { code, message } }));
};

/** One request to the service: its answer's status and body, read whole. */
const once = (socket, method, url, body, type = "application/json") =>
  new Promise((resolve, reject) => {
    const headers = { "paperboat-pbr": "0", ...(body === undefined ? {} : { "content-type": type }) };
    const req = http.request({ socketPath: socket, method, path: url, headers }, (up) => {
      const parts = [];
      up.on("data", (d) => parts.push(d));
      up.on("end", () => resolve({ status: up.statusCode, body: Buffer.concat(parts).toString() }));
      up.on("error", reject);
    });
    req.on("error", reject);
    req.end(body);
  });

/** What an answer says as JSON; the service's refusal thrown, with its `status` and `reason`. */
function told({ status, body }) {
  let said;
  try {
    said = JSON.parse(body);
  } catch {}
  if (status === 200) return said;
  const { code: reason = "io", message = `the pbr service refused (${status})` } = said?.error ?? {};
  throw Object.assign(new Error(message), { status, reason });
}

/** Opens a folder to the service at `sock`: the id of its root. */
const openRoot = async (sock, dir, write, readonlyPaths) =>
  told(await once(sock, "POST", "/pbr/0/roots", JSON.stringify({ dir, write, readonly_paths: readonlyPaths }))).root;
const closeRoot = (sock, id) => once(sock, "DELETE", `/pbr/0/roots/${id}`);

/** The pbr service on the folder `dir` for what this server itself does there, such as the one file a person has named
 *  in the system's dialog: open while `use` runs and closed again after it, whatever came of it. `use` is given `ask`,
 *  a route's answer as JSON: `ask("POST", "write", { body: { path: "a.pbr", … } })`. An object goes as JSON, a text as
 *  CSV or what `type` says. What the service refuses is thrown, with its `status` and `reason`. */
export async function withPbrFolder(
  { dir, write = true, readonlyPaths = [".paperboat"], socket, env = process.env },
  use,
) {
  const sock = socket ?? path.join(runtimeDir(env), "pbr.sock");
  if (!(await listening(sock))) await startDaemon(sock, env);
  const root = await openRoot(sock, dir, write, readonlyPaths);
  try {
    return await use(async (method, route, { query = {}, body, type } = {}) => {
      const q = new URLSearchParams({ ...query, root });
      const text = typeof body === "string" || body instanceof Uint8Array;
      return told(
        await once(
          sock,
          method,
          `/pbr/0/${route}?${q}`,
          body === undefined || text ? body : JSON.stringify(body),
          type ?? (text ? "text/csv" : undefined),
        ),
      );
    });
  } finally {
    await closeRoot(sock, root).catch(() => {}); // the service is gone, and what it had open with it
  }
}

const PBR_FORWARD = ["accept", "content-type", "content-length", "range", "if-match", "paperboat-pbr", "last-event-id"];
const PBR_ANSWERS = [
  "content-type",
  "content-length",
  "content-range",
  "content-disposition",
  "accept-ranges",
  "cache-control",
  "etag",
  "trailer",
];
const PBR_JSON_MAX = 8 << 20; // the service's `json_bytes`
/** The service's codes of what the relay itself refuses of a body. */
const PBR_REFUSED = { 403: "refused", 413: "limit", 415: "invalid", 422: "invalid" };

/** Whether the request's Origin, when it names one, is this server's: http and the host the request names, or, on the
 *  server's own host, another of this computer's names for it. */
function ownOrigin(req) {
  const { origin, host = "" } = req.headers;
  if (origin === undefined) return true;
  const from = /^http:\/\/(.+)$/i.exec(origin)?.[1];
  if (from === undefined) return false;
  return from.toLowerCase() === host.toLowerCase() || (isOwnHost(req) && ownName(from, req.socket?.localPort));
}

/** A JSON body whole, null when it is over the limit (read to its end all the same, so the answer reaches the page). */
const readBody = async (req) => {
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= PBR_JSON_MAX) parts.push(chunk);
  }
  return size > PBR_JSON_MAX ? null : Buffer.concat(parts);
};

/** The relay of this server's pages' `.pbr` requests (`/__paperboat/pbr/…`) to the pbr service, on the open folder or
 *  hub and no other: the page's `root` is replaced by it, `roots` is refused, and of the kept runs only `spool`'s are
 *  reached (none without it). `folder`: the open folder, or a function answering it (none: every route answers 404);
 *  `write`: whether it may be written (an example may not). `person`: in a shared hub, the name of the guest a request
 *  is from, when the server's own sign-in check says it came through the share gateway, else undefined: an edit's mark
 *  then says that name at this computer. A page's own `X-Paperboat-Person-Name` never passes. `letIn`: whether the
 *  server has itself let in this request, which names another host than its own (a page on another computer). A request
 *  that names another origin than the server's is refused, and `write`, `subset` and `export` take their body only as
 *  `application/json`. `events` is read over a WebSocket only: the server's `upgrade` listener hands that upgrade to
 *  `eventUpgrade` with the same request handler. Call it first in the server's request handler: it answers true when the
 *  request is its own. */
export function pbrRelay(
  server,
  { folder, write = true, readonlyPaths = [".paperboat"], spool, socket, person, letIn, env = process.env },
) {
  const sock = socket ?? path.join(runtimeDir(env), "pbr.sock");
  const current = () => ({
    dir: typeof folder === "function" ? folder() : folder,
    write: typeof write === "function" ? write() : write,
  });
  /** The root registered for `key`, on the service that had this socket. */
  let registered = null;
  const identity = () => {
    try {
      const s = fs.statSync(sock);
      return `${s.ino}:${s.ctimeMs}`;
    } catch {
      return "";
    }
  };
  async function register({ dir, write: writable }) {
    if (!(await listening(sock))) await startDaemon(sock, env);
    const key = JSON.stringify([dir, writable, identity()]);
    if (registered?.key !== key) {
      const before = registered;
      registered = {
        key,
        id: openRoot(sock, dir, writable, readonlyPaths).catch((e) => {
          registered = null;
          throw e;
        }),
      };
      // the folder before this one is let go of, when the same service still holds it
      before?.id.then((id) => closeRoot(sock, id)).catch(() => {});
    }
    return registered.id;
  }
  /** After a 404 on the root `id`: forgotten only when the service does not list it. A file that is not there is a 404
   *  too, and must not leave one more root in the service each time it is asked for. */
  async function forgetIfGone(id) {
    const held = registered;
    const a = await once(sock, "GET", "/pbr/0/roots");
    if (a.status !== 200 || JSON.parse(a.body).roots.some((r) => r.root === id)) return;
    if (held && (await held.id) === id && registered === held) registered = null;
  }
  server?.on("close", () => {
    registered?.id.then((id) => closeRoot(sock, id)).catch(() => {});
    registered = null;
  });

  /** The body of a route that can name kept runs, checked: the app it names must be `spool`. */
  async function spoolOf(route, req) {
    const named = req.method === "POST" && (route === "write" || route === "subset" || route === "export");
    if (!named) return {};
    const type = (req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    if (type !== "application/json") return { status: 415, message: "the body is sent as application/json" };
    const body = await readBody(req);
    if (body === null) return { status: 413, message: "the request is over the limit" };
    let asked;
    try {
      const j = JSON.parse(body.toString() || "{}");
      asked = route === "write" ? j.spool : j.source?.spool;
    } catch {
      return { status: 422, message: "the body is not JSON" }; // only what was read here goes on
    }
    if (asked !== undefined && asked !== spool) return { status: 403, message: "those kept runs are not this app's" };
    return { body, inSpool: route === "write" && asked !== undefined };
  }

  async function relay(req, res, url) {
    if (!isOwnHost(req) && letIn?.(req) !== true) return sent(res, 421, "refused", "misdirected request");
    if (!ownOrigin(req)) return sent(res, 403, "refused", "the request is from another origin");
    const route = url.pathname.slice(PBR_ROUTE.length);
    if (!/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(route)) return sent(res, 404, "missing", "no such route");
    if (route === "roots" || route.startsWith("roots/")) return sent(res, 403, "refused", "the folder is the server's");
    const open = current();
    if (!open.dir) return sent(res, 404, "missing", "no folder is open");
    if (route === "events" && socketOnly(res)) return;
    const checked = await spoolOf(route, req);
    if (checked.status) return sent(res, checked.status, PBR_REFUSED[checked.status], checked.message);

    const query = new URLSearchParams(url.search);
    const own = spool !== undefined && query.get("root") === `spool:${spool}`;
    query.delete("root");
    let root; // the folder's registered one, when this request is on it
    if (checked.inSpool) {
      if (!(await listening(sock))) await startDaemon(sock, env);
    } else query.set("root", own ? `spool:${spool}` : (root = await register(open)));

    const headers = {};
    for (const h of PBR_FORWARD) if (req.headers[h] !== undefined) headers[h] = req.headers[h];
    const guest = person?.(req);
    if (guest) headers["x-paperboat-person-name"] = encodeURIComponent(guest);
    if (checked.body) headers["content-length"] = checked.body.length;
    const search = query.toString();
    const up = http.request(
      { socketPath: sock, method: req.method, path: `/pbr/0/${route}${search ? `?${search}` : ""}`, headers },
      (answer) => {
        const pass = () => {
          if (answer.errored || answer.aborted) return res.destroy();
          const out = { "x-content-type-options": "nosniff" };
          for (const h of PBR_ANSWERS) if (answer.headers[h] !== undefined) out[h] = answer.headers[h];
          // a trailer goes only after a body in chunks: Node throws on one said for any other answer (a HEAD, an HTTP/1.0
          // client), and nothing here would catch it: the app's server would end
          if (req.method === "HEAD" || req.httpVersion !== "1.1" || !answer.headers["transfer-encoding"])
            delete out.trailer;
          res.writeHead(answer.statusCode ?? 502, out);
          res.flushHeaders();
          answer.pipe(res, { end: false });
          answer.on("end", () => {
            if (Object.keys(answer.trailers).length) res.addTrailers(answer.trailers);
            res.end();
          });
          answer.on("error", () => res.destroy()); // cut, never ended as if whole
          answer.on("aborted", () => res.destroy());
        };
        // a root the service forgot is made again, next time: looked up before the page hears, so its next request
        // already finds it so
        if (answer.statusCode === 404 && root) forgetIfGone(root).then(pass, pass);
        else pass();
      },
    );
    res.on("close", () => up.destroy()); // a page that left stops its stream (events)
    up.on("error", (e) => (res.headersSent ? res.destroy() : sent(res, 502, "io", e.message)));
    if (checked.body) up.end(checked.body);
    else req.pipe(up);
  }

  return (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith(PBR_ROUTE)) return false;
    relay(req, res, url).catch((e) => {
      if (res.headersSent) res.destroy();
      else sent(res, e.status ?? 502, e.reason ?? "io", e.message);
    });
    return true;
  };
}

// ── whose connection it is ──

/** A loopback address without IPv6's prefix for an IPv4 one: both ends of a connection within this computer have one. */
function loopback(address) {
  const plain = address.replace(/^::ffff:/i, "");
  if (plain !== "::1" && !/^127(\.\d+){3}$/.test(plain)) throw new Error(`${plain} is no loopback address`);
  return plain;
}

/** An address and port as /proc/net/tcp writes them: each 32 bits a number of this machine's, in hex. */
function procEnd(address, port, six) {
  const v4 = address === "::1" ? [0, 0, 0, 1] : address.split(".").map(Number);
  const b = Buffer.from(six ? [...Array(10).fill(0), ...(address === "::1" ? [0, 0] : [255, 255]), ...v4] : v4);
  if (os.endianness() === "LE") b.swap32();
  return `${b.toString("hex")}:${port.toString(16).padStart(4, "0")}`.toUpperCase();
}

/** Linux: the user in the row the kernel's table has for the client's end, read only as far as that row. A row without
 *  a socket (its inode is 0) is of a connection its program has closed: it is listed as root's, and is nobody's. */
function linuxUser(client, clientPort, server, serverPort) {
  // a program that speaks IPv6 to 127.0.0.1 has its end in the second table
  for (const six of client === "::1" ? [true] : [false, true]) {
    const ends = ` ${procEnd(client, clientPort, six)} ${procEnd(server, serverPort, six)} `;
    let fd;
    try {
      fd = fs.openSync(six ? "/proc/net/tcp6" : "/proc/net/tcp", "r");
    } catch (e) {
      if (six && e.code === "ENOENT") continue; // a computer without IPv6
      throw e;
    }
    try {
      const some = Buffer.alloc(1 << 16);
      for (let rest = "", n = fs.readSync(fd, some); n > 0; n = fs.readSync(fd, some)) {
        const lines = (rest + some.latin1Slice(0, n)).split("\n");
        rest = lines.pop();
        const row = lines
          .find((l) => l.includes(ends))
          ?.trim()
          .split(/\s+/);
        if (row) return row[9] === "0" ? undefined : Number(row[7]);
      }
    } finally {
      fs.closeSync(fd);
    }
  }
}

/** The TCP connections this user's programs have open, as lsof names them: "127.0.0.1:50000->127.0.0.1:7707". */
const lsof = () =>
  new Promise((ok, no) => {
    const args = ["-nPw", "-a", "-u", String(process.geteuid()), "-iTCP", "-Fn"];
    execFile("/usr/sbin/lsof", args, { timeout: 2000, maxBuffer: 1 << 26 }, (e, out, err) => {
      // it ends with 1 and no word when there is none
      if (e && (e.code !== 1 || err))
        no(new Error(e.killed ? "lsof took too long" : (err.trim() || e.message).split("\n")[0]));
      else ok(new Set(out.split("\n").flatMap((l) => (l.startsWith("n") ? [l.slice(1)] : []))));
    });
  });
/** The lsof about to start, for every connection met by then: a page's several, a moment apart, wait for one. */
let next;
function connectionsOfMine() {
  next ??= new Promise((ok) => {
    setTimeout(() => {
      next = undefined;
      ok(lsof());
    }, 5);
  });
  return next;
}

/** macOS shows a program only what its own user has open, so the answer is this user or nobody: root's aren't seen. */
async function macUser(client, clientPort, server, serverPort) {
  const end = (address, port) => `${address === "::1" ? "[::1]" : address}:${port}`;
  const mine = (await connectionsOfMine()).has(`${end(client, clientPort)}->${end(server, serverPort)}`);
  return mine ? process.geteuid() : undefined;
}

const USER_OF = { linux: linuxUser, darwin: macUser };

/** The user whose program has the other end of `socket`; undefined when the system lists none. */
async function userOf(socket) {
  const ask = USER_OF[process.platform];
  if (!ask) throw new Error(`nothing to ask on ${process.platform}`);
  const { remoteAddress, remotePort, localAddress, localPort } = socket;
  if (!remoteAddress || !localAddress) return undefined; // cut off already
  const ends = [loopback(remoteAddress), remotePort, loopback(localAddress), localPort];
  // Linux's table can move under its reader, past the one row: only a second look without it says it isn't there
  return (await ask(...ends)) ?? (process.platform === "linux" ? ask(...ends) : undefined);
}
const passes = (user) => user !== undefined && (user === process.geteuid() || user === 0);

/** Whether a program of this server's own user, or of root's, has the other end of `socket`. */
export const isOwnConnection = async (socket) => passes(await userOf(socket));

/** `server` answers its own user's programs and root's: `app-server.d.ts`. */
export function ownUserOnly(server, app) {
  if (!USER_OF[process.platform]) return;
  const said = new Set();
  const refuse = (socket, words, why) => {
    if (!said.has(why)) console.error(`${app} refused a connection: ${why}`);
    said.add(why);
    const body = `${words}\n`;
    const head = `Content-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(body)}`;
    socket.end(`HTTP/1.1 403 Forbidden\r\n${head}\r\nConnection: close\r\n\r\n${body}`);
    socket.resume(); // what it sends is read and dropped, or it might lose the answer
    setTimeout(() => socket.destroy(), 1000).unref();
  };
  const own = server.listeners("connection");
  server.removeAllListeners("connection");
  server.pauseOnConnect = true; // not a byte is read before the system has answered
  server.on("connection", async (socket) => {
    socket.on("error", () => {});
    let user;
    try {
      user = await userOf(socket);
    } catch (e) {
      const words = `${app} can't tell whose connection this is, so it doesn't answer. Its log says why.`;
      return refuse(socket, words, `the system doesn't say whose it is (${e.message})`);
    }
    if (!passes(user)) {
      const why = user === undefined ? "no program of this user has its other end" : `user ${user} has its other end`;
      return refuse(socket, `This ${app} belongs to another user of this computer.`, why);
    }
    for (const listener of own) listener.call(server, socket);
    socket.resume();
  });
}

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
// - its pages' `.pbr` requests relayed to the pbr service in paperboatd, on the open folder only (`pbrRelay`).
import { spawn } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { SHOT_MAX, SHOTS_DIR, shotKind, shotPathKind } from "./annotate/shotRule.js";
import { checkWritable, writeWhole } from "./write-server.js";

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
// browser sends no Referer with them: nothing but the address can say whose page asks. So a navigation to
// `/page/<path>` is sent on to `/page/~<key>/<path>`, which the page's relative links keep. The key is this run's and
// the open folder's: another site's page has none, and one left from the folder open before gets nothing with its own.
const PAGE_SECRET = randomBytes(32);
const PAGE_KEY = /^~[A-Za-z0-9_-]{32}$/;
const pageKey = (root) =>
  `~${createHmac("sha256", PAGE_SECRET).update(fs.realpathSync(root)).digest("base64url").slice(0, 32)}`;

/** The request's own address with `key` after its first segment, in place of an old one: the address's, not
 *  `pathname`'s, so a server's other route through servePage (Malachite's `/site/…`) keeps its own name. */
function keyed(url, key) {
  const { pathname, search } = new URL(url, "http://localhost");
  const [, route, ...rest] = pathname.split("/");
  if (PAGE_KEY.test(rest[0])) rest.shift();
  return `/${[route, key, ...rest].join("/")}${search}`;
}

// What a page may do, said in the answer itself, so it holds wherever the page is opened: in a tab or in a frame.
// Both are sandboxed without allow-same-origin: the page is in an origin of its own, never the app's.
// Its scripts run, for a folder the app says it trusts.
const RUNS = "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads";
// Otherwise the page is shown and nothing more: no script, no form, nothing asked of another host, and only the
// pictures, styles, fonts, media and pages this server has.
const STILL = [
  "sandbox allow-popups allow-downloads",
  "default-src 'none'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "media-src 'self' data:",
  "frame-src 'self'",
  "form-action 'none'",
].join("; ");

/** The headers a page file goes with. `own`: the address has the open folder's key. A request from the page's own
 *  origin is let read the file then: any file where its scripts run, else a font, which a stylesheet asks for so. */
function pageHeaders(abs, req, own, scripts) {
  const type = PAGE_TYPES[path.extname(abs).toLowerCase()] ?? "application/octet-stream";
  const h = {
    "content-type": type,
    "content-security-policy": scripts ? RUNS : STILL,
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  };
  if (own && req.headers.origin === "null" && (scripts || type.startsWith("font/")))
    h["access-control-allow-origin"] = "null";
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

/** Answer a GET for `/page/<path>` from `root` (the open folder or hub): the file with pageHeaders, a navigation
 *  first sent on to the address with the folder's key; 421 for a request to another host (isOwnHost), 404 for a file
 *  it doesn't serve and for a key that isn't this folder's. `scripts`: the page's scripts run and read the folder;
 *  only `true` says so (app-server.d.ts). */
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
  const own = key === pageKey(root);
  if (!own && req.headers["sec-fetch-mode"] === "navigate") {
    res.writeHead(302, { location: keyed(req.url, pageKey(root)), "cache-control": "no-store" });
    res.end();
    return;
  }
  if (key && !own) return plain(404, "Not found");
  res.writeHead(200, { ...pageHeaders(abs, req, own, scripts === true), "content-length": fs.statSync(abs).size });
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
async function startDaemon(socket, env) {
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

/** One request to the service: its answer's status, headers and body, read whole. */
const once = (socket, method, url, body) =>
  new Promise((resolve, reject) => {
    const headers = { "paperboat-pbr": "0", ...(body ? { "content-type": "application/json" } : {}) };
    const req = http.request({ socketPath: socket, method, path: url, headers }, (up) => {
      const parts = [];
      up.on("data", (d) => parts.push(d));
      up.on("end", () => resolve({ status: up.statusCode, body: Buffer.concat(parts).toString() }));
      up.on("error", reject);
    });
    req.on("error", reject);
    req.end(body);
  });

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
 *  then says that name at this computer. A page's own `X-Paperboat-Person-Name` never passes. Call it first in the
 *  server's request handler: it answers true when the request is its own. */
export function pbrRelay(
  server,
  { folder, write = true, readonlyPaths = [".paperboat"], spool, socket, person, env = process.env },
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
        id: once(
          sock,
          "POST",
          "/pbr/0/roots",
          JSON.stringify({ dir, write: writable, readonly_paths: readonlyPaths }),
        ).then((a) => {
          if (a.status === 200) return JSON.parse(a.body).root;
          registered = null;
          const { code: reason = "io", message = "the folder was refused" } = JSON.parse(a.body).error ?? {};
          throw Object.assign(new Error(message), { status: a.status, reason });
        }),
      };
      // the folder before this one is let go of, when the same service still holds it
      before?.id.then((id) => once(sock, "DELETE", `/pbr/0/roots/${id}`)).catch(() => {});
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
    registered?.id.then((id) => once(sock, "DELETE", `/pbr/0/roots/${id}`)).catch(() => {});
    registered = null;
  });

  /** The body of a route that can name kept runs, checked: the app it names must be `spool`. */
  async function spoolOf(route, req) {
    const named = req.method === "POST" && (route === "write" || route === "subset" || route === "export");
    if (!named) return {};
    const body = await readBody(req);
    if (body === null) return { status: 413, message: "the request is over the limit" };
    let asked;
    try {
      const j = JSON.parse(body.toString() || "{}");
      asked = route === "write" ? j.spool : j.source?.spool;
    } catch {
      return { body }; // the service says what is wrong with it
    }
    if (asked !== undefined && asked !== spool) return { status: 403, message: "those kept runs are not this app's" };
    return { body, inSpool: route === "write" && asked !== undefined };
  }

  async function relay(req, res, url) {
    if (!isOwnHost(req)) return sent(res, 421, "refused", "misdirected request");
    const route = url.pathname.slice(PBR_ROUTE.length);
    if (!/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(route)) return sent(res, 404, "missing", "no such route");
    if (route === "roots" || route.startsWith("roots/")) return sent(res, 403, "refused", "the folder is the server's");
    const open = current();
    if (!open.dir) return sent(res, 404, "missing", "no folder is open");
    const checked = await spoolOf(route, req);
    if (checked.status) return sent(res, checked.status, checked.status === 413 ? "limit" : "refused", checked.message);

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

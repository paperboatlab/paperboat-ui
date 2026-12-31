// Server code, Node only, in plain JavaScript (its types are window-server.d.ts): an app server's session in
// paperboatd's list of what runs (paperboat docs/control.md, "What runs") and the count of its windows. A page says it
// is there (holdWindow.ts), the server says the number on, and paperboatd ends the session, with all it started, once
// the last window has been closed for a moment. The entry is this process's connection to paperboatd: it is there while
// the process lives, however it ends.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import net from "node:net";
import path from "node:path";
import { isOwnHost, runtimeDir, startDaemon } from "./app-server.js";
import { textSocket } from "./events-server.js";

const WINDOW_PATH = "/__paperboat/window";
// a hidden tab's timers may run once a minute
const SAID_FOR = 150_000;
// how soon what still runs past a window's time away is looked at again
const LOOK_AGAIN = 5000;

/** Settings' "Keep the previous app running", in ms, read as the Launcher reads it. */
const keptFor = (env) =>
  new Promise((resolve) => {
    const read = (error, out) => {
      let minutes;
      try {
        minutes = error ? undefined : JSON.parse(out).keepMinutes;
      } catch {}
      resolve((typeof minutes === "number" && minutes >= 0 && minutes <= 1440 ? minutes : 10) * 60_000);
    };
    execFile(env.PAPERBOAT_BIN || "paperboat", ["settings", "--json"], { env, timeout: 5000 }, read);
  });

/** This process's session, held in paperboatd on a connection that is dialled again for as long as it lasts. */
function holder(env, entry, idle) {
  const socketPath = path.join(runtimeDir(env), "control.sock");
  let connection, timer;
  let windows = 0,
    seen = false,
    sent = 0;
  let closed = false,
    waitForOne = false, // paperboatd was stopped by somebody: it is not started again from here
    pause = 100,
    started = 0;
  const say = (op, args) => connection?.write(`${JSON.stringify({ id: ++sent, op, args })}\n`);
  const dial = () => {
    const socket = net.connect(socketPath);
    socket.unref(); // the server's own listening keeps the process, never this
    let input = "";
    socket.setEncoding("utf8");
    socket.on("connect", () => {
      connection = socket;
      waitForOne = false;
      pause = 100;
      say("session.hold", { ...entry, windows, seen });
    });
    socket.on("data", (some) => {
      const lines = (input + some).split("\n");
      input = lines.pop();
      for (const line of lines) {
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        if (message?.event === "daemon.stopping") waitForOne = true;
        else if (message?.event === "session.idle") idle?.();
      }
    });
    socket.on("error", () => {});
    socket.on("close", () => {
      const was = connection === socket;
      if (was) connection = undefined;
      if (closed) return;
      if (!was && !waitForOne && Date.now() - started > 5000) {
        started = Date.now();
        startDaemon(socketPath, env).catch(() => {}); // no Paperboat here: nothing to be listed in
      }
      timer = setTimeout(dial, pause);
      timer.unref();
      pause = Math.min(pause * 2, 1000);
    });
  };
  dial();
  return {
    /** The server is on another folder now: its entry is said again. */
    project(dir) {
      if (dir === entry.project) return;
      entry.project = dir;
      say("session.hold", { ...entry, windows, seen });
    },
    windows(count) {
      if (count === windows) return;
      windows = count;
      if (count > 0) seen = true;
      say("session.windows", { windows: count });
    },
    close() {
      closed = true;
      clearTimeout(timer);
      connection?.destroy();
    },
  };
}

/** Takes this process's tag, PAPERBOAT_SESSION as it was started with or else a new one, and marks what it starts from
 *  now on, so that it ends with the session. Returns what the entry says of it. */
function takeTag(env) {
  const self = String(process.pid);
  let tag = env.PAPERBOAT_SESSION;
  let own = !!tag && env.PAPERBOAT_SESSION_OWN === self; // by hand, and started again in place
  if (!tag) {
    tag = `hand-${randomBytes(16).toString("hex")}`;
    own = true;
  }
  if (own) env.PAPERBOAT_SESSION_OWN = self;
  env.PAPERBOAT_SESSION = tag;
  env.PAPERBOAT_OWNED = runtimeDir(env);
  // opened for a window where Paperboat said so: it then ends when its last window has closed
  const window = env.PAPERBOAT_SESSION_WINDOW;
  const forWindow = !own && (window === "1" || window === self);
  if (forWindow) env.PAPERBOAT_SESSION_WINDOW = self; // this server's own, and nothing to what it starts
  return { tag, for_window: forWindow };
}

/**
 * The session of the app server on `port`, in the folder `project`, and its windows. Call it before the server starts
 * its first process. Its `request` and `upgrade` take the page's word of its window; `running` says whether something
 * still runs, which keeps a window that went to another app past its time.
 */
export function holdWindows({ app, port, project = "", running, idle, env = process.env }) {
  const folder = typeof project === "function" ? project : () => project;
  const hold =
    process.platform === "win32" // Paperboat lists nothing there
      ? { project() {}, windows() {}, close() {} }
      : holder(
          env,
          {
            id: `${app}-${port}`,
            app,
            project: folder(),
            example: env.PAPERBOAT_EXAMPLE ?? "",
            port,
            url: `http://127.0.0.1:${port}/`,
            log: "",
            started: Math.floor(Date.now() / 1000),
            ...takeTag(env),
          },
          idle,
        );
  const open = new Map(); // a window's socket: its page
  const asked = new Map(); // a page without one: when it last said it is there
  const away = new Map(); // a tab gone to another app: until when it stays counted
  const count = () => open.size + asked.size;
  const said = () => {
    hold.windows(count() + away.size);
    const windows = JSON.stringify({ windows: count() });
    for (const socket of open.keys()) socket.send(windows);
  };
  let looking = false;
  const look = setInterval(async () => {
    hold.project(folder());
    if (looking) return;
    looking = true;
    const now = Date.now();
    let changed = false;
    for (const [page, at] of asked) if (now - at > SAID_FOR) changed = asked.delete(page);
    const over = [...away].filter(([, until]) => until < now).map(([tab]) => tab);
    if (over.length) {
      const goes = await Promise.resolve(running?.()).catch(() => false);
      for (const tab of over) {
        if (!(away.get(tab) < now)) continue; // back meanwhile, or gone again
        if (goes) away.set(tab, now + LOOK_AGAIN);
        else changed = away.delete(tab);
      }
    }
    if (changed) said();
    looking = false;
  }, 1000);
  look.unref();

  /** The page's `page` and `tab` of `req`, when it is this app's page asking for this path. */
  const asking = (req) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== WINDOW_PATH) return null;
    const { origin, host = "" } = req.headers;
    const ours =
      isOwnHost(req) &&
      (origin === undefined || /^https?:\/\/(.+)$/i.exec(origin)?.[1].toLowerCase() === host.toLowerCase());
    const page = url.searchParams.get("page") ?? "";
    return { ours, page: page.length <= 64 ? page : "", tab: (url.searchParams.get("tab") ?? "").slice(0, 64), url };
  };

  return {
    /** The page's plain request: true, having answered it, when it is one. */
    request(req, res) {
      const from = asking(req);
      if (!from) return false;
      const answer = (status, body) => {
        res.writeHead(status, { "content-type": "application/json", "x-content-type-options": "nosniff" });
        res.end(JSON.stringify(body));
      };
      // the header is one no page of another origin can send without being asked about, which nothing here answers
      if (req.method !== "POST" || req.headers["x-paperboat-page"] !== "1" || !from.ours || !from.page) {
        answer(405, {});
        return true;
      }
      const { page, tab, url } = from;
      req.resume();
      void (async () => {
        if (url.searchParams.get("gone")) {
          const kept = url.searchParams.get("away") && tab ? await keptFor(env) : 0;
          let changed = asked.delete(page);
          if (kept > 0) {
            away.set(tab, Date.now() + kept);
            changed = true;
          }
          if (changed) said();
        } else {
          let changed = away.delete(tab);
          if (![...open.values()].includes(page)) {
            changed ||= !asked.has(page);
            asked.set(page, Date.now());
          }
          if (changed) said();
        }
        answer(200, { windows: count() });
      })();
      return true;
    },
    /** The window's socket: true, having taken the upgrade, when it is one. */
    upgrade(req, socket, head) {
      const from = asking(req);
      if (!from) return false;
      if (!from.ours || !from.page) {
        socket.on("error", () => {});
        socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
        return true;
      }
      const taken = textSocket(req, socket, head, () => {
        open.delete(taken);
        said();
      });
      if (!taken) return true;
      open.set(taken, from.page);
      asked.delete(from.page);
      away.delete(from.tab);
      said();
      return true;
    },
    /** The entry goes, as when the process ends. */
    close() {
      clearInterval(look);
      hold.close();
    },
  };
}

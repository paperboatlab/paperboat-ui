// The harness every `*Browser` test shares: a headless Chromium driven over the DevTools protocol, and a test page
// bundled with esbuild beside it. A test opens one with `openChromium`, works through the `Chromium` it returns and
// closes it in a `finally` (or an `after`). Where no Chromium is installed (`CHROME` names one) the tests skip:
// `skip: NO_CHROMIUM`.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { describe } from "../src/commands/keys.ts";

/** Where a browser may be: `CHROME`, the names on the path, and on a Mac the apps in /Applications (paperboat-ui#245). */
export const chromiumCandidates = (platform: NodeJS.Platform = process.platform, chrome = process.env.CHROME) => [
  chrome,
  "chromium-browser",
  "chromium",
  "google-chrome",
  "google-chrome-stable",
  ...(platform === "darwin"
    ? [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
      ]
    : []),
];

/** The Chromium binary the browser tests use: the first of `chromiumCandidates` that runs. */
export const CHROMIUM = chromiumCandidates().find(
  (b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0,
);

/** A Mac: the kit shows ⌘ and Option there, and its command keys take ⌘. */
export const MAC = process.platform === "darwin";
/** A key as the page shows it here: "Ctrl Shift C", "⌘ Shift C" on a Mac (the kit's describe). */
export const shownKeys = (keys: string) => describe(keys, MAC);

/** A browser test's `skip`: the reason it skips when no Chromium is installed, else false. */
export const NO_CHROMIUM = !CHROMIUM && "no Chromium";

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// `node --test` runs each file in a process of its own, and a killed runner leaves that one running, with its browser:
// a file whose runner is gone ends too, and its browser with it (`--remote-debugging-pipe` below).
if (process.env.NODE_TEST_CONTEXT) {
  const runner = process.ppid;
  setInterval(() => process.ppid !== runner && process.exit(1), 500).unref();
}

/** The DevTools protocol's modifier bits, for `key`. */
export const ALT = 1,
  CTRL = 2,
  META = 4,
  SHIFT = 8;
/** The command key: Ctrl, ⌘ on a Mac (a chord's `ctrl`, CodeMirror's Mod). Ctrl itself stays Ctrl (Vim's Ctrl-r). */
export const MOD = MAC ? META : CTRL;

// The code and Windows key code of the named keys the tests press; a letter or digit is worked out, other characters
// go without a code.
const KEYS: Record<string, [string, number]> = {
  Alt: ["AltLeft", 18],
  ArrowDown: ["ArrowDown", 40],
  ArrowLeft: ["ArrowLeft", 37],
  ArrowRight: ["ArrowRight", 39],
  ArrowUp: ["ArrowUp", 38],
  Backspace: ["Backspace", 8],
  Control: ["ControlLeft", 17],
  Delete: ["Delete", 46],
  End: ["End", 35],
  Enter: ["Enter", 13],
  Escape: ["Escape", 27],
  F1: ["F1", 112],
  F10: ["F10", 121],
  Home: ["Home", 36],
  Meta: ["MetaLeft", 91],
  PageDown: ["PageDown", 34],
  PageUp: ["PageUp", 33],
  Tab: ["Tab", 9],
};

function keyEvent(key: string, modifiers: number) {
  const named = KEYS[key];
  const code = named?.[0] ?? (/^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : "");
  const text = key === "Enter" ? "\r" : key.length === 1 ? key : undefined;
  return {
    key,
    code: code || undefined,
    modifiers,
    windowsVirtualKeyCode: named?.[1] ?? key.toUpperCase().charCodeAt(0),
    // what the key types: nothing with Ctrl or Alt held, as in a real window
    text: modifiers & (ALT | CTRL | META) ? undefined : text,
    unmodifiedText: text,
  };
}

export type ChromiumOptions = {
  /** The window's size; the page's viewport until `resize`. */
  width?: number;
  height?: number;
  /** More command-line switches. */
  args?: string[];
};

export type PageOptions = {
  /** Put in the page's `<head>`, after the bundle's stylesheet. */
  head?: string;
  /** The `<body>`'s style. */
  body?: string;
  /** The root `<div>`'s style. */
  root?: string;
};

export type Chromium = {
  /** The test's own folder, under `node_modules/.cache` (not /tmp, a shared tmpfs); removed on `close`. */
  dir: string;
  /** A DevTools protocol call; its result. */
  send: (method: string, params?: object) => Promise<any>;
  /** Hears the protocol's events of one name from now on: one listener a name. */
  on: (method: string, hear: (params: any) => void) => void;
  /** Evaluates an expression in the page (awaiting a promise) and returns its value; fails the test if it throws. */
  ev: <T = unknown>(expression: string) => Promise<T>;
  /** Waits until the expression is truthy, checking every `every` ms, at most `tries` times; whether it became so. */
  until: (expression: string, tries?: number, every?: number) => Promise<boolean>;
  /** Bundles a `.tsx` entry into the test's folder and writes `page.html` around it; its file URL. */
  bundle: (entry: string, page?: PageOptions) => Promise<string>;
  /** Opens a URL and waits for the page to load. */
  navigate: (url: string) => Promise<void>;
  /** Sets the viewport's size. */
  resize: (width: number, height: number, deviceScaleFactor?: number) => Promise<void>;
  /** Waits until no CSS transition or animation runs on the page (a panel's slide, a fade), at most `ms`. */
  settle: (ms?: number) => Promise<void>;
  /** Plays an element's opening animation again: its box and opacity in the first frame, and once it is over. */
  opening: (selector: string) => Promise<Record<"first" | "last", { box: number[]; opacity: number }>>;
  /** The middle of the element an expression finds, once a pointer reaches it there: its box the same for three frames,
   *  on top and not hidden. A canvas draws a block first at zoom 1 and hidden, and only then where it belongs. */
  middle: (element: string, ms?: number) => Promise<[number, number]>;
  /** A left click at a point of the viewport. */
  click: (x: number, y: number) => Promise<void>;
  /** A key pressed and let go: Chromium's own keydown (with the text it types) and keyup. */
  key: (key: string, modifiers?: number) => Promise<void>;
  /** Only the keydown, or only the keyup, of a key held while others are pressed. */
  keyDown: (key: string, modifiers?: number) => Promise<void>;
  keyUp: (key: string, modifiers?: number) => Promise<void>;
  /** The viewport as a PNG, base64. */
  shot: () => Promise<string>;
  /** Writes a screenshot (base64 PNG) as `<name>.png` into the folder an environment variable names, if it is set. */
  save: (env: string, name: string, png: string) => void;
  /** Closes the socket, kills Chromium and removes the folder. */
  close: () => Promise<void>;
};

/** Starts a headless Chromium with its own profile in a fresh folder named after the test, and connects to its page. */
export async function openChromium(name: string, options: ChromiumOptions = {}): Promise<Chromium> {
  assert.ok(CHROMIUM, "no Chromium");
  mkdirSync("node_modules/.cache", { recursive: true });
  const dir = mkdtempSync(resolve(`node_modules/.cache/${name}-`));
  const size = options.width ? [`--window-size=${options.width},${options.height ?? 760}`] : [];
  const chrome: ChildProcess = spawn(
    CHROMIUM,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      // nothing is sent over it: Chromium ends once the pipe closes, as it does when this process ends, however it does
      "--remote-debugging-pipe",
      `--user-data-dir=${join(dir, "profile")}`,
      ...size,
      "--no-first-run",
      "--no-sandbox",
      // a Mac's GPU canvas draws the same frame a pixel apart from one time to the next: the pixel checks need the CPU's
      ...(MAC ? ["--disable-accelerated-2d-canvas"] : []),
      ...(options.args ?? []),
      "about:blank",
    ],
    // its own process group, killed whole: google-chrome is a script that starts the browser. 3 and 4 are the pipe
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], detached: true },
  );
  let ws: WebSocket | undefined;
  const close = async () => {
    ws?.close();
    try {
      process.kill(-(chrome.pid as number), "SIGKILL");
    } catch {
      /* gone already */
    }
    await sleep(300);
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  try {
    let port = "";
    for (let i = 0; i < 300 && !port; i++) {
      await sleep(100);
      const f = join(dir, "profile/DevToolsActivePort");
      if (existsSync(f)) port = readFileSync(f, "utf8").split("\n")[0];
    }
    assert.ok(port, "Chromium started");
    const targets: { type: string; webSocketDebuggerUrl: string }[] = await (
      await fetch(`http://127.0.0.1:${port}/json`)
    ).json();
    const page = targets.find((t) => t.type === "page");
    assert.ok(page, "Chromium has a page");
    const sock = (ws = new WebSocket(page.webSocketDebuggerUrl));
    await new Promise((r) => {
      sock.onopen = r;
    });
    return connect(dir, sock, close);
  } catch (e) {
    await close();
    throw e;
  }
}

function connect(dir: string, sock: WebSocket, close: () => Promise<void>): Chromium {
  let id = 0;
  const pending = new Map<number, (message: { result?: any; error?: { message: string } }) => void>();
  const heard = new Map<string, (params: any) => void>();
  sock.onmessage = (m) => {
    const d = JSON.parse(String(m.data));
    if (d.method) return heard.get(d.method)?.(d.params);
    pending.get(d.id)?.(d);
    pending.delete(d.id);
  };
  const send = async (method: string, params = {}) => {
    const reply = await new Promise<{ result?: any; error?: { message: string } }>((r) => {
      pending.set(++id, r);
      sock.send(JSON.stringify({ id, method, params }));
    });
    assert.ok(!reply.error, `${method}: ${reply.error?.message}`);
    return reply.result;
  };
  const ev = async <T>(expression: string): Promise<T> => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    assert.ok(!r.exceptionDetails, JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  // `ev` for a wait. A page that moves itself on (the join page, into its hub) takes an unanswered question with it, and
  // the browser says so in the answer's place: the page that came is asked instead. Any other error fails at once.
  const awaited = async <T>(expression: string): Promise<T> => {
    for (let moves = 0; ; moves++) {
      try {
        return await ev<T>(expression);
      } catch (e) {
        const moved = (e as Error).message === "Runtime.evaluate: Inspected target navigated or closed";
        if (!moved || moves === 10) throw e;
        await sleep(100);
      }
    }
  };
  const until = async (expression: string, tries = 50, every = 100) => {
    for (let i = 0; i < tries; i++) {
      if (await awaited(expression)) return true;
      await sleep(every);
    }
    return false;
  };
  const press = (type: string, key: string, modifiers = 0) => {
    const e = keyEvent(key, modifiers);
    // a key that types nothing goes down raw, as Chromium sends Alt in a real window
    if (type === "keyDown" && key === "Alt") return send("Input.dispatchKeyEvent", { ...e, type: "rawKeyDown" });
    if (type === "keyUp") return send("Input.dispatchKeyEvent", { ...e, type, text: undefined });
    return send("Input.dispatchKeyEvent", { ...e, type });
  };
  return {
    dir,
    send,
    on: (method, hear) => void heard.set(method, hear),
    ev,
    until,
    async bundle(entry, page = {}) {
      await build({
        entryPoints: [entry],
        bundle: true,
        format: "iife",
        outdir: dir,
        jsx: "automatic",
        logLevel: "silent",
        loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".svg": "file", ".webp": "file", ".png": "file" },
      });
      const out = basename(entry).replace(/\.tsx?$/, "");
      writeFileSync(
        join(dir, "page.html"),
        `<!doctype html><link rel="stylesheet" href="${out}.css">${page.head ?? ""}` +
          `<body style="${page.body ?? "margin:0"}"><div id="root"${page.root ? ` style="${page.root}"` : ""}></div><script src="${out}.js"></script>`,
      );
      return pathToFileURL(join(dir, "page.html")).href;
    },
    async navigate(url) {
      await send("Page.navigate", { url });
      await until('document.readyState === "complete"', 100, 50);
    },
    async resize(width, height, deviceScaleFactor = 1) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile: false });
    },
    async settle(ms = 2000) {
      // two frames first, for a change the click or key just made to start its transition
      await awaited("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))");
      // a spinner's endless one never ends, so only those that do count
      const running = `document.getAnimations().some((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity)`;
      await until(`!${running}`, Math.ceil(ms / 50), 50);
    },
    async middle(element, ms = 10_000) {
      const at = await awaited<[number, number] | null>(`(async () => {
        let was = "", same = 0;
        for (const end = performance.now() + ${ms}; performance.now() < end; ) {
          await new Promise((r) => requestAnimationFrame(r));
          const e = ${element}, r = e?.getBoundingClientRect();
          const box = r ? [r.x, r.y, r.width, r.height].join() : "";
          const x = r ? r.x + r.width / 2 : 0, y = r ? r.y + r.height / 2 : 0;
          same = r && box === was && e.contains(document.elementFromPoint(x, y)) ? same + 1 : 0;
          was = box;
          if (same === 3) return [x, y];
        }
        return null;
      })()`);
      assert.ok(at, `stands still where a pointer reaches it: ${element}`);
      return at;
    },
    opening: (selector) =>
      ev(`(() => {
        const e = document.querySelector(${JSON.stringify(selector)});
        const look = () => { const r = e.getBoundingClientRect(); return { box: [r.x, r.y, r.width, r.height], opacity: +getComputedStyle(e).opacity }; };
        e.style.animation = "none"; look(); e.style.animation = "";
        const [plays] = e.getAnimations();
        plays.pause(); plays.currentTime = 0;
        const first = look();
        plays.finish();
        return { first, last: look() };
      })()`),
    async click(x, y) {
      for (const type of ["mousePressed", "mouseReleased"])
        await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, pointerType: "mouse" });
    },
    async key(key, modifiers = 0) {
      await press("keyDown", key, modifiers);
      await press("keyUp", key, modifiers);
    },
    keyDown: (key, modifiers = 0) => press("keyDown", key, modifiers).then(() => undefined),
    keyUp: (key, modifiers = 0) => press("keyUp", key, modifiers).then(() => undefined),
    shot: async () => (await send("Page.captureScreenshot", { format: "png" })).data as string,
    save(env, name, png) {
      const folder = process.env[env];
      if (!folder) return;
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, `${name}.png`), Buffer.from(png, "base64"));
    },
    close,
  };
}

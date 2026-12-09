// Films the note graph on generated hubs, frame by frame (malachite#253): demo/graph.html?frames in headless
// Chromium, one picture per frame, so every step of the layout shows as the page would draw it at 60 frames a
// second. Each film: the opening breath, a note near the middle dragged for a second and held, let go, and the
// rest. With --before <git ref>, the same films with that ref's force layout (src/graph/force.ts) beside this
// one's. Writes PNG frames to <out>/<size>-<theme>/<before|after>/; scripts/graph-gif.py makes the GIFs.
//   node scripts/graph-record.ts [--out dir] [--before main] [--sizes 200,1000,3000] [--themes light,dark]
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { build, type Plugin } from "esbuild";

const { values: o } = parseArgs({
  options: {
    out: { type: "string", default: "node_modules/.cache/graph-record/films" },
    before: { type: "string" },
    sizes: { type: "string", default: "200,1000,3000" },
    themes: { type: "string", default: "light,dark" },
  },
});
const browser = [process.env.CHROME, "chromium-browser", "chromium", "google-chrome", "google-chrome-stable"].find(
  (b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0,
);
if (!browser) throw new Error("no Chromium (set CHROME)");
const W = 800,
  H = 520;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
mkdirSync("node_modules/.cache", { recursive: true });
const dir = mkdtempSync(resolve("node_modules/.cache/graph-record-"));

/** The demo page built into `to`; with `force`, that file stands in for src/graph/force.ts. */
async function page(to: string, force?: string) {
  const swap: Plugin = {
    name: "force",
    setup(b) {
      if (force) b.onResolve({ filter: /\/force\.ts$/ }, () => ({ path: force }));
    },
  };
  await build({
    entryPoints: ["demo/graph.tsx"],
    bundle: true,
    format: "iife",
    outdir: to,
    jsx: "automatic",
    logLevel: "silent",
    plugins: [swap],
    loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".svg": "file", ".webp": "file", ".png": "file" },
  });
  writeFileSync(
    join(to, "page.html"),
    '<!doctype html><link rel="stylesheet" href="graph.css"><body style="margin:0"><div id="root"></div><script src="graph.js"></script></body>',
  );
  return join(to, "page.html");
}

const pages: [string, string][] = [["after", await page(join(dir, "after"))]];
if (o.before) {
  const file = join(dir, "force.before.ts");
  writeFileSync(file, spawnSync("git", ["show", `${o.before}:src/graph/force.ts`], { encoding: "utf8" }).stdout);
  pages.unshift(["before", await page(join(dir, "before"), file)]);
}

const chrome = spawn(
  browser,
  [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${join(dir, "profile")}`,
    `--window-size=${W},${H}`,
    "--no-first-run",
    "--no-sandbox",
    "--allow-file-access-from-files",
    "about:blank",
  ],
  { stdio: "ignore", detached: true },
);
let ws: WebSocket | undefined;
try {
  let port = "";
  for (let i = 0; i < 300 && !port; i++) {
    await sleep(100);
    const f = join(dir, "profile/DevToolsActivePort");
    if (existsSync(f)) port = readFileSync(f, "utf8").split("\n")[0];
  }
  const targets: { type: string; webSocketDebuggerUrl: string }[] = await (
    await fetch(`http://127.0.0.1:${port}/json`)
  ).json();
  const sock = (ws = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl));
  await new Promise((r) => (sock.onopen = r));
  let id = 0;
  const pending = new Map<number, (v: { result: Record<string, unknown> }) => void>();
  sock.onmessage = (m) => {
    const d = JSON.parse(String(m.data));
    pending.get(d.id)?.(d);
    pending.delete(d.id);
  };
  const send = (method: string, params = {}) =>
    new Promise<{ result: Record<string, unknown> }>((r) => {
      pending.set(++id, r);
      sock.send(JSON.stringify({ id, method, params }));
    });
  const ev = async <T>(expression: string): Promise<T> =>
    (
      (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.result as {
        value: T;
      }
    ).value;
  const mouse = (type: string, x: number, y: number) =>
    send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1 });
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });

  for (const size of o.sizes.split(",").map(Number))
    for (const theme of o.themes.split(","))
      for (const [name, file] of pages) {
        const to = join(o.out, `${size}-${theme}`, name);
        rmSync(to, { recursive: true, force: true });
        mkdirSync(to, { recursive: true });
        await send("Page.navigate", { url: `${pathToFileURL(file).href}?frames&n=${size}&theme=${theme}` });
        for (let i = 0; i < 100 && !(await ev<boolean>("typeof window.frame === 'function'")); i++) await sleep(50);
        await ev("document.fonts.ready.then(() => true)");
        // laid out unseen, a share of each frame
        for (let i = 0; i < 2000 && (await ev<boolean>("(frame(), !!document.querySelector('.note-graph-wait'))")); )
          i++;
        let k = 0;
        const shoot = async (n: number, each?: (i: number) => Promise<unknown>) => {
          for (let i = 0; i < n; i++) {
            await each?.(i);
            await ev("frame()");
            const shot = await send("Page.captureScreenshot", { format: "png" });
            writeFileSync(
              join(to, `${String(k++).padStart(4, "0")}.png`),
              Buffer.from(shot.result.data as string, "base64"),
            );
          }
        };
        await shoot(150); // the breath, to rest
        // a note near the middle: where the pointer turns to a hand
        let at: [number, number] | null = null;
        for (let r = 0; r < 200 && !at; r += 4)
          for (let a = 0; a < 2 * Math.PI && !at; a += 0.4) {
            const x = W / 2 + r * Math.cos(a),
              y = H / 2 + r * Math.sin(a);
            await mouse("mouseMoved", x, y);
            if ((await ev<string>("document.querySelector('canvas').style.cursor")) === "pointer") at = [x, y];
          }
        if (!at) throw new Error("no note under the pointer");
        const [x0, y0] = at;
        await mouse("mousePressed", x0, y0);
        await shoot(60, (i) => mouse("mouseMoved", x0 + (90 * (i + 1)) / 60, y0 + (50 * (i + 1)) / 60));
        await shoot(30); // held still
        await mouse("mouseReleased", x0 + 90, y0 + 50);
        await shoot(180);
        console.log(`${size} ${theme} ${name}: ${k} frames`);
      }
} finally {
  ws?.close();
  try {
    process.kill(-chrome.pid!);
  } catch {
    /* gone */
  }
  rmSync(dir, { recursive: true, force: true });
}

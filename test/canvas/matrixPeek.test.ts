// A matrix caption's values float over the canvas on hover (matrixPeek.page.tsx): over the blocks after it in React
// Flow's order and the wires, though each node is its own stacking context. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const browser = [process.env.CHROME, "chromium-browser", "chromium", "google-chrome", "google-chrome-stable"].find(
  (b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0,
);

test("a matrix caption's hover is drawn over the blocks and wires after it", {
  skip: !browser && "no Chromium",
  timeout: 120_000,
}, async () => {
  mkdirSync("node_modules/.cache", { recursive: true }); // under node_modules, not /tmp (a shared tmpfs)
  const dir = mkdtempSync(resolve("node_modules/.cache/matrix-peek-"));
  const chrome = spawn(
    browser!,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${join(dir, "profile")}`,
      "--window-size=1000,700",
      "--no-first-run",
      "--no-sandbox",
      "about:blank",
    ],
    { stdio: "ignore", detached: true },
  );
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let ws: WebSocket | undefined;
  try {
    await build({
      entryPoints: ["test/canvas/matrixPeek.page.tsx"],
      bundle: true,
      format: "iife",
      outdir: dir,
      jsx: "automatic",
      logLevel: "silent",
      loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".svg": "file" },
    });
    writeFileSync(
      join(dir, "page.html"),
      '<!doctype html><link rel="stylesheet" href="matrixPeek.page.css"><body style="margin:0"><div id="root"></div><script src="matrixPeek.page.js"></script>',
    );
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
    const sock = (ws = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl));
    await new Promise((r) => (sock.onopen = r));
    let id = 0;
    const pending = new Map<number, (v: any) => void>();
    sock.onmessage = (m) => {
      const d = JSON.parse(String(m.data));
      pending.get(d.id)?.(d);
      pending.delete(d.id);
    };
    const send = (method: string, params = {}) =>
      new Promise<any>((r) => {
        pending.set(++id, r);
        sock.send(JSON.stringify({ id, method, params }));
      });
    const ev = async <T>(expression: string): Promise<T> => {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true });
      assert.ok(!r.result.exceptionDetails, JSON.stringify(r.result.exceptionDetails));
      return r.result.result.value;
    };
    await send("Page.navigate", { url: pathToFileURL(join(dir, "page.html")).href });
    const val = `document.querySelector('.react-flow__node[data-id="a"] .plate-val')`;
    for (let i = 0; i < 50 && !(await ev<boolean>(`!!${val}`)); i++) await sleep(100);
    assert.equal(await ev<string>(`${val}.firstChild.textContent`), "[20×30]");
    const [x, y] = await ev<[number, number]>(
      `(() => { const r = ${val}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
    );
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await sleep(200);
    // what is on top across the hover: it takes no pointer, so ask with it taking one, at points over what follows it
    const top = await ev<{ cells: number; over: string[]; covers: string[] }>(`(() => {
      const p = document.querySelector('.react-flow__node[data-id="a"] .plate-peek'), r = p.getBoundingClientRect();
      p.style.pointerEvents = "auto";
      const under = (sel) => [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((b) => b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom);
      const hidden = [];
      for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
        const x = r.left + (r.width * i) / 12, y = r.top + (r.height * j) / 12;
        if (!document.elementFromPoint(x, y)?.closest(".plate-peek")) hidden.push(document.elementFromPoint(x, y)?.className?.baseVal ?? document.elementFromPoint(x, y)?.className);
      }
      p.style.pointerEvents = "";
      return { cells: p.children.length, over: hidden, covers: [under('.react-flow__node:not([data-id="a"])').length + " blocks", under(".react-flow__edge").length + " wires"] };
    })()`);
    assert.equal(top.cells, 64, "8×8: 7 rows and columns of values, then ⋮ and …");
    assert.deepEqual(top.covers, ["3 blocks", "1 wires"], "the hover lies over blocks after it and a wire");
    assert.deepEqual(top.over, [], "nothing after it is drawn over it");
  } finally {
    ws?.close();
    try {
      process.kill(-chrome.pid!);
    } catch {
      /* gone */
    }
    await sleep(300);
    rmSync(dir, { recursive: true, force: true });
  }
});

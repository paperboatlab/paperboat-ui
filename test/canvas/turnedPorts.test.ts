// A plate turned or flipped while wired, in Chromium (turnedPorts.page.tsx): its port squares go where rotateIcon puts
// them, at iconPortPoint, and its wires follow them, at all four rotations with and without a mirror. The plate keeps
// its size when it turns (a square one), so React Flow sees no resize and only CompactBlock can say its ports moved.
// Skipped where no Chromium is installed (CHROME names one).
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { rotateIcon } from "../../src/canvas/geometry.ts";
import { iconPortPoint } from "../../src/canvas/ports.ts";

const browser = [process.env.CHROME, "chromium-browser", "chromium", "google-chrome", "google-chrome-stable"].find(
  (b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0,
);

/** Each wire's ends on screen and the point 4 px along from each; each port square's box and side. */
const MEASURE = `(() => {
  const pt = (p, at) => { const q = p.getPointAtLength(at).matrixTransform(p.getScreenCTM()); return { x: q.x, y: q.y }; };
  const wires = {};
  for (const g of document.querySelectorAll(".react-flow__edge")) {
    const p = g.querySelector("path.react-flow__edge-path"), n = p.getTotalLength();
    wires[g.dataset.id] = { from: pt(p, 0), fromNext: pt(p, 4), to: pt(p, n), toNext: pt(p, n - 4) };
  }
  const ports = {};
  for (const h of document.querySelectorAll(".react-flow__handle")) {
    const r = h.getBoundingClientRect(), node = h.closest(".react-flow__node");
    const plate = node.querySelector(".plate").getBoundingClientRect();
    const side = ["left", "right", "top", "bottom"].find((s) => h.classList.contains("react-flow__handle-" + s));
    (ports[node.dataset.id + "." + h.dataset.handleid] ??= []).push({
      x: r.x + r.width / 2, y: r.y + r.height / 2, hw: r.width / 2, hh: r.height / 2, side,
      onPlate: { x: r.x + r.width / 2 - plate.x, y: r.y + r.height / 2 - plate.y, w: plate.width, h: plate.height },
    });
  }
  return { wires, ports };
})()`;
const OUT = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] } as const;

test("a wired plate turned or flipped: its port squares go round with it and its wires end on them", {
  skip: !browser && "no Chromium",
  timeout: 120_000,
}, async () => {
  mkdirSync("node_modules/.cache", { recursive: true }); // under node_modules, not /tmp (a shared tmpfs)
  const dir = mkdtempSync(resolve("node_modules/.cache/turned-ports-"));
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
      entryPoints: ["test/canvas/turnedPorts.page.tsx"],
      bundle: true,
      format: "iife",
      outdir: dir,
      jsx: "automatic",
      logLevel: "silent",
      loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".svg": "file" },
    });
    writeFileSync(
      join(dir, "page.html"),
      '<!doctype html><link rel="stylesheet" href="turnedPorts.page.css"><body style="margin:0"><div id="root"></div><script src="turnedPorts.page.js"></script>',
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
    const until = async (what: string, expression: string) => {
      for (let i = 0; i < 50; i++) {
        if (await ev<boolean>(`!!(${expression})`)) return;
        await sleep(100);
      }
      assert.fail(`waited for ${what}`);
    };
    const base = {
      g: [],
      ports: [
        { id: "p", class: "Pin", side: "left" as const, at: 50 },
        { id: "n", class: "Pin", side: "right" as const, at: 50 },
      ],
    };
    await send("Page.navigate", { url: pathToFileURL(join(dir, "page.html")).href });
    await until("the plates", `document.querySelectorAll(".react-flow__edge-path").length === 2`);
    for (const rotation of [0, 90, 180, 270] as const)
      for (const mirror of [false, true]) {
        const what = `${rotation}°${mirror ? " mirrored" : ""}`;
        await ev(`window.place(${rotation}, ${mirror})`);
        await sleep(200);
        type Port = {
          x: number;
          y: number;
          hw: number;
          hh: number;
          side: keyof typeof OUT;
          onPlate: { x: number; y: number; w: number; h: number };
        };
        type Pt = { x: number; y: number };
        const seen = await ev<{
          wires: Record<string, { from: Pt; fromNext: Pt; to: Pt; toNext: Pt }>;
          ports: Record<string, Port[]>;
        }>(MEASURE);
        for (const port of rotateIcon(base, { rotation, mirror }).ports!) {
          for (const h of seen.ports[`a.${port.id}`]) {
            assert.equal(h.side, port.side, `${what}: a.${port.id} on the ${port.side}`);
            const want = iconPortPoint({ w: h.onPlate.w - 2, h: h.onPlate.h - 2 }, port.side, port.at); // inside its border
            assert.ok(
              Math.abs(h.onPlate.x - want.x) <= 0.5 && Math.abs(h.onPlate.y - want.y) <= 0.5,
              `${what}: a.${port.id} drawn at ${JSON.stringify(h.onPlate)}, iconPortPoint says ${JSON.stringify(want)}`,
            );
          }
        }
        for (const [id, w] of Object.entries(seen.wires)) {
          const [s, t] = id.split("|");
          for (const [end, at, next] of [
            [s, w.from, w.fromNext],
            [t, w.to, w.toNext],
          ] as const) {
            const h = seen.ports[end][0];
            const off = Math.hypot(Math.max(0, Math.abs(at.x - h.x) - h.hw), Math.max(0, Math.abs(at.y - h.y) - h.hh));
            assert.ok(off <= 1, `${what}: ${id} ends ${off.toFixed(1)} px off ${end}'s square`);
            const [ox, oy] = OUT[h.side];
            assert.ok((next.x - at.x) * ox + (next.y - at.y) * oy > 2, `${what}: ${id} leaves ${end} outwards`);
          }
        }
      }
    await send("Browser.close");
  } finally {
    ws?.close();
    try {
      process.kill(-chrome.pid!, "SIGKILL");
    } catch {
      /* gone already */
    }
    await sleep(300);
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

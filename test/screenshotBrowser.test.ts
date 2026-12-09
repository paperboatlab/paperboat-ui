import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { build } from "esbuild";
import { sceneFromText } from "../src/annotate/core.ts";

// Screenshot and annotate in Chromium, end to end (demo/screenshot.tsx): Alt S, Light and dark, Capture (the browser's
// own tab capture, granted here by --auto-select-tab-capture-source-by-title as a user's Allow would), then in the
// annotate window N and a click on Files puts number 1 on that part; Ctrl S saves the light and dark WebP and the
// scene file, the marks painted in Julix's accent, the scene Shots' with the mark on the part's help id. Retake with
// Files gone: the mark waits for its part and Save waits with it; Keep it where it was lets it save. Skipped where no
// Chromium is installed (CHROME names one).
const browser = [process.env.CHROME, "chromium-browser", "chromium", "google-chrome", "google-chrome-stable"].find(
  (b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0,
);
const TITLE = "Screenshot test";

test("Alt S, capture both themes, a number on Files, Save: two WebP and Shots' scene; Retake keeps it on its part", {
  skip: !browser && "no Chromium",
  timeout: 180_000,
}, async () => {
  mkdirSync("node_modules/.cache", { recursive: true });
  const dir = mkdtempSync(resolve("node_modules/.cache/screenshot-"));
  const chrome = spawn(
    browser as string,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${join(dir, "profile")}`,
      "--window-size=1280,800",
      "--no-first-run",
      "--no-sandbox",
      `--auto-select-tab-capture-source-by-title=${TITLE}`,
      "about:blank",
    ],
    { stdio: "ignore", detached: true },
  );
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let ws: WebSocket | undefined;
  // served over http, as an app's page is: the page reads its own stylesheets to paint the marks in the image
  const TYPES: Record<string, string> = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".woff2": "font/woff2",
  };
  const server = createServer((req, res) => {
    const f = join(dir, (req.url ?? "/").split("?")[0].replace(/^\/+/, "") || "page.html");
    if (!f.startsWith(dir) || !existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(f)] ?? "application/octet-stream" }).end(readFileSync(f));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const http = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    await build({
      entryPoints: ["demo/screenshot.tsx"],
      bundle: true,
      format: "iife",
      outdir: dir,
      jsx: "automatic",
      logLevel: "silent",
      loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".svg": "file", ".webp": "file", ".png": "file" },
    });
    writeFileSync(
      join(dir, "page.html"),
      `<!doctype html><title>${TITLE}</title><link rel="stylesheet" href="screenshot.css"><body style="margin:0;font:var(--size-sm)/1.45 var(--font-sans);color:var(--text)"><div id="root"></div><script src="screenshot.js"></script>`,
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
    const sock = (ws = new WebSocket(
      (targets.find((t) => t.type === "page") as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl,
    ));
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
    const ev = async <T>(expression: string, awaitPromise = false): Promise<T> => {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
      assert.ok(!r.result.exceptionDetails, JSON.stringify(r.result.exceptionDetails));
      return r.result.result.value;
    };
    const until = async (what: string, expression: string, ms = 20_000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await ev<boolean>(expression)) return;
      assert.fail(`waited for ${what}`);
    };
    const ALT = 1,
      CTRL = 2;
    const key = async (k: string, mods = 0) => {
      const named = k.length > 1;
      const code = k === "Enter" ? 13 : k === "Escape" ? 27 : k.toUpperCase().charCodeAt(0);
      const text = k === "Enter" ? "\r" : !named ? k : undefined;
      await send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: k,
        code: named ? k : `Key${k.toUpperCase()}`,
        modifiers: mods,
        windowsVirtualKeyCode: code,
        text: mods ? undefined : text,
        unmodifiedText: text,
      });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, modifiers: mods, windowsVirtualKeyCode: code });
    };
    const clickAt = async (x: number, y: number) => {
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await sleep(50);
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    };
    const centre = (sel: string, text = "") =>
      ev<[number, number] | null>(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) =>
        e.textContent.trim().startsWith(${JSON.stringify(text)})); if (!b) return null; const r = b.getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    const press = async (sel: string, text = "") => {
      const c = await centre(sel, text);
      assert.ok(c, `${sel} ${text} is there`);
      await clickAt(c[0], c[1]);
    };
    // SHOT_UI=<dir>: the states as PNGs, to look at (the PR's screenshots)
    const snap = async (name: string) => {
      if (!process.env.SHOT_UI) return;
      await sleep(250);
      const { result } = await send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(process.env.SHOT_UI, `${name}.png`), Buffer.from(result.data, "base64"));
    };
    const win = `document.querySelector('[role=dialog][aria-label="Screenshot and annotate"]')`;

    await send("Page.enable");
    await send("Page.navigate", { url: `${http}/page.html` });
    await until("the page", `!!document.querySelector('[data-help="files"]')`);
    const files = await ev<[number, number, number, number]>(
      `(() => { const r = document.querySelector('[data-help="files"]').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()`,
    );

    // Alt S: the dialog; Light and dark; Capture
    await key("s", ALT);
    await until("the capture dialog", `!!document.querySelector('[role=dialog][aria-label="Screenshot"]')`);
    await press(".shot-ask button", "Light and dark");
    await snap("1-capture-dialog");
    await press(".shot-ask button", "Capture");
    await until("the annotate window", `!!${win}`);
    assert.equal(await ev("document.documentElement.dataset.theme"), "light", "the window back in its theme");
    // the size the capture had (a tab being shared can lose a pixel row to the browser's own bar)
    const tags = await ev<string[]>(`[...${win}.querySelectorAll(".dialog-head .tag")].map((t) => t.textContent)`);
    assert.equal(tags[0], "Julix");
    const size = (tags[1] ?? "").split(" × ").map(Number) as [number, number];
    assert.ok(size[0] === 1280 && size[1] > 500 && size[1] <= 720, `the window's size: ${tags[1]}`);
    assert.equal(await ev<number>(`${win}.querySelectorAll(".shot-aside [role=radio]").length`), 2, "Light and Dark");

    // N, then a click near Files' top-right corner: the number on that part, at its corner
    await key("n");
    // the browser's own "sharing this tab" bar has gone: the window settles to its height first
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
    await sleep(300);
    const at = await ev<
      [number, number]
    >(`(() => { const r = ${win}.querySelector(".shot-image").getBoundingClientRect();
      const s = r.width / ${size[0]}; return [r.x + ${files[0] + files[2] - 6} * s, r.y + ${files[1] + 6} * s]; })()`);
    await clickAt(at[0], at[1]);
    await until("the mark in the list", `${win}.querySelectorAll(".shot-mark").length === 1`);
    await snap("2-annotate-window");
    assert.equal(await ev<string>(`${win}.querySelector(".shot-mark code").textContent`), 'help "files"');
    assert.ok(await ev<boolean>(`!!${win}.querySelector(".shot-image svg .mark-number")`), "drawn by the kit");

    // Ctrl S: the name, Enter
    await key("s", CTRL);
    await until("the Save dialog", `!!document.querySelector('[role=dialog][aria-label="Save into the open folder"]')`);
    await send("Input.insertText", { text: "run-a-cell" });
    await snap("3-save");
    await key("Enter");
    await until("the files written", "!!window.saved");
    const saved = await ev<{ path: string; type: string; data: string }[]>("window.saved");
    assert.deepEqual(
      saved.map((f) => [f.path, f.type]),
      [
        ["screenshots/run-a-cell-light.webp", "image/webp"],
        ["screenshots/run-a-cell-dark.webp", "image/webp"],
        ["screenshots/run-a-cell.scene.toml", "application/toml"],
      ],
    );
    // each image: the window's size; the light one light and the dark one dark; the number in Julix's accent
    const look = await ev<{ w: number; h: number; ground: number; marker: number[] }[]>(
      `Promise.all(window.saved.slice(0, 2).map(async (f) => { const i = new Image(); i.src = f.data; await i.decode();
        const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d");
        x.drawImage(i, 0, 0); const g = x.getImageData(${size[0] - 40}, 20, 1, 1).data;
        const m = x.getImageData(${Math.round(files[0] + files[2]) - 9}, ${Math.round(files[1])}, 1, 1).data;
        return { w: i.width, h: i.height, ground: (g[0] + g[1] + g[2]) / 3, marker: [m[0], m[1], m[2]] }; }))`,
      true,
    );
    assert.deepEqual(
      look.map((l) => [l.w, l.h]),
      [size, size],
    );
    assert.ok(look[0].ground > 150 && look[1].ground < 90, `light then dark: ${look.map((l) => l.ground)}`);
    if (process.env.SHOT_OUT)
      for (const f of saved)
        writeFileSync(
          join(process.env.SHOT_OUT, f.path.split("/").pop() as string),
          Buffer.from(f.data.split(",")[1], "base64"),
        );
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 24);
    assert.ok(near(look[0].marker, [103, 84, 146]), `the light number in Julix's purple: ${look[0].marker}`);
    assert.ok(near(look[1].marker, [205, 187, 246]), `the dark one in its dark purple: ${look[1].marker}`);
    const toml = decodeURIComponent(escape(atob(saved[2].data.split(",")[1])));
    const scene = sceneFromText(toml, "run-a-cell.scene.toml");
    assert.equal(scene.app, "julix");
    assert.deepEqual(JSON.parse(JSON.stringify(scene.open)), {
      launch: "julix",
      folder: "..",
      wait: { help: "files" },
    });
    assert.deepEqual(JSON.parse(JSON.stringify(scene.marks)), [
      { kind: "number", n: 1, on: { help: "files" }, place: "top-right" },
    ]);
    assert.deepEqual(scene.size, size);

    // Retake with Files gone: the mark waits for its part, and Save with it
    await ev("window.foldFiles()");
    await press(".shot-window .dialog-actions button", "Retake");
    await until("the window again, retaken", `!!${win} && !!${win}.querySelector(".shot-mark.waiting")`);
    assert.match(await ev<string>(`${win}.querySelector(".shot-why").textContent`), /Its part is gone: help "files"/);
    assert.ok(await ev<boolean>(`${win}.querySelector(".dialog-actions .primary").disabled`), "Save waits");
    await snap("4-retake-waiting");
    if (process.env.SHOT_UI) {
      await ev(`document.documentElement.dataset.theme = "dark"`);
      await snap("5-retake-waiting-dark");
      await ev(`document.documentElement.dataset.theme = "light"`);
    }
    await press(".shot-why button", "Keep it where it was");
    await until("the mark kept in pixels", `!${win}.querySelector(".shot-mark.waiting")`);
    assert.equal(await ev<boolean>(`${win}.querySelector(".dialog-actions .primary").disabled`), false);
    assert.match(await ev<string>(`${win}.querySelector(".shot-mark code").textContent`), /^at \d+, \d+$/);

    // New…: A panel, in its theme as it is; on the frozen capture the part under the pointer lights up with its name,
    // a click takes it: the window shows only that part, cut to it by a crop on its help id
    // (a toast from Save or Retake can sit over the window's keys: this one is pressed for itself)
    await ev(
      `[...document.querySelectorAll(".shot-window .dialog-actions button")].find((b) => b.textContent === "New…").click()`,
    );
    await until("the capture dialog again", `!!document.querySelector('[role=dialog][aria-label="Screenshot"]')`);
    await press(".shot-ask button", "A panel");
    await press(".shot-ask button", "Light (as it is)");
    await press(".shot-ask button", "Capture");
    await until("the picker", `!!document.querySelector(".shot-picker")`);
    const panel = await ev<[number, number, number, number]>(
      `(() => { const r = document.querySelector('[data-help="console"]').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()`,
    );
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: panel[0] + 30, y: panel[1] + 30 });
    await until(
      "the part's name",
      `document.querySelector(".shot-picker .shot-hover-name")?.textContent.startsWith("console")`,
    );
    await snap("6-panel-picker");
    await clickAt(panel[0] + 30, panel[1] + 30);
    await until("the window, the panel only", `!!${win} && ${win}.querySelectorAll(".shot-mark").length === 1`);
    assert.equal(await ev<string>(`${win}.querySelector(".shot-mark code").textContent`), 'help "console"');
    const view = await ev<string>(`${win}.querySelector(".shot-image svg").getAttribute("viewBox")`);
    assert.deepEqual(
      view.split(" ").map((v) => Math.round(Number(v))),
      panel.map(Math.round),
      "cut to the panel",
    );
    await snap("7-panel-window");
  } finally {
    ws?.close();
    server.close();
    try {
      process.kill(-(chrome.pid as number), "SIGKILL");
    } catch {
      /* gone already */
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});

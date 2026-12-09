import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

// Focus mode in Chromium (focusMode.page.tsx, paperboat-ui#67): with the focus in the kit's real editor, in Standard,
// Vim (normal and insert) and Helix keys, and the app's own keys binding Ctrl Shift F, Ctrl Shift Enter, Ctrl Enter and
// Shift Enter, and its registry holding Find (Ctrl F) and a command on Ctrl Shift F, a real Ctrl Shift F collapses every
// panel (the rail and the bar stay) and reaches neither the editor, nor its keys, nor any command;
// the same key draws exactly the layout it left, every panel at the same place and size. FOCUS_SHOTS=<dir> also saves
// the light and dark screenshots, before and in focus mode. Skipped where no Chromium is installed (CHROME names one).
const browser = [process.env.CHROME, "chromium-browser", "chromium", "google-chrome", "google-chrome-stable"].find(
  (b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0,
);

type Box = { name: string; cls: string; x: number; y: number; w: number; h: number };

test("Ctrl Shift F in the editor: every panel collapses, and comes back to the pixel; the editor never gets it", {
  skip: !browser && "no Chromium",
  timeout: 180_000,
}, async () => {
  mkdirSync("node_modules/.cache", { recursive: true });
  const dir = mkdtempSync(resolve("node_modules/.cache/focus-mode-"));
  const chrome = spawn(
    browser!,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${join(dir, "profile")}`,
      "--window-size=1280,760",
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
      entryPoints: ["test/focusMode.page.tsx"],
      bundle: true,
      format: "iife",
      outdir: dir,
      jsx: "automatic",
      logLevel: "silent",
      loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".svg": "file", ".webp": "file", ".png": "file" },
    });
    writeFileSync(
      join(dir, "page.html"),
      '<!doctype html><link rel="stylesheet" href="focusMode.page.css"><body style="margin:0;height:100vh"><div id="root" style="height:100%"></div><script src="focusMode.page.js"></script>',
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
    // a real key: Chromium's own keydown (and an Enter's text, which an editor would insert unless the key is stopped)
    const key = async (k: string, mods = 0) => {
      const code = k === "Enter" ? 13 : k === "Escape" ? 27 : k.toUpperCase().charCodeAt(0);
      const text = k === "Enter" ? "\r" : k.length === 1 ? k : undefined;
      await send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: k,
        code: k === "Enter" ? "Enter" : k === "Escape" ? "Escape" : `Key${k.toUpperCase()}`,
        modifiers: mods,
        windowsVirtualKeyCode: code,
        text: mods & 3 ? undefined : text,
        unmodifiedText: text,
      });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, modifiers: mods, windowsVirtualKeyCode: code });
    };
    const CTRL = 2,
      SHIFT = 8;
    const settle = () => sleep(900); // the panels' slide (--slide)
    const boxes = () =>
      ev<
        Box[]
      >(`[...document.querySelectorAll(".rail, .bar, .panel, .split-pane, .bay")].map((e) => { const r = e.getBoundingClientRect();
      return { name: e.getAttribute("aria-label") ?? e.className, cls: e.className, x: r.x, y: r.y, w: r.width, h: r.height }; })`);
    const doc = () =>
      ev<string>('[...document.querySelectorAll(".cm-content .cm-line")].map((l) => l.textContent).join("\\n")');
    const shots = process.env.FOCUS_SHOTS;
    const shot = async (name: string) => {
      if (!shots) return;
      mkdirSync(shots, { recursive: true });
      const r = await send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(shots, `${name}.png`), Buffer.from(r.result.data, "base64"));
    };

    const cases: [string, string, string[]][] = [
      ["standard", "light", []],
      ["vim", "dark", []],
      ["vim", "light", ["i"]],
      ["helix", "light", []],
    ];
    for (const [keys, theme, first] of cases) {
      const what = `${keys}${first.length ? " (insert mode)" : ""}`;
      await send("Page.navigate", { url: `${pathToFileURL(join(dir, "page.html")).href}?keys=${keys}&theme=${theme}` });
      for (let i = 0; i < 50 && !(await ev<number>('document.querySelectorAll(".cm-content").length')); i++)
        await sleep(100);
      await ev('document.querySelector(".cm-content").focus()');
      for (const k of first) await key(k);
      await settle();
      const text = await doc(),
        before = await boxes();
      if (keys === "standard") await shot(`before-${theme}`);

      await key("F", CTRL | SHIFT);
      await settle();
      assert.equal(await ev<boolean>("window.focusOn"), true, `${what}: on`);
      assert.deepEqual(
        await ev<string[]>("window.swallowed"),
        [],
        `${what}: neither the editor's keys nor any command got it`,
      );
      assert.equal(await doc(), text, `${what}: nothing typed`);
      assert.equal(
        await ev<number>('document.querySelectorAll(".cm-search, .cm-panel.cm-search").length'),
        0,
        `${what}: no search panel`,
      );
      assert.equal(
        await ev<boolean>('document.activeElement?.classList.contains("cm-content")'),
        true,
        `${what}: the focus stays in the editor`,
      );
      const on = await boxes();
      const at = (bs: Box[], n: string) => bs.find((b) => b.name === n)!;
      for (const n of ["Files", "Figure 1", "Workspace"])
        assert.ok(
          /\bhidden\b/.test(at(on, n).cls) && at(on, n).w <= 40,
          `${what}: ${n} collapsed to its slim bar (${at(on, n).w} px)`,
        );
      assert.ok(
        /\bhidden\b/.test(at(on, "Console").cls) && at(on, "Console").h < 60,
        `${what}: the Console collapsed to its head`,
      );
      assert.ok(
        at(on, "Pages").w > 0 && on.some((b) => /\bbar\b/.test(b.cls) && b.h > 0),
        `${what}: the rail and the bar stay`,
      );
      assert.ok(
        at(on, "Script").w > at(before, "Script").w + 400 && at(on, "Script").h > at(before, "Script").h + 80,
        `${what}: the script takes the room`,
      );
      if (keys === "standard") await shot(`focus-${theme}`);
      if (keys === "vim" && theme === "dark") {
        await shot("focus-dark");
      }

      await key("Escape");
      await settle();
      assert.equal(await ev<boolean>("window.focusOn"), true, `${what}: Esc doesn't leave`);
      await key("F", CTRL | SHIFT);
      await settle();
      assert.equal(await ev<boolean>("window.focusOn"), false, `${what}: off`);
      const after = await boxes();
      assert.deepEqual(
        after.map((b) => b.name),
        before.map((b) => b.name),
      );
      for (const [i, b] of before.entries())
        for (const k of ["x", "y", "w", "h"] as const)
          assert.ok(Math.abs(after[i][k] - b[k]) < 0.5, `${what}: ${b.name} ${k} ${b[k]} → ${after[i][k]}`);
      assert.deepEqual(
        after.map((b) => b.cls),
        before.map((b) => b.cls),
        `${what}: collapsed as before (the Workspace still)`,
      );
      assert.deepEqual(await ev<string[]>("window.swallowed"), [], what);
      if (keys === "vim" && theme === "dark") await shot("before-dark");
    }
    // the editor's own keys still work: Ctrl Shift Enter (Run all cells), Ctrl Enter and Shift Enter reach the app's
    // bindings, and focus mode stays off
    await key("Enter", CTRL | SHIFT);
    await key("Enter", CTRL);
    await key("Enter", SHIFT);
    assert.deepEqual(await ev<string[]>("window.swallowed"), ["Ctrl Shift Enter", "Ctrl Enter", "Shift Enter"]);
    assert.equal(await ev<boolean>("window.focusOn"), false);
  } finally {
    ws?.close();
    try {
      process.kill(-chrome.pid!, "SIGKILL");
    } catch {
      /* gone already */
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});

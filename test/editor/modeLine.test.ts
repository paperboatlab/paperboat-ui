import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

// Vim's and Helix's status line in Chromium (modeLine.page.tsx): one row under the code, in the editor's flow, and
// still one row while a `:` command is typed. Skipped where no Chromium is installed (CHROME names one).
const browser = [process.env.CHROME, "chromium-browser", "chromium", "google-chrome", "google-chrome-stable"]
  .find((b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0);

test("the mode line is one row under the code, never over it", { skip: !browser && "no Chromium", timeout: 60_000 }, async () => {
  // under node_modules, not /tmp (a shared tmpfs)
  mkdirSync("node_modules/.cache", { recursive: true });
  const dir = mkdtempSync(resolve("node_modules/.cache/mode-line-"));
  const chrome = spawn(browser!, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${join(dir, "profile")}`, "--window-size=1400,600", "--no-first-run", "--no-sandbox", "about:blank"], { stdio: "ignore", detached: true });
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let ws: WebSocket | undefined;
  try {
    await build({
      entryPoints: ["test/editor/modeLine.page.tsx"], bundle: true, format: "iife", outdir: dir, jsx: "automatic", logLevel: "silent",
      loader: { ".woff2": "file", ".woff": "file", ".ttf": "file" },
    });
    writeFileSync(join(dir, "page.html"), '<!doctype html><link rel="stylesheet" href="modeLine.page.css"><body style="margin:0"><div id="root"></div><script src="modeLine.page.js"></script>');

    let port = "";
    for (let i = 0; i < 100 && !port; i++) { await sleep(100); const f = join(dir, "profile/DevToolsActivePort"); if (existsSync(f)) port = readFileSync(f, "utf8").split("\n")[0]; }
    assert.ok(port, "Chromium started");
    const targets: { type: string; webSocketDebuggerUrl: string }[] = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const sock = (ws = new WebSocket(targets.find((t) => t.type === "page")!.webSocketDebuggerUrl));
    await new Promise((r) => (sock.onopen = r));
    let id = 0;
    const pending = new Map<number, (v: any) => void>();
    sock.onmessage = (m) => { const d = JSON.parse(String(m.data)); pending.get(d.id)?.(d); pending.delete(d.id); };
    const send = (method: string, params = {}) => new Promise<any>((r) => { pending.set(++id, r); sock.send(JSON.stringify({ id, method, params })); });
    const ev = async <T>(expression: string): Promise<T> => {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true });
      assert.ok(!r.result.exceptionDetails, JSON.stringify(r.result.exceptionDetails));
      return r.result.result.value;
    };
    const type = async (key: string) => {
      for (const t of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type: t, key, text: t === "keyDown" && key.length === 1 ? key : undefined, windowsVirtualKeyCode: key === "Escape" ? 27 : key.toUpperCase().charCodeAt(0) });
      await sleep(50);
    };

    await send("Page.navigate", { url: pathToFileURL(join(dir, "page.html")).href });
    for (let i = 0; i < 50 && !(await ev<number>('document.querySelectorAll(".cm-panels-bottom").length')); i++) await sleep(100);

    for (const box of ["vim-fixed", "vim-auto", "helix-fixed", "helix-auto"]) {
      // a fixed editor scrolled to its end; a cell left at its top, its end out of sight below (where a sticky
      // line would sit over its code)
      await ev(`(() => { const b = document.getElementById("${box}"); b.querySelector(".cm-content").focus(); b.scrollTop = 0; b.querySelector(".cm-scroller").scrollTop = 1e6; })()`);
      await sleep(300);
      // the mode; a `:` command; a `/` search (to "30", the last line: the code stays scrolled to its end)
      for (const [step, keys] of [["mode", ""], ["command", ":w"], ["search", "/30"]]) {
        for (const k of keys) await type(k);
        const m = await ev<{ panel: number[]; editor: number[]; lastLine: number[]; last: string; typing: boolean; input: number[]; width: number; eight: number; rows: number }>(`(() => {
          const b = document.getElementById("${box}"), r = (e) => { const x = e.getBoundingClientRect(); return [x.top, x.bottom]; };
          const panel = b.querySelector(".cm-panels-bottom"), lines = b.querySelectorAll(".cm-line");
          const items = [...panel.querySelectorAll(".cm-vim-panel > *, .cm-hx-status-panel > *, .cm-hx-command-panel-flex")].filter((e) => e.getClientRects().length && (e.textContent || e.querySelector("input")));
          return { panel: r(panel), editor: r(b.querySelector(".cm-editor")), lastLine: r(lines[lines.length - 1]), last: lines[lines.length - 1].textContent, typing: !!panel.querySelector("input"), input: (() => { const i = panel.querySelector("input")?.getBoundingClientRect(), p = panel.getBoundingClientRect(); return i ? [i.left - p.left, p.right - i.right] : [0, 0]; })(),
            width: panel.querySelector("input")?.getBoundingClientRect().width ?? 0, eight: (() => { const i = panel.querySelector("input"); if (!i) return 0; const c = document.createElement("canvas").getContext("2d"); c.font = getComputedStyle(i).font; return c.measureText("00000000").width; })(), rows: new Set(items.map((e) => { const x = e.getBoundingClientRect(); return Math.round((x.top + x.bottom) / 2); })).size };
        })()`);
        const at = `${box}, ${step}: ${JSON.stringify(m)}`;
        assert.equal(m.typing, step !== "mode", `the \`:\` or \`/\` line open while typed: ${at}`);
        if (m.typing) assert.ok(m.width >= m.eight - 0.5, `room for 8 characters typed: ${at}`);
        assert.equal(m.last, "x30 = 30", `the code's last line in sight: ${at}`);
        assert.equal(m.rows, 1, `one row: ${at}`);
        assert.ok(m.input.every((d) => d >= -0.5), `the \`:\` input inside the row, not past the editor's edge: ${at}`);
        assert.ok(m.panel[1] - m.panel[0] <= 22, `slim: ${at}`);
        assert.ok(m.panel[0] >= m.lastLine[1] - 0.5, `under the last line: ${at}`);
        assert.ok(m.panel[1] <= m.editor[1] + 0.5, `inside the editor: ${at}`);
        await type("Escape");
        await type("Escape");
      }
      if (box.startsWith("vim")) {
        // recording a macro: "recording @a", and the keys typed so far still show beside it
        for (const k of ["q", "a", "d"]) await type(k);
        const shown = await ev<string>(`document.getElementById("${box}").querySelector(".cm-vim-panel").innerText`);
        assert.match(shown, /recording @a\s+d$/, `${box}, recording: ${JSON.stringify(shown)}`);
        for (const k of ["Escape", "q"]) await type(k);
      }
    }
    await send("Browser.close");
  } finally {
    ws?.close();
    // the whole group: google-chrome is a script that starts the browser
    try { process.kill(-chrome.pid!, "SIGKILL"); } catch { /* gone already */ }
    await sleep(300);
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

// Vim's and Helix's status line in Chromium (modeLine.page.tsx): one row under the code, in the editor's flow, and
// still one row while a `:` command, a `/` search or a macro recording is typed, from 200 px down to 100.
// Skipped where no Chromium is installed (CHROME names one).
const browser = [process.env.CHROME, "chromium-browser", "chromium", "google-chrome", "google-chrome-stable"].find(
  (b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0,
);

test("the mode line is one row under the code, never over it", {
  skip: !browser && "no Chromium",
  timeout: 180_000,
}, async () => {
  // under node_modules, not /tmp (a shared tmpfs)
  mkdirSync("node_modules/.cache", { recursive: true });
  const dir = mkdtempSync(resolve("node_modules/.cache/mode-line-"));
  const chrome = spawn(
    browser!,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${join(dir, "profile")}`,
      "--window-size=1400,600",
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
      entryPoints: ["test/editor/modeLine.page.tsx"],
      bundle: true,
      format: "iife",
      outdir: dir,
      jsx: "automatic",
      logLevel: "silent",
      loader: { ".woff2": "file", ".woff": "file", ".ttf": "file" },
    });
    writeFileSync(
      join(dir, "page.html"),
      '<!doctype html><link rel="stylesheet" href="modeLine.page.css"><body style="margin:0"><div id="root"></div><script src="modeLine.page.js"></script>',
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
    const type = async (key: string) => {
      for (const t of ["keyDown", "keyUp"])
        await send("Input.dispatchKeyEvent", {
          type: t,
          key,
          text: t === "keyDown" && key.length === 1 ? key : undefined,
          windowsVirtualKeyCode: key === "Escape" ? 27 : key.toUpperCase().charCodeAt(0),
        });
      await sleep(50);
    };

    // each width a fresh page: 200 px (Julix), 140 px (Julix at 125 %), 120 and 100 px (the narrowest pane)
    for (const px of [200, 140, 120, 100]) {
      await send("Page.navigate", { url: `${pathToFileURL(join(dir, "page.html")).href}?w=${px}` });
      for (let i = 0; i < 50 && !(await ev<number>('document.querySelectorAll(".cm-panels-bottom").length')); i++)
        await sleep(100);
      for (const box of ["vim-fixed", "vim-auto", "helix-fixed", "helix-auto"]) {
        // a fixed editor scrolled to its end; a cell left at its top, its end out of sight below (where a sticky
        // line would sit over its code)
        await ev(
          `(() => { const b = document.getElementById("${box}"); b.querySelector(".cm-content").focus(); b.scrollTop = 0; b.querySelector(".cm-scroller").scrollTop = 1e6; })()`,
        );
        await sleep(300);
        // the mode; a `:` command; a `/` search (to "30", the last line: the code stays scrolled to its end); in Vim,
        // a macro recording with a key typed
        const steps = [
          ["mode", ""],
          ["command", ":w"],
          ["search", "/30"],
          ...(box.startsWith("vim") ? [["recording", "qad"]] : []),
        ];
        for (const [step, keys] of steps) {
          for (const k of keys) await type(k);
          const m = await ev<{
            height: number;
            panel: number[];
            editor: number[];
            lastLine: number[];
            last: string;
            typing: boolean;
            seen: number;
            prompt: number;
            eight: number;
            sticksOut: number;
            text: string;
          }>(`(() => {
            const b = document.getElementById("${box}"), r = (e) => { const x = e.getBoundingClientRect(); return [x.top, x.bottom]; };
            const panel = b.querySelector(".cm-panels-bottom"), lines = b.querySelectorAll(".cm-line"), input = panel.querySelector("input");
            // what shows of a box: inside the row and inside whatever clips it
            const shown = (box, from) => { let { left, right } = box;
              for (let e = from; e && e !== panel.parentElement; e = e.parentElement) if (e === panel || getComputedStyle(e).overflowX !== "visible") { const x = e.getBoundingClientRect(); left = Math.max(left, x.left); right = Math.min(right, x.right); }
              return Math.max(0, right - left); };
            const seen = input ? shown(input.getBoundingClientRect(), input.parentElement) : 0;
            // the prompt before the input: Vim's ":" or "/" (a text node), Helix's ":" or "search:" (a span)
            const before = input?.parentElement.firstChild, range = document.createRange();
            if (before) range.selectNodeContents(before.nodeType === 3 ? input.parentElement : before);
            const prompt = before ? shown(before.nodeType === 3 ? (range.setEnd(before, before.length), range.getBoundingClientRect()) : before.getBoundingClientRect(), before.nodeType === 3 ? input.parentElement : before) : 0;
            const font = input && getComputedStyle(input).font, c = document.createElement("canvas").getContext("2d"); if (font) c.font = font;
            return { height: panel.getBoundingClientRect().height, panel: r(panel), editor: r(b.querySelector(".cm-editor")), lastLine: r(lines[lines.length - 1]), last: lines[lines.length - 1].textContent,
              typing: !!input, seen, prompt, eight: font ? c.measureText("00000000").width : 0, sticksOut: panel.scrollWidth - panel.clientWidth, text: panel.innerText };
          })()`);
          const at = `${px} px, ${box}, ${step}: ${JSON.stringify(m)}`;
          assert.equal(
            m.typing,
            step === "command" || step === "search",
            `the \`:\` or \`/\` line open while typed: ${at}`,
          );
          // 8 characters from 140 px; the narrowest panes keep 3 in sight (the input clipped to the row)
          if (m.typing)
            assert.ok(
              m.seen >= (px >= 140 ? m.eight : (m.eight * 3) / 8) - 0.5,
              `room for the characters typed: ${at}`,
            );
          if (m.typing)
            assert.ok(m.prompt >= m.eight / 8 - 0.5, `the \`:\` or \`/\` in sight before what is typed: ${at}`);
          if (step === "recording")
            assert.match(m.text, /recording @a\s+d$/, `the keys typed beside "recording @a": ${at}`);
          assert.equal(m.last, "x30 = 30", `the code's last line in sight: ${at}`);
          assert.ok(m.height <= 22, `one row (21 px), never two: ${at}`);
          assert.ok(m.sticksOut <= 0, `nothing sticks out of the row: ${at}`);
          assert.ok(m.panel[0] >= m.lastLine[1] - 0.5, `under the last line: ${at}`);
          assert.ok(m.panel[1] <= m.editor[1] + 0.5, `inside the editor: ${at}`);
          for (const k of step === "recording" ? ["Escape", "q"] : ["Escape", "Escape"]) await type(k);
        }
      }
    }
    await send("Browser.close");
  } finally {
    ws?.close();
    // the whole group: google-chrome is a script that starts the browser
    try {
      process.kill(-chrome.pid!, "SIGKILL");
    } catch {
      /* gone already */
    }
    await sleep(300);
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

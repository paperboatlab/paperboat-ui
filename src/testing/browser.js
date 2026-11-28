// @paperboatlab/ui/testing: an app's built page in a headless Chromium, driven over the DevTools protocol, for the
// apps' browser tests (node --test). No dependency: the browser is the system's (CHROME=<binary>, chromium,
// chromium-browser, google-chrome, or the Flatpak org.chromium.Chromium) and Node's own WebSocket. `browser()` is
// null where there is none, so a test can skip. Node only.
// Plain JavaScript (Node strips no types under node_modules), its types in browser.d.ts.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const onPath = (b) => (process.env.PATH ?? "").split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, b)));
function browser() {
  if (process.env.CHROME) return [process.env.CHROME, []];
  for (const b of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]) if (onPath(b)) return [b, []];
  if (onPath("flatpak") && spawnSync("flatpak", ["info", "org.chromium.Chromium"], { stdio: "ignore" }).status === 0) return ["flatpak", ["run", "org.chromium.Chromium"]];
  return null;
}
/** The browser and the processes it started (its group). */
const stop = (proc) => { try { process.kill(-proc.pid, "SIGTERM"); } catch { proc.kill(); } };
const NAMED = {
  Escape: ["Escape", 27],
  Enter: ["Enter", 13, "\r"],
  Tab: ["Tab", 9],
  Backspace: ["Backspace", 8],
  ArrowDown: ["ArrowDown", 40],
  ArrowUp: ["ArrowUp", 38],
  ArrowLeft: ["ArrowLeft", 37],
  ArrowRight: ["ArrowRight", 39]
};
const CODES = { ":": ["Semicolon", 186], ",": ["Comma", 188], ".": ["Period", 190], " ": ["Space", 32], "/": ["Slash", 191], "=": ["Equal", 187] };
async function openPage(url, { width = 1400, height = 900 } = {}) {
  const cmd = browser();
  if (!cmd) throw new Error("no Chromium: set CHROME, or put chromium on PATH");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pb-browser-"));
  const debug = 4e4 + Math.floor(Math.random() * 2e4);
  const proc = spawn(cmd[0], [
    ...cmd[1],
    "--headless=new",
    `--remote-debugging-port=${debug}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    ...process.env.CI ? ["--no-sandbox"] : [],  // CI runners (Ubuntu 24.04) keep user namespaces from the sandbox
    "--no-default-browser-check",
    "--disable-gpu",
    `--window-size=${width},${height}`,
    url
  ], { stdio: "ignore", detached: true });  // its own process group: close() ends its helpers with it
  let ws = "";
  for (let i = 0; i < 160 && !ws; i++) {
    await sleep(250);
    try {
      ws = (await (await fetch(`http://127.0.0.1:${debug}/json`)).json()).find((t) => t.type === "page")?.webSocketDebuggerUrl ?? "";
    } catch {
    }
  }
  if (!ws) {
    stop(proc);
    throw new Error("the browser didn't start");
  }
  const sock = new WebSocket(ws);
  await new Promise((r, j) => {
    sock.onopen = r;
    sock.onerror = j;
  });
  let n = 0;
  const waiting = /* @__PURE__ */ new Map();
  const errors = [];
  sock.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && waiting.has(m.id)) {
      waiting.get(m.id)(m);
      waiting.delete(m.id);
    } else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((r) => {
    const id = ++n;
    waiting.set(id, r);
    sock.send(JSON.stringify({ id, method, params }));
  });
  await send("Runtime.enable");
  const run = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(`${expr}: ${JSON.stringify(r.result.exceptionDetails)}`);
    return r.result?.result?.value;
  };
  const clickAt = async (x, y) => {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  };
  const centre = (find) => run(`(() => { const e = ${find}; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  const page = {
    run,
    errors,
    async until(what, expr, ms = 2e4) {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await run(`!!(${expr})`)) return;
      throw new Error(`timed out waiting for ${what}`);
    },
    async key(key, mods = 0) {
      const named = NAMED[key];
      const [code, keyCode] = named ? [named[0], named[1]] : CODES[key] ?? [/[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : /\d/.test(key) ? `Digit${key}` : key, key.toUpperCase().charCodeAt(0)];
      const text = named ? named[2] : key;
      const typed = !!text && !(mods & 2) && !(mods & 4);
      await send("Input.dispatchKeyEvent", { type: typed ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode: keyCode, modifiers: mods, ...typed ? { text, unmodifiedText: text } : {} });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: keyCode, modifiers: mods });
    },
    async type(text) {
      for (const c of text) {
        await page.key(c, c !== c.toLowerCase() ? 8 : 0);
        await sleep(15);
      }
    },
    async click(selector) {
      const at = await centre(`document.querySelector(${JSON.stringify(selector)})`);
      if (!at) throw new Error(`nothing matches ${selector}`);
      await clickAt(...at);
    },
    async clickText(selector, text) {
      const test = typeof text === "string" ? `t === ${JSON.stringify(text)}` : `${text.toString()}.test(t)`;
      const at = await centre(`[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => { const t = e.textContent.trim(); return ${test}; })`);
      if (!at) throw new Error(`no ${selector} says ${text}`);
      await clickAt(...at);
    },
    async shot(file) {
      const r = await send("Page.captureScreenshot", { format: "png" });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(r.result.data, "base64"));
    },
    async close() {
      sock.close();
      stop(proc);
      await new Promise((r) => {
        if (proc.exitCode !== null) r(null);
        else {
          proc.once("exit", r);
          setTimeout(r, 3e3);
        }
      });
      await sleep(200);  // a helper may still be writing its last files
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a temporary folder left behind */ }
    }
  };
  return page;
}
async function chooseEditorKeys(page, keys, editor = ".cm-content") {
  await page.key(",", 2);
  await page.until("Settings", `document.querySelector('.settings-nav')`);
  await page.clickText(".settings-nav button", /Editor/);
  await page.until("the Keys dropdown", `document.querySelector('button[aria-label="Keys"]')`);
  await page.click('button[aria-label="Keys"]');
  await page.until("the Keys menu", `document.querySelector('.menu[aria-label="Keys"]')`);
  await page.clickText('.menu[aria-label="Keys"] .menu-item > span:first-child', keys);
  await page.until(`Keys: ${keys}`, `document.querySelector('button[aria-label="Keys"]')?.textContent.trim() === ${JSON.stringify(keys)}`);
  await page.key("Escape");
  await page.until("Settings closed", `!document.querySelector('.settings-nav')`);
  await page.run(`document.querySelector(${JSON.stringify(editor)})?.focus()`);
}
const modeLine = (page) => page.run(`(document.querySelector('.cm-vim-panel, .cm-hx-status-panel > span:first-child')?.textContent ?? "").trim()`);
export {
  browser,
  chooseEditorKeys,
  modeLine,
  openPage
};

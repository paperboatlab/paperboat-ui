/// <reference types="node" />
// @paperboatlab/ui/testing: an app's built page in a headless Chromium, driven over the DevTools protocol, for the
// apps' browser tests (node --test). No dependency: the browser is the system's (CHROME=<binary>, chromium,
// chromium-browser, google-chrome, or the Flatpak org.chromium.Chromium) and Node's own WebSocket. `browser()` is
// null where there is none, so a test can skip. Node only.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const onPath = (b: string) => (process.env.PATH ?? "").split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, b)));

/** The browser's command and its leading arguments, or null where there is none. */
export function browser(): [string, string[]] | null {
  if (process.env.CHROME) return [process.env.CHROME, []];
  for (const b of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]) if (onPath(b)) return [b, []];
  if (onPath("flatpak") && spawnSync("flatpak", ["info", "org.chromium.Chromium"], { stdio: "ignore" }).status === 0) return ["flatpak", ["run", "org.chromium.Chromium"]];
  return null;
}

type Result = { result?: { result?: { value?: unknown }; exceptionDetails?: unknown; data?: string } };

export type Page = {
  /** Evaluate `expr` in the page (awaited), its value back. Throws on an exception. */
  run<T = unknown>(expr: string): Promise<T>;
  /** Wait until `expr` is truthy; `what` names it in the timeout's message. */
  until(what: string, expr: string, ms?: number): Promise<void>;
  /** A key, as typed: "a", ":", "Escape", "Enter"; `mods` 1 Alt, 2 Ctrl, 4 Meta, 8 Shift. */
  key(key: string, mods?: number): Promise<void>;
  /** Each character as a key. */
  type(text: string): Promise<void>;
  /** A mouse click at the middle of the first element `selector` matches (where it is, as a user would). */
  click(selector: string): Promise<void>;
  /** A click on the first `selector` whose text is `text`. */
  clickText(selector: string, text: string | RegExp): Promise<void>;
  /** A PNG of the window. */
  shot(file: string): Promise<void>;
  /** Uncaught exceptions the page threw. */
  errors: string[];
  close(): Promise<void>;
};

const NAMED: Record<string, [string, number, string?]> = {
  Escape: ["Escape", 27], Enter: ["Enter", 13, "\r"], Tab: ["Tab", 9], Backspace: ["Backspace", 8],
  ArrowDown: ["ArrowDown", 40], ArrowUp: ["ArrowUp", 38], ArrowLeft: ["ArrowLeft", 37], ArrowRight: ["ArrowRight", 39],
};
const CODES: Record<string, [string, number]> = { ":": ["Semicolon", 186], ",": ["Comma", 188], ".": ["Period", 190], " ": ["Space", 32], "/": ["Slash", 191], "=": ["Equal", 187] };

/** Open `url` in a headless Chromium (a fresh profile, removed on close). */
export async function openPage(url: string, { width = 1400, height = 900 } = {}): Promise<Page> {
  const cmd = browser();
  if (!cmd) throw new Error("no Chromium: set CHROME, or put chromium on PATH");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pb-browser-"));
  const debug = 40000 + Math.floor(Math.random() * 20000);
  const proc: ChildProcess = spawn(cmd[0], [...cmd[1], "--headless=new", `--remote-debugging-port=${debug}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu", `--window-size=${width},${height}`, url], { stdio: "ignore" });
  let ws = "";
  for (let i = 0; i < 160 && !ws; i++) {
    await sleep(250);
    try { ws = ((await (await fetch(`http://127.0.0.1:${debug}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[]).find((t) => t.type === "page")?.webSocketDebuggerUrl ?? ""; } catch { /* not up yet */ }
  }
  if (!ws) { proc.kill(); throw new Error("the browser didn't start"); }
  const sock = new WebSocket(ws);
  await new Promise((r, j) => { sock.onopen = r; sock.onerror = j; });
  let n = 0;
  const waiting = new Map<number, (m: Result) => void>();
  const errors: string[] = [];
  sock.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)!(m); waiting.delete(m.id); }
    else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  };
  const send = (method: string, params: object = {}) => new Promise<Result>((r) => { const id = ++n; waiting.set(id, r); sock.send(JSON.stringify({ id, method, params })); });
  await send("Runtime.enable");
  const run = async <T,>(expr: string): Promise<T> => {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(`${expr}: ${JSON.stringify(r.result.exceptionDetails)}`);
    return r.result?.result?.value as T;
  };
  const clickAt = async (x: number, y: number) => {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  };
  const centre = (find: string) => run<[number, number] | null>(`(() => { const e = ${find}; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
  const page: Page = {
    run, errors,
    async until(what, expr, ms = 20000) {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await run<boolean>(`!!(${expr})`)) return;
      throw new Error(`timed out waiting for ${what}`);
    },
    async key(key, mods = 0) {
      const named = NAMED[key];
      const [code, keyCode] = named ? [named[0], named[1]] : CODES[key] ?? [/[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : /\d/.test(key) ? `Digit${key}` : key, key.toUpperCase().charCodeAt(0)];
      const text = named ? named[2] : key;
      const typed = !!text && !(mods & 2) && !(mods & 4);
      await send("Input.dispatchKeyEvent", { type: typed ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode: keyCode, modifiers: mods, ...(typed ? { text, unmodifiedText: text } : {}) });
      await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: keyCode, modifiers: mods });
    },
    async type(text) { for (const c of text) { await page.key(c, c !== c.toLowerCase() ? 8 : 0); await sleep(15); } },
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
      fs.writeFileSync(file, Buffer.from(r.result!.data!, "base64"));
    },
    async close() {
      sock.close();
      proc.kill();
      await new Promise((r) => { if (proc.exitCode !== null) r(null); else { proc.once("exit", r); setTimeout(r, 3000); } });
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
  return page;
}

/**
 * As a user picks the editor's keys: Settings (Ctrl ,), its Editor page, the Keys dropdown, then the choice in its
 * menu; Escape closes Settings. Focus is put back in `.cm-content` (the first editor, or `editor`) after.
 */
export async function chooseEditorKeys(page: Page, keys: "Standard" | "Vim" | "Helix", editor = ".cm-content") {
  await page.key(",", 2);
  await page.until("Settings", `document.querySelector('.settings-nav')`);
  await page.clickText(".settings-nav button", /Editor/);
  await page.until("the Keys dropdown", `document.querySelector('button[aria-label="Keys"]')`);
  await page.click('button[aria-label="Keys"]');
  await page.until("the Keys menu", `document.querySelector('.menu[aria-label="Keys"]')`);
  await page.clickText('.menu[aria-label="Keys"] .menu-item', keys);
  await page.until(`Keys: ${keys}`, `document.querySelector('button[aria-label="Keys"]')?.textContent.trim() === ${JSON.stringify(keys)}`);
  await page.key("Escape");
  await page.until("Settings closed", `!document.querySelector('.settings-nav')`);
  await page.run(`document.querySelector(${JSON.stringify(editor)})?.focus()`);
}

/** The text of the editor's mode line (Vim's `--NORMAL--`, Helix's `NOR`), or "" without one. */
export const modeLine = (page: Page) => page.run<string>(`(document.querySelector('.cm-vim-panel, .cm-panels-bottom .cm-panel')?.textContent ?? "").trim()`);

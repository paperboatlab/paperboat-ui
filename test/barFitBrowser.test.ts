import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

// The bar in a narrow window, in Chromium (barFit.page.tsx, a bar as Malachite builds it): at 1440 px, wide enough for
// the full bar, the page is pixel for pixel the one without useBarFit; at 720, 560 and 480 px the bar without it has
// keys past its edge (or the page scrolls sideways), and with it every key is inside the bar and nothing scrolls, loaded
// at that width or narrowed to it, the window keys following their room. An
// icon-only key names itself in the kit's tooltip (its name and keys, no native title); Alt or F10 opens the Menu key. At
// every interface scale a window fits as a Normal one with its room does.
// BAR_SHOTS=<dir> saves the screenshots, before (without) and after (with). Skipped where no Chromium is installed.
const browser = [process.env.CHROME, "chromium-browser", "chromium", "google-chrome", "google-chrome-stable"].find(
  (b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0,
);

/** Every key in view in the bar, and how far past the bar's inner edge the furthest ends; the page's sideways scroll. */
const MEASURE = `(() => {
  const bar = document.querySelector(".win > .bar"), r = bar.getBoundingClientRect(), s = getComputedStyle(bar), zoom = r.width / bar.offsetWidth;
  const edge = r.right - (parseFloat(s.borderRightWidth) + parseFloat(s.paddingRight)) * zoom;
  const keys = [...bar.querySelectorAll("button, .window-keys-room"), ...document.querySelectorAll(".window-keys button")].filter((k) => k.checkVisibility());
  const past = keys.filter((k) => k.getBoundingClientRect().right > Math.min(edge, innerWidth) + 0.5).map((k) => k.getAttribute("aria-label") || k.className);
  return { past, scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth, fit: bar.dataset.fit ?? "" };
})()`;

test("narrow windows: the bar's keys show their icons only so every one fits, and nothing changes where the full bar fits", {
  skip: !browser && "no Chromium",
  timeout: 180_000,
}, async () => {
  mkdirSync("node_modules/.cache", { recursive: true });
  const dir = mkdtempSync(resolve("node_modules/.cache/bar-fit-"));
  const chrome = spawn(
    browser!,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${join(dir, "profile")}`,
      "--window-size=1440,400",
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
      entryPoints: ["test/barFit.page.tsx"],
      bundle: true,
      format: "iife",
      outdir: dir,
      jsx: "automatic",
      logLevel: "silent",
      loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".svg": "file", ".webp": "file", ".png": "file" },
    });
    writeFileSync(
      join(dir, "page.html"),
      '<!doctype html><link rel="stylesheet" href="barFit.page.css"><body style="margin:0;height:100vh"><div id="root" style="height:100%"></div><script src="barFit.page.js"></script>',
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
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      assert.ok(!r.result.exceptionDetails, JSON.stringify(r.result.exceptionDetails));
      return r.result.result.value;
    };
    const shot = async () => (await send("Page.captureScreenshot", { format: "png" })).result.data as string;
    const shots = process.env.BAR_SHOTS;
    const save = (name: string, data: string) => {
      if (shots) {
        mkdirSync(shots, { recursive: true });
        writeFileSync(join(shots, `${name}.png`), Buffer.from(data, "base64"));
      }
    };
    const resize = async (width: number) => {
      await send("Emulation.setDeviceMetricsOverride", { width, height: 400, deviceScaleFactor: 1, mobile: false });
      await sleep(200);
    };
    const open = async (width: number, fit: boolean, theme = "light", more = "") => {
      await resize(width);
      await send("Page.navigate", {
        url: `${pathToFileURL(join(dir, "page.html")).href}?fit=${fit ? 1 : 0}&theme=${theme}${more}`,
      });
      for (let i = 0; i < 50 && !(await ev<number>('document.querySelectorAll(".win > .bar .bend").length')); i++)
        await sleep(100);
      await ev("document.fonts.ready.then(() => true)");
      await sleep(400);
    };
    const measure = () => ev<{ past: string[]; scroll: number; fit: string }>(MEASURE);
    const key = async (k: string, code: string, vk: number, type: "keyDown" | "keyUp" | "both" = "both") => {
      for (const t of type === "both" ? ["keyDown", "keyUp"] : [type])
        await send("Input.dispatchKeyEvent", {
          type: t === "keyDown" && k === "Alt" ? "rawKeyDown" : t,
          key: k,
          code,
          windowsVirtualKeyCode: vk,
          ...(k === "Enter" && t === "keyDown" ? { text: "\r" } : {}),
        });
      await sleep(150);
    };
    const hover = async (selector: string) => {
      const c = await ev<{ x: number; y: number }>(
        `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
      );
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y, pointerType: "mouse" });
      await sleep(900);
    };
    const tip = () => ev<string | null>('document.querySelector(".bar-tip")?.textContent ?? null');

    for (const theme of ["light", "dark"]) {
      await open(1440, false, theme);
      const before = await shot();
      assert.deepEqual(await measure(), { past: [], scroll: 0, fit: "" }, `${theme} at 1440 the full bar fits`);
      await open(1440, true, theme);
      assert.equal((await measure()).fit, "", `${theme} at 1440: the full bar`);
      assert.ok((await shot()) === before, `${theme} at 1440: pixel for pixel the bar without useBarFit`);
      save(`bar-${theme}-1440`, before);
    }

    for (const width of [720, 560, 480]) {
      await open(width, false);
      const was = await measure();
      save(`before-${width}`, await shot());
      assert.ok(
        was.past.length > 0 || was.scroll > 0,
        `without it at ${width} a key is past the bar's edge or the page scrolls (${JSON.stringify(was)})`,
      );
      await open(width, true);
      const now = await measure();
      save(`after-${width}`, await shot());
      assert.deepEqual(now.past, [], `at ${width} every key is inside the bar`);
      assert.equal(now.scroll, 0, `at ${width} nothing scrolls sideways`);
      assert.ok(now.fit === "icons" || now.fit === "icons bare", `at ${width} icons only (${now.fit})`);
    }
    assert.equal((await measure()).fit, "icons bare", "at 480 the wordmark goes too");
    // the same page narrowed step by step: the window keys follow their room as the bar's fit moves it
    await open(1440, true);
    for (const width of [720, 560, 480]) {
      await resize(1440);
      await resize(width);
      const m = await measure();
      assert.deepEqual(
        m.past,
        [],
        `narrowed from 1440 to ${width} (${m.fit}), every key (the window keys too) is inside the bar`,
      );
    }
    assert.equal(await ev('getComputedStyle(document.querySelector(".wm")).display'), "none");

    // every interface scale (scale.ts) in a browser tab, a CSS zoom on the page: a window W px wide at Compact (0.75) has
    // the room of a Normal one W / 0.75 px wide, so it fits as that one does (paperboat-ui#264: at 1440 px Compact
    // showed icons only), and at Large (1.25) the room of one W / 1.25 px wide; every key inside the bar at each, down to
    // the 480 px of room every app fits in (Large at 480 px has 384)
    const normal = new Map<number, string>();
    for (const width of [1920, 1440, 1280, 1152, 960, 800, 768, 720, 640, 600, 576, 480]) {
      await open(width, true);
      normal.set(width, (await measure()).fit);
    }
    for (const scale of [0.75, 1, 1.25]) {
      for (const width of [1440, 960, 720, 600, 480].filter((w) => w / scale >= 480)) {
        await open(width, true, "light", `&scale=${scale}`);
        const m = await measure();
        assert.deepEqual(m.past, [], `at scale ${scale}, ${width} px: every key is inside the bar (${m.fit})`);
        assert.equal(m.scroll, 0, `at scale ${scale}, ${width} px: nothing scrolls sideways`);
        assert.equal(
          m.fit,
          normal.get(width / scale),
          `at scale ${scale}, ${width} px fits as a Normal window ${width / scale} px wide`,
        );
      }
    }
    await open(1440, true, "light", "&scale=0.75");
    assert.equal((await measure()).fit, "", "Compact at 1440 px: the full bar, its labels");

    // the tooltips: a key's name and keys, never a native title; the aria-label stays
    await open(720, true);
    assert.equal((await measure()).fit, "icons");
    await hover(".split-key > .key:first-child");
    assert.equal(await tip(), "New noteCtrl N", "New note's tooltip, its name and its keys");
    assert.equal(await ev('document.querySelector(".split-key > .key").getAttribute("aria-label")'), "New note");
    save("tip-720", await shot());
    await hover(".panels-key > .key, .key[aria-label='Panels: show or hide']");
    assert.equal(await tip(), "Panels: show or hide", "the Panels key's tooltip");
    assert.equal(
      await ev(`document.querySelector(".key[aria-label='Panels: show or hide']").hasAttribute("title")`),
      false,
      "no native title beside it",
    );
    const check = `document.querySelector(".bend > .key.sm")`;
    assert.deepEqual(
      await ev(
        `[${check}.getAttribute("aria-label"), ${check}.textContent, ${check}.querySelector(".bar-label").getBoundingClientRect().width <= 1]`,
      ),
      ["Check", "Check", true],
      "a key's label goes from view, its name kept for a screen reader as in the full bar, as its aria-label",
    );
    await hover(".bend > .key.sm");
    assert.equal(await tip(), "Check the modelCtrl Shift C");
    await hover(".ws-well");
    assert.equal(await tip(), "Hub: Lab notebook · switch, connect or close", "the well names its hub");
    assert.equal(
      await ev('document.querySelector(".ws-well").getAttribute("aria-label")'),
      "Hub: Lab notebook · switch, connect or close",
      "its name out of view, the well keeps one for a screen reader",
    );
    await hover(".menubar-key .key");
    assert.equal(await tip(), "MenuAlt", "the Menu key's tooltip");
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 700, y: 300, pointerType: "mouse" });
    await sleep(100);
    assert.equal(await tip(), null, "leaving the key hides it");

    // the keyboard: Alt alone opens the Menu key, its first menu focused; → opens File; Enter runs its first item
    const menu = () =>
      ev<string | null>('document.querySelector(".pop-float .menu")?.getAttribute("aria-label") ?? null');
    await key("Alt", "AltLeft", 18);
    assert.equal(await menu(), "Menu", "Alt opens the Menu key");
    assert.equal(await ev("document.activeElement?.textContent"), "File");
    await key("ArrowRight", "ArrowRight", 39);
    await key("Enter", "Enter", 13);
    assert.equal(await ev("window.ran"), "file.new", "File › New note ran");
    assert.equal(await menu(), null, "and the menu closed");
    await key("F10", "F10", 121);
    assert.equal(await menu(), "Menu", "F10 opens it too");
    await key("Escape", "Escape", 27);
    assert.equal(await menu(), null, "Esc closes it");
    assert.equal(
      await ev('document.activeElement?.getAttribute("aria-label")'),
      "Menu",
      "the focus back on the Menu key",
    );
    // Alt as part of a chord opens nothing
    await key("Alt", "AltLeft", 18, "keyDown");
    await key("x", "KeyX", 88);
    await key("Alt", "AltLeft", 18, "keyUp");
    assert.equal(await menu(), null, "Alt X opens nothing");

    // an app's own folds come first, in order (the well shrinks, then the view switch shows its pictures), the kit's
    // after them; at 1440 still the full bar
    await open(1440, true, "light", "&folds=1");
    assert.equal((await measure()).fit, "");
    assert.equal(await ev('document.querySelectorAll("[data-bar-folded]").length'), 0);
    assert.equal(
      await ev('getComputedStyle(document.querySelector(".seg .bar-icon")).display'),
      "none",
      "no pictures in the full bar",
    );
    const fits: string[] = [];
    let pictures = 0;
    for (let width = 1100; width >= 560; width -= 20) {
      await resize(width);
      const m = await measure();
      assert.deepEqual(m.past, [], `with the app's folds at ${width} every key is inside the bar (${m.fit})`);
      fits.push(m.fit);
      if (m.fit === "fold1 fold2" && !pictures) pictures = width;
    }
    assert.ok(fits.includes("fold1"), `the well's fold alone at some width (${[...new Set(fits)].join(", ")})`);
    assert.ok(pictures, `then the view switch's (${[...new Set(fits)].join(", ")})`);
    assert.equal(fits.at(-1), "fold1 fold2 icons bare", "and the kit's after them");
    await resize(pictures);
    const seg = `document.querySelector(".seg button[aria-checked='true']")`;
    assert.deepEqual(
      await ev(
        `[${seg}.querySelector(".bar-label").getBoundingClientRect().width <= 1, getComputedStyle(${seg}.querySelector(".bar-icon")).display !== "none", ${seg}.textContent, ${seg}.hasAttribute("title"), ${seg}.getAttribute("aria-label")]`,
      ),
      [true, true, "One page", false, "One page"],
      "folded: its picture, its name for a screen reader (its aria-label), its title aside",
    );
    assert.equal(
      await ev('getComputedStyle(document.querySelector(".menubar")).display !== "none"'),
      true,
      "the menus still there",
    );
    await hover(".seg button[aria-checked='true']");
    assert.equal(await tip(), "One page: A page at a time", "the kit's tooltip names it");
    await resize(480);
    assert.equal(await ev('getComputedStyle(document.querySelector(".menubar")).display'), "none");
    assert.deepEqual(
      await ev(
        '[getComputedStyle(document.querySelector(".win")).minWidth, document.querySelector(".win > .bar").dataset.fit]',
      ),
      ["560px", "fold1 fold2 icons bare"],
      "below its least width the window keeps it (the page scrolls)",
    );
    await resize(1440);
    assert.deepEqual(
      await ev(
        `[document.querySelectorAll("[data-bar-folded]").length, ${seg}.getAttribute("title"), ${seg}.hasAttribute("aria-label")]`,
      ),
      [0, "A page at a time", false],
      "unfolded, as it was",
    );

    // wide again: the full bar, the titles back as they were, and Alt opens nothing
    await open(720, true);
    await resize(1440);
    assert.equal((await measure()).fit, "");
    assert.equal(
      await ev(`document.querySelector(".key[aria-label='Panels: show or hide']").getAttribute("title")`),
      "Panels: show or hide",
    );
    assert.deepEqual(
      await ev(`[${check}.getAttribute("title"), ${check}.hasAttribute("aria-label")]`),
      ["Check the model (Ctrl Shift C)", false],
      "Check as it was",
    );
    assert.equal(
      await ev('document.querySelector(".ws-well").hasAttribute("aria-label")'),
      false,
      "the well named by its words again",
    );
    await key("Alt", "AltLeft", 18);
    assert.equal(await menu(), null, "the full bar: Alt as before");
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

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

// The main view keeps its width, in Chromium (panelFit.page.tsx, a frame as Julix builds it): at 1440 px, wide enough
// for everything, the page is pixel for pixel the one without usePanelFit; at 1280, 879, 720 and 480 px with every
// panel open, the script keeps its 320 px (or all the room there is once every side panel is a slim bar) and no panel
// covers another, where without it the script is squeezed under its minimum; a folded panel opened again docks if it
// fits, else lies over the script without squeezing it, and a click in the script or Esc folds it again.
// FIT_SHOTS=<dir> saves the screenshots, before (without) and after (with). Skipped where no Chromium is installed.
const browser = [process.env.CHROME, "chromium-browser", "chromium", "google-chrome", "google-chrome-stable"].find(
  (b) => b && spawnSync(b, ["--version"], { stdio: "ignore" }).status === 0,
);

type Box = { name: string; cls: string; x: number; y: number; w: number; h: number };
const MAIN = 320,
  SLIMS = 3 * 38;
const FIXED = (width: number) => (width > 860 ? 52 + 14 : 14) + 3 * 14 + 2 + 2 * 14 + 14; // panelFit.page.tsx

test("narrow windows: the side panels fold so the script keeps its width, and nothing changes where all fit", {
  skip: !browser && "no Chromium",
  timeout: 180_000,
}, async () => {
  mkdirSync("node_modules/.cache", { recursive: true });
  const dir = mkdtempSync(resolve("node_modules/.cache/panel-fit-"));
  const chrome = spawn(
    browser!,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${join(dir, "profile")}`,
      "--window-size=1440,760",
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
      entryPoints: ["test/panelFit.page.tsx"],
      bundle: true,
      format: "iife",
      outdir: dir,
      jsx: "automatic",
      logLevel: "silent",
      loader: { ".woff2": "file", ".woff": "file", ".ttf": "file", ".svg": "file", ".webp": "file", ".png": "file" },
    });
    writeFileSync(
      join(dir, "page.html"),
      '<!doctype html><link rel="stylesheet" href="panelFit.page.css"><body style="margin:0;height:100vh"><div id="root" style="height:100%"></div><script src="panelFit.page.js"></script>',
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
    const settle = () => sleep(900); // the panels' slide (--slide)
    const boxes = () =>
      ev<
        Box[]
      >(`[...document.querySelectorAll(".rail, .bar, .panel, .panel-inner, .split-pane, .bay")].map((e) => { const r = e.getBoundingClientRect();
      return { name: (e.getAttribute("aria-label") ?? e.parentElement?.getAttribute("aria-label") + " card") , cls: e.className, x: r.x, y: r.y, w: r.width, h: r.height }; })`);
    const at = (bs: Box[], n: string) => bs.find((b) => b.name === n)!;
    const shot = async () => (await send("Page.captureScreenshot", { format: "png" })).result.data as string;
    const shots = process.env.FIT_SHOTS;
    const save = (name: string, data: string) => {
      if (shots) {
        mkdirSync(shots, { recursive: true });
        writeFileSync(join(shots, `${name}.png`), Buffer.from(data, "base64"));
      }
    };
    const open = async (width: number, fit: boolean, theme = "light", more = "") => {
      await send("Emulation.setDeviceMetricsOverride", { width, height: 760, deviceScaleFactor: 1, mobile: false });
      await send("Page.navigate", {
        url: `${pathToFileURL(join(dir, "page.html")).href}?fit=${fit ? 1 : 0}&theme=${theme}${more}`,
      });
      for (let i = 0; i < 50 && !(await ev<number>('document.querySelectorAll("#script").length')); i++)
        await sleep(100);
      await ev("document.fonts.ready.then(() => true)");
      await settle();
    };
    const click = async (x: number, y: number) => {
      for (const type of ["mousePressed", "mouseReleased"])
        await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, pointerType: "mouse" });
    };
    const clickOn = async (b: Box) => click(b.x + b.w / 2, b.y + Math.min(b.h / 2, 120));
    // two cards side by side in the row overlap when one starts before the other ends (a slim bar is a card too)
    const overlaps = (bs: Box[]) => {
      const row = ["Files", "Workspace"].map((n) => at(bs, n)).concat(bs.filter((b) => /\bbay\b/.test(b.cls)));
      const bay = [at(bs, "Script"), at(bs, "Figure 1")];
      const out: string[] = [];
      for (const set of [row, bay])
        for (const a of set)
          for (const b of set) if (a !== b && a.x < b.x && a.x + a.w > b.x + 0.5) out.push(`${a.name} over ${b.name}`);
      return out;
    };

    for (const theme of ["light", "dark"]) {
      // wide enough for everything: the same pixels with and without it
      await open(1440, false, theme);
      const before = await shot();
      await open(1440, true, theme);
      assert.deepEqual(await ev("window.fit"), { folded: [], overlay: null }, `${theme} at 1440: nothing folds`);
      assert.ok((await shot()) === before, `${theme} at 1440: pixel for pixel the page without usePanelFit`);
      save(`fit-${theme}-1440`, before);
    }

    for (const width of [1280, 879, 720, 480]) {
      await open(width, false);
      const was = await boxes();
      save(`before-${width}`, await shot());
      assert.ok(
        at(was, "Script").w < MAIN || overlaps(was).length > 0,
        `without it at ${width} the script is squeezed (${at(was, "Script").w} px) or a panel covers another`,
      );
      await open(width, true);
      const now = await boxes();
      save(`after-${width}`, await shot());
      const room = width - FIXED(width);
      assert.ok(
        at(now, "Script").w >= Math.min(MAIN, room - SLIMS) - 0.5,
        `at ${width} the script keeps ${MAIN} px or all there is (${at(now, "Script").w} px)`,
      );
      assert.deepEqual(overlaps(now), [], `at ${width} no panel covers another`);
      assert.ok(at(now, "Script").w > at(was, "Script").w, `at ${width} the script is wider than without it`);
    }

    // 1280: the Workspace folds (the Figure and Files fit); opened again it docks, Files (opened before it) folding instead
    await open(1280, true);
    assert.deepEqual(await ev("window.fit"), { folded: ["r"], overlay: null });
    await clickOn(at(await boxes(), "Workspace"));
    await settle();
    assert.deepEqual(await ev("window.fit"), { folded: ["l"], overlay: null }, "the Workspace docks, Files folds");
    assert.deepEqual(overlaps(await boxes()), []);

    // 720: nothing fits beside the script; a folded panel opened again lies over it, the script keeping its width
    await open(720, true);
    assert.deepEqual(await ev("window.fit"), { folded: ["f", "l", "r"], overlay: null });
    const still = await boxes();
    await clickOn(at(still, "Workspace"));
    await settle();
    let over = await boxes();
    assert.equal((await ev<{ overlay: string }>("window.fit")).overlay, "r", "the Workspace lies over the script");
    assert.equal(at(over, "Script").w, at(still, "Script").w, "the script isn't squeezed");
    const card = at(over, "Workspace card");
    assert.ok(
      Math.abs(card.w - 300) <= 2 && card.x < at(over, "Script").x + at(over, "Script").w,
      `the Workspace card at its width over the script (${JSON.stringify(card)})`,
    );
    save("overlay-720", await shot());
    await clickOn(at(over, "Script"));
    await settle();
    assert.deepEqual(
      await ev("window.fit"),
      { folded: ["f", "l", "r"], overlay: null },
      "a click in the script folds it again",
    );
    await clickOn(at(await boxes(), "Files"));
    await settle();
    over = await boxes();
    assert.equal((await ev<{ overlay: string }>("window.fit")).overlay, "l", "Files lies over the script");
    assert.ok(Math.abs(at(over, "Files card").x - at(over, "Files").x) <= 1, "from the left edge");
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await settle();
    assert.equal((await ev<{ overlay: string | null }>("window.fit")).overlay, null, "Esc folds it again");
    assert.equal(
      await ev("document.activeElement?.getAttribute('aria-label')"),
      "Show Files",
      "the focus back on Files' slim bar",
    );
    const key = (k: string, code: string, vk: number) =>
      Promise.all(
        ["keyDown", "keyUp"].map((type) =>
          send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk }),
        ),
      );
    // the focus goes into the overlay
    await clickOn(at(await boxes(), "Figure 1"));
    await settle();
    assert.equal((await ev<{ overlay: string }>("window.fit")).overlay, "f");
    assert.ok(
      await ev("!!document.activeElement?.closest('[aria-label=\"Figure 1\"]')"),
      "the focus in the Figure's card",
    );
    // its hide key hides it: the user closed it, so it stays hidden once the window is wide again
    await ev(`document.querySelector('[aria-label="Figure 1"] .hide-key').click()`);
    await settle();
    assert.deepEqual(await ev("window.fit"), { folded: ["l", "r"], overlay: null }, "the hide key hides the Figure");
    assert.equal(await ev("window.user.f"), true, "and the user's layout says so");

    // widening again: the layout the user had, every panel open but the one they hid
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 760, deviceScaleFactor: 1, mobile: false });
    await settle();
    assert.deepEqual(await ev("window.fit"), { folded: [], overlay: null }, "wide again, every panel docked");
    assert.deepEqual(
      await ev("window.user"),
      { l: false, f: true, b: false, r: false },
      "the Figure the user hid stays hidden",
    );

    // a look at a panel the user had hidden: Esc puts it back hidden, so widening reopens nothing they closed
    await send("Emulation.setDeviceMetricsOverride", { width: 720, height: 760, deviceScaleFactor: 1, mobile: false });
    await settle();
    await clickOn(at(await boxes(), "Figure 1"));
    await settle();
    assert.equal((await ev<{ overlay: string }>("window.fit")).overlay, "f", "the Figure lies over the script");
    await key("Escape", "Escape", 27);
    await settle();
    assert.equal((await ev<{ overlay: string | null }>("window.fit")).overlay, null);
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 760, deviceScaleFactor: 1, mobile: false });
    await settle();
    assert.deepEqual(
      await ev("window.user"),
      { l: false, f: true, b: false, r: false },
      "wide again, the Figure still hidden",
    );
    // opened over the script and the window widened while it is: the user opened it, and it docks
    await send("Emulation.setDeviceMetricsOverride", { width: 720, height: 760, deviceScaleFactor: 1, mobile: false });
    await settle();
    await clickOn(at(await boxes(), "Figure 1"));
    await settle();
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 760, deviceScaleFactor: 1, mobile: false });
    await settle();
    assert.deepEqual(await ev("window.fit"), { folded: [], overlay: null });
    assert.deepEqual(await ev("window.user"), { l: false, f: false, b: false, r: false }, "the Figure opened, docked");
    const resize = async (width: number) => {
      await send("Emulation.setDeviceMetricsOverride", { width, height: 760, deviceScaleFactor: 1, mobile: false });
      await settle();
    };
    const esc = async () => {
      await key("Escape", "Escape", 27);
      await settle();
    };

    // a look is not a change: a panel looked at and put away doesn't become the one opened last, so widening brings
    // back the layout the window had (the Workspace folded, Files and the Figure docked), not Files folded instead
    await open(1280, true);
    assert.deepEqual(await ev("window.fit"), { folded: ["r"], overlay: null });
    await resize(720);
    await clickOn(at(await boxes(), "Workspace"));
    await settle();
    assert.equal((await ev<{ overlay: string }>("window.fit")).overlay, "r");
    await esc();
    await resize(1280);
    assert.deepEqual(
      await ev("window.fit"),
      { folded: ["r"], overlay: null },
      "after a look, the same layout as before it",
    );
    // the same with a click in the script to put it away
    await resize(720);
    await clickOn(at(await boxes(), "Workspace"));
    await settle();
    await clickOn(at(await boxes(), "Script"));
    await settle();
    await resize(1280);
    assert.deepEqual(
      await ev("window.fit"),
      { folded: ["r"], overlay: null },
      "after a look put away with a click, the same layout",
    );
    // kept open while the window widens, it is the user's: it docks and stays, Files folding as before
    await resize(720);
    await clickOn(at(await boxes(), "Workspace"));
    await settle();
    await resize(1280);
    assert.deepEqual(await ev("window.fit"), { folded: ["l"], overlay: null }, "kept open: the Workspace docks");

    // an overlay that isn't at the window's edge (the Figure, the Workspace's slim bar to its right) stays inside the
    // window, and however wide, it leaves some of the main view showing: a click there folds it
    await open(1280, true);
    await ev("window.setFig(440), true");
    await settle();
    await resize(480);
    await clickOn(at(await boxes(), "Figure 1"));
    await settle();
    assert.equal((await ev<{ overlay: string }>("window.fit")).overlay, "f");
    let bs = await boxes();
    const fig = at(bs, "Figure 1 card"),
      script = at(bs, "Script");
    save("overlay-figure-480", await shot());
    assert.ok(fig.x >= 14 - 0.5, `the Figure's card inside the window (x ${fig.x})`);
    assert.ok(fig.x + fig.w <= at(bs, "Figure 1").x + at(bs, "Figure 1").w + 1.5, "still anchored at its slim bar");
    assert.ok(
      fig.x >= script.x + 48 - 0.5,
      `some of the script still shows beside it (card at ${fig.x}, script at ${script.x})`,
    );
    await click(script.x + 20, script.y + 60);
    await settle();
    assert.equal(
      (await ev<{ overlay: string | null }>("window.fit")).overlay,
      null,
      "a click in what shows of the script folds it",
    );
    // Files from the left edge: the same cap on its right side
    await clickOn(at(await boxes(), "Files"));
    await settle();
    bs = await boxes();
    assert.ok(
      at(bs, "Files card").x + at(bs, "Files card").w <= at(bs, "Script").x + at(bs, "Script").w - 48 + 0.5,
      "Files leaves some of the script showing",
    );
    await esc();

    // a canvas on screen (its keys on the window): Esc folds the overlay first, and only the next one reaches the canvas
    await open(720, true, "light", "&canvas=1");
    await clickOn(at(await boxes(), "Workspace"));
    await settle();
    assert.equal((await ev<{ overlay: string }>("window.fit")).overlay, "r");
    await esc();
    assert.equal(
      (await ev<{ overlay: string | null }>("window.fit")).overlay,
      null,
      "Esc in the card folds it, a canvas on screen or not",
    );
    assert.equal(await ev("window.escapes"), 0, "the canvas didn't take that Esc");
    await esc();
    assert.equal(await ev("window.escapes"), 1, "the next Esc reaches the canvas");
    // opened from the main view (a key there), the focus stays in the main view: Esc there folds it too
    await ev("document.getElementById('sbtn').focus(), window.show('r'), true");
    await settle();
    assert.equal((await ev<{ overlay: string }>("window.fit")).overlay, "r");
    assert.equal(await ev("document.activeElement?.id"), "sbtn");
    await esc();
    assert.equal((await ev<{ overlay: string | null }>("window.fit")).overlay, null, "Esc in the main view folds it");
    assert.equal(await ev("window.escapes"), 1, "and doesn't reach the canvas");
    await esc();
    assert.equal(await ev("window.escapes"), 2);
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

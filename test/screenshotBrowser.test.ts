import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { test } from "node:test";
import { sceneFromText } from "../src/annotate/core.ts";
import { MAC, MOD, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// Screenshot and annotate in Chromium, end to end (demo/screenshot.tsx): the command, Light and dark, Capture (the browser's
// own tab capture, granted here by --auto-select-tab-capture-source-by-title as a user's Allow would), then in the
// annotate window N and a click near Files' corner puts number 1 there by hand, B and Ctrl (⌘) and a click on Files put a
// box on that part; Ctrl S saves the light and dark WebP and the scene file, the marks painted in Julix's accent, the
// scene Shots' with the number in pixels and the box on the part's help id. Retake with Files gone: the box waits for its
// part and Save waits with it, the number stays where it was; Keep it where it was lets it save. Skipped where no
// Chromium is installed (CHROME names one).
const TITLE = "Screenshot test";

test("capture both themes, a number by hand and a box on Files, Save: two WebP and Shots' scene; Retake", {
  skip: NO_CHROMIUM,
  timeout: 180_000,
}, async () => {
  const chrome = await openChromium("screenshot", {
    width: 1280,
    height: 800,
    args: [`--auto-select-tab-capture-source-by-title=${TITLE}`],
  });
  const { dir, send, ev } = chrome;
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
    await chrome.bundle("demo/screenshot.tsx", {
      head: `<title>${TITLE}</title>`,
      body: "margin:0;font:var(--size-sm)/1.45 var(--font-sans);color:var(--text)",
    });
    const until = async (what: string, expression: string, ms = 20_000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await ev<boolean>(expression)) return;
      assert.fail(`waited for ${what}`);
    };
    const key = (k: string, mods = 0) => chrome.key(k, mods);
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
    // a choice in the capture dialog, pressed once the dialog has settled and waited on until it is the one checked:
    // a click while the dialog still moves in can land beside its button
    const choose = async (text: string) => {
      await chrome.settle();
      await press(".shot-ask button", text);
      await until(
        `${text} checked`,
        `[...document.querySelectorAll(".shot-ask [aria-checked=true]")].some((b) => b.textContent.trim().startsWith(${JSON.stringify(text)}))`,
      );
    };
    // SHOT_UI=<dir>: the states as PNGs, to look at (the PR's screenshots)
    const snap = async (name: string) => {
      if (!process.env.SHOT_UI) return;
      await sleep(250);
      chrome.save("SHOT_UI", name, await chrome.shot());
    };
    const win = `document.querySelector('[role=dialog][aria-label="Screenshot and annotate"]')`;

    await send("Page.enable");
    await send("Page.navigate", { url: `${http}/page.html` });
    await until("the page", `!!document.querySelector('[data-help="files"]')`);
    const files = await ev<[number, number, number, number]>(
      `(() => { const r = document.querySelector('[data-help="files"]').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()`,
    );

    // Screenshot and annotate…: the dialog; Light and dark; Capture
    await press("header button", "Screenshot and annotate");
    await until("the capture dialog", `!!document.querySelector('[role=dialog][aria-label="Screenshot"]')`);
    await choose("Light and dark");
    await snap("1-capture-dialog");
    await press(".shot-ask button", "Capture");
    await until("the annotate window", `!!${win}`);
    assert.equal(await ev("document.documentElement.dataset.theme"), "light", "the window back in its theme");
    // the size the capture had (a tab being shared can lose a pixel row to the browser's own bar)
    const tags = await ev<string[]>(`[...${win}.querySelectorAll(".dialog-head .tag")].map((t) => t.textContent)`);
    assert.equal(tags.length, 1, "the size, and no app name");
    const size = (tags[0] ?? "").split(" × ").map(Number) as [number, number];
    assert.ok(size[0] === 1280 && size[1] > 500 && size[1] <= 720, `the window's size: ${tags[0]}`);
    assert.equal(await ev<number>(`${win}.querySelectorAll(".shot-aside [role=radio]").length`), 2, "Light and Dark");

    // N, then a click near Files' top-right corner: the number right there, by hand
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
    const spot: [number, number] = [Math.round(files[0] + files[2] - 6), Math.round(files[1] + 6)];
    assert.match(await ev<string>(`${win}.querySelector(".shot-mark code").textContent`), /^at \d+, \d+$/);
    assert.ok(await ev<boolean>(`!!${win}.querySelector(".shot-image svg .mark-number")`), "drawn by the kit");
    // B, then Ctrl (⌘) and a click on Files: the box on the part, shown with its name while the key is down
    await key("b");
    const inside = await ev<[number, number]>(
      `(() => { const r = ${win}.querySelector(".shot-image").getBoundingClientRect();
      const s = r.width / ${size[0]}; return [r.x + ${files[0] + files[2] / 2} * s, r.y + ${files[1] + files[3] / 2} * s]; })()`,
    );
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: inside[0], y: inside[1] });
    await chrome.keyDown(MAC ? "Meta" : "Control", MOD);
    await until("the part's name", `!!${win}.querySelector(".shot-hover-name")`);
    await snap("2-annotate-window-key-held");
    for (const type of ["mousePressed", "mouseReleased"])
      await send("Input.dispatchMouseEvent", {
        type,
        x: inside[0],
        y: inside[1],
        button: "left",
        clickCount: 1,
        modifiers: MOD,
      });
    await chrome.keyUp(MAC ? "Meta" : "Control");
    await until("the box in the list", `${win}.querySelectorAll(".shot-mark").length === 2`);
    await snap("2-annotate-window");
    assert.equal(await ev<string>(`${win}.querySelectorAll(".shot-mark code")[1].textContent`), 'help "files"');

    // Ctrl S: the name, Enter
    await key("s", MOD);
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
        const m = x.getImageData(${spot[0] - 8}, ${spot[1]}, 1, 1).data;
        return { w: i.width, h: i.height, ground: (g[0] + g[1] + g[2]) / 3, marker: [m[0], m[1], m[2]] }; }))`,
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
    const [number, boxed] = JSON.parse(JSON.stringify(scene.marks));
    assert.ok(Math.abs(number.at[0] - spot[0]) <= 2 && Math.abs(number.at[1] - spot[1]) <= 2, `by hand: ${number.at}`);
    assert.deepEqual([number.kind, number.n, number.on], ["number", 1, undefined]);
    assert.deepEqual(boxed, { kind: "box", on: { help: "files" } });
    assert.deepEqual(scene.size, size);

    // Retake with Files gone: the box waits for its part, and Save with it; the number stays where it was
    await ev("window.foldFiles()");
    await press(".shot-window .dialog-actions button", "Retake");
    await until("the window again, retaken", `!!${win} && !!${win}.querySelector(".shot-mark.pb-items-waiting")`);
    assert.match(
      await ev<string>(`${win}.querySelector(".shot-mark .pb-items-body").textContent`),
      /Its part is gone: help "files"/,
    );
    assert.equal(await ev<number>(`${win}.querySelectorAll(".shot-mark.pb-items-waiting").length`), 1, "the box only");
    assert.equal(
      await ev<string>(`${win}.querySelector(".shot-mark code").textContent`),
      `at ${number.at[0]}, ${number.at[1]}`,
    );
    assert.ok(await ev<boolean>(`${win}.querySelector(".dialog-actions .primary").disabled`), "Save waits");
    await snap("4-retake-waiting");
    if (process.env.SHOT_UI) {
      await ev(`document.documentElement.dataset.theme = "dark"`);
      await snap("5-retake-waiting-dark");
      await ev(`document.documentElement.dataset.theme = "light"`);
    }
    await press(".shot-mark .pb-items-body button", "Keep it where it was");
    await until("the mark kept in pixels", `!${win}.querySelector(".shot-mark.pb-items-waiting")`);
    assert.equal(await ev<boolean>(`${win}.querySelector(".dialog-actions .primary").disabled`), false);
    assert.match(await ev<string>(`${win}.querySelectorAll(".shot-mark code")[1].textContent`), /^area \d+, /);

    // New…: A panel, in its theme as it is; on the frozen capture the part under the pointer lights up with its name,
    // a click takes it: the window shows only that part, cut to it by a crop on its help id
    // (a toast from Save or Retake can sit over the window's keys: this one is pressed for itself)
    await ev(
      `[...document.querySelectorAll(".shot-window .dialog-actions button")].find((b) => b.textContent === "New…").click()`,
    );
    // the mark was moved since the save: New… asks before it drops it
    await until("the question", `!!document.querySelector('[aria-label="Discard the changes?"]')`);
    await chrome.settle();
    await press('[aria-label="Discard the changes?"] button', "Discard");
    await until("the capture dialog again", `!!document.querySelector('[role=dialog][aria-label="Screenshot"]')`);
    await choose("A panel");
    await choose("Light (as it is)");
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
    // the panel as the capture has it: the picker draws the frozen window, and the box it lights is the part's there. The
    // page itself may have moved since (a Mac's "sharing this tab" bar slides in for the capture and out after it)
    const captured = await ev<[number, number, number, number]>(
      `(() => { const s = document.querySelector(".shot-picker .shot-hover").style; return [s.left, s.top, s.width, s.height].map(parseFloat); })()`,
    );
    await clickAt(captured[0] + 30, captured[1] + 30);
    await until("the window, the panel only", `!!${win} && ${win}.querySelectorAll(".shot-mark").length === 1`);
    assert.equal(await ev<string>(`${win}.querySelector(".shot-mark code").textContent`), 'help "console"');
    const view = await ev<string>(`${win}.querySelector(".shot-image svg").getAttribute("viewBox")`);
    assert.deepEqual(
      view.split(" ").map((v) => Math.round(Number(v))),
      captured.map(Math.round),
      "cut to the panel",
    );
    await snap("7-panel-window");

    // P, a drag over the panel: a pen stroke, one mark more, drawn by the kit; the parts mode still shows its parts
    await key("p");
    const box = await ev<[number, number, number, number]>(
      `(() => { const r = ${win}.querySelector(".shot-image").getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()`,
    );
    const from = [box[0] + box[2] * 0.2, box[1] + box[3] * 0.5];
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from[0], y: from[1] });
    await send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: from[0],
      y: from[1],
      button: "left",
      clickCount: 1,
    });
    for (let i = 1; i <= 12; i++)
      await send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: from[0] + i * box[2] * 0.05,
        y: from[1] + Math.sin(i / 2) * 20,
        button: "left",
        buttons: 1,
      });
    await send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: from[0] + box[2] * 0.6,
      y: from[1] + Math.sin(6) * 20,
      button: "left",
      clickCount: 1,
    });
    await until("the stroke in the list", `${win}.querySelectorAll(".shot-mark").length === 2`);
    assert.equal(await ev<string>(`${win}.querySelectorAll(".shot-mark b")[1].textContent`), "Pen");
    assert.ok(await ev<boolean>(`!!${win}.querySelector(".shot-image svg .mark-pen")`), "drawn by the kit");
    await snap("8-pen");
    if (process.env.SHOT_UI) {
      await ev(`document.documentElement.dataset.theme = "dark"`);
      await snap("9-pen-dark");
    }
  } finally {
    server.close();
    await chrome.close();
  }
});

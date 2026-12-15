import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join } from "node:path";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// The image editor in Chromium (test/imageEditor.page.tsx: a 3000 × 2000 picture, left half red, right half blue): a pen
// stroke drawn with the pointer is in the saved picture's pixels, where it was drawn, at the picture's full resolution;
// it stays on the same spot of the picture when the picture is turned and cropped. Skipped where no Chromium is installed.

let page: Chromium, url: string, server: Server;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("image-editor", { width: 1280, height: 860 });
  await page.bundle("test/imageEditor.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
  // served over http, as an app's page is: the page reads its own stylesheets to paint the marks into the picture
  const types: Record<string, string> = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".woff2": "font/woff2",
  };
  server = createServer((req, res) => {
    const f = join(page.dir, (req.url ?? "/").split("?")[0].replace(/^\/+/, "") || "page.html");
    if (!f.startsWith(page.dir) || !existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" }).end(readFileSync(f));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/page.html`;
});
after(async () => {
  server?.close();
  await page?.close();
});

type Box = { x: number; y: number; w: number; h: number };
const open = async (query = "") => {
  await page.navigate(url + query);
  await page.until('!!document.querySelector(".shot-image svg image")');
  await sleep(300);
};
const press = (label: string) =>
  page.ev(`document.querySelector('[aria-label=${JSON.stringify(label)}], [title=${JSON.stringify(label)}]').click()`);
const tool = (name: string) =>
  page.ev(
    `[...document.querySelectorAll(".shot-tool")].find((b) => b.textContent.startsWith(${JSON.stringify(name)})).click()`,
  );
const stage = () =>
  page.ev<Box>(
    `(() => { const r = document.querySelector(".shot-image").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
  );
/** A drag along `pts` (fractions of the picture as drawn on the stage). */
const draw = async (pts: [number, number][]) => {
  const b = await stage();
  const at = ([fx, fy]: [number, number]) => [b.x + fx * b.w, b.y + fy * b.h];
  const [x0, y0] = at(pts[0]);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0, y: y0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", clickCount: 1 });
  for (const p of pts.slice(1)) {
    const [x, y] = at(p);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
  }
  const [x1, y1] = at(pts[pts.length - 1]);
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y: y1, button: "left", clickCount: 1 });
  await sleep(150);
};
/** SHOT_UI=<dir>: the state as a PNG, to look at (the pull request's pictures). */
const snap = async (name: string) => {
  if (!process.env.SHOT_UI) return;
  await sleep(250);
  page.save("SHOT_UI", name, await page.shot());
};
/** Presses Save and reads the picture it hands over: its size and type; `pixel` then reads one of its pixels. */
const save = async () => {
  await page.ev(
    `[...document.querySelectorAll(".pb-imgedit-foot button")].find((b) => b.textContent.trim() === "Save").click()`,
  );
  assert.ok(await page.until("!!window.saved", 100, 100), "Save handed the picture over");
  return page.ev<{ w: number; h: number; type: string }>(`(async () => {
    const bmp = await createImageBitmap(window.saved.blob);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext("2d").drawImage(bmp, 0, 0);
    window.out = c;
    return { w: bmp.width, h: bmp.height, type: window.saved.blob.type };
  })()`);
};
const pixel = (x: number, y: number) =>
  page.ev<number[]>(`[...window.out.getContext("2d").getImageData(${x}, ${y}, 1, 1).data]`);
const red = ([r, g, b]: number[]) => r > 180 && g < 90 && b < 90;

test("a pen stroke is in the saved picture's pixels, where it was drawn, at its full resolution", options, async () => {
  await open();
  await tool("Pen");
  await press("Large pen");
  await press("Gold ink");
  await draw([
    [0.25, 0.5],
    [0.5, 0.5],
    [0.75, 0.5],
  ]);
  assert.equal(await page.ev(`document.querySelectorAll(".shot-mark").length`), 1, "one stroke, one mark");
  await snap("pen");
  const out = await save();
  if (process.env.SHOT_UI)
    page.save(
      "SHOT_UI",
      "pen-saved",
      await page.ev<string>(`(() => { const s = document.createElement("canvas"); s.width = 750; s.height = 500;
        s.getContext("2d").drawImage(window.out, 0, 0, 750, 500); return s.toDataURL("image/png").split(",")[1]; })()`),
    );
  assert.deepEqual([out.w, out.h, out.type], [3000, 2000, "image/png"], "the picture's own size and type");
  const stroke = await pixel(1500, 1000);
  assert.ok(stroke[0] > 150 && stroke[1] > 120 && stroke[2] < 80, `gold at the middle of the stroke: ${stroke}`);
  assert.deepEqual(await pixel(300, 300), [204, 51, 51, 255], "the picture is untouched away from it");
  assert.deepEqual(await pixel(1400, 1400), [204, 51, 51, 255], "and beside it");
  assert.deepEqual(await pixel(2600, 300), [51, 51, 204, 255]);
});

test("the stroke stays on the same spot of the picture when it is turned and cropped", options, async () => {
  await open();
  await tool("Pen");
  await press("Large pen");
  await press("Red ink");
  await draw([
    [0.25, 0.5],
    [0.5, 0.5],
    [0.75, 0.5],
  ]);
  await press("Rotate right");
  await sleep(500);
  await tool("Crop");
  await page.ev(`[...document.querySelectorAll('[role=radio]')].find((b) => b.textContent === "1:1").click()`);
  await sleep(200);
  const out = await save();
  // turned to 2000 × 3000, then the largest square: 2000 × 2000 from the middle (y 500..2500)
  assert.deepEqual([out.w, out.h], [2000, 2000]);
  const stroke = await pixel(1000, 1000);
  assert.ok(red(stroke), `the turned stroke, now upright through the middle: ${stroke}`);
  assert.ok(!red(await pixel(1500, 1000)), "not where it was before the turn");
  assert.deepEqual(await pixel(500, 100), [204, 51, 51, 255], "the left half of the picture is the top after a turn right");
  assert.deepEqual(await pixel(500, 1900), [51, 51, 204, 255], "and the right half the bottom");
});

test("a JPEG stays a JPEG", options, async () => {
  await open("?type=image/jpeg");
  await tool("Box");
  await draw([
    [0.2, 0.2],
    [0.4, 0.4],
  ]);
  const out = await save();
  assert.deepEqual([out.w, out.h, out.type], [3000, 2000, "image/jpeg"]);
});

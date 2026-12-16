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
  await page.bundle("test/imageEditor.page.tsx", {
    body: "margin:0;height:100vh;font:var(--size-sm)/1.45 var(--font-sans);color:var(--text)",
    root: "height:100%",
  });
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
  await press("Gold colour");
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
  await press("Red colour");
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
  assert.deepEqual(
    await pixel(500, 100),
    [204, 51, 51, 255],
    "the left half of the picture is the top after a turn right",
  );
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

const theme = (t: "light" | "dark") => page.ev(`document.documentElement.dataset.theme = ${JSON.stringify(t)}`);
const type = (i: number, text: string) =>
  page.ev(`(() => { const el = document.querySelectorAll(".shot-mark")[${i}].querySelector("input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(text)});
    el.dispatchEvent(new Event("input", { bubbles: true })); })()`);

for (const look of ["light", "dark"])
  test(
    `every kind of mark, and pen strokes in several sizes and colours, on a picture, ${look} (SHOT_UI: the pictures)`,
    options,
    async () => {
      await open(`?scene&theme=${look}`);
      await page.resize(1280, 760);
      await sleep(300);
      await tool("Focus");
      await draw([
        [0.05, 0.1],
        [0.95, 0.9],
      ]);
      await tool("Box");
      await draw([
        [0.6, 0.16],
        [0.84, 0.44],
      ]);
      await tool("Number");
      await draw([[0.72, 0.3]]);
      await tool("Letter");
      await draw([[0.2, 0.5]]);
      await tool("Text");
      await draw([[0.3, 0.2]]);
      await tool("Redact");
      await draw([
        [0.1, 0.72],
        [0.22, 0.8],
      ]);
      await tool("Arrow");
      await draw(
        Array.from({ length: 24 }, (_, i): [number, number] => [
          0.5 - i * 0.012,
          0.85 - Math.sin(i / 5) * 0.08 - i * 0.012,
        ]),
      );
      await tool("Pen");
      const pens: [string, string, number][] = [
        ["Small pen", "Red colour", 0.56],
        ["Medium pen", "Gold colour", 0.62],
        ["Large pen", "Teal colour", 0.68],
        ["Large pen", "Accent colour", 0.74],
        ["Medium pen", "Ink colour", 0.8],
      ];
      for (const [size, colour, y] of pens) {
        await press(size);
        await press(colour);
        await draw(
          Array.from({ length: 30 }, (_, i): [number, number] => [0.55 + i * 0.012, y + Math.sin(i / 3) * 0.018]),
        );
      }
      await tool("Select");
      await sleep(200);
      const kinds = await page.ev<string[]>(`[...document.querySelectorAll(".shot-mark b")].map((b) => b.textContent)`);
      assert.deepEqual(
        [...new Set(kinds)].sort(),
        ["Arrow", "Box", "Focus", "Letter", "Number", "Pen", "Redact", "Text"],
        "every kind is in the list",
      );
      assert.equal(kinds.filter((k) => k === "Pen").length, 5);
      await type(kinds.indexOf("Text"), "Sunrise");
      await page.ev(`document.activeElement.blur()`);
      await sleep(200);
      await snap(`picture-marks-${look}`);
    },
  );

test(
  "a picture being cropped: the box with its handles, a ratio, the size in pixels (SHOT_UI: the pictures)",
  options,
  async () => {
    await open("?scene");
    await page.resize(1280, 760);
    await sleep(300);
    await tool("Crop");
    await page.ev(`[...document.querySelectorAll('[role=radio]')].find((b) => b.textContent === "16:9").click()`);
    await sleep(200);
    assert.equal(await page.ev(`document.querySelector(".shot-size").textContent`), "1600 × 900");
    assert.equal(await page.ev(`document.querySelector(".pb-imgedit-foot .dialog-foot").textContent`), "1600 × 900");
    await snap("picture-crop-light");
    await open("?scene&theme=dark");
    await tool("Crop");
    await page.ev(`[...document.querySelectorAll('[role=radio]')].find((b) => b.textContent === "16:9").click()`);
    await sleep(200);
    await snap("picture-crop-dark");
    await open("?scene");
    await tool("Crop");
    await page.ev(`[...document.querySelectorAll('[role=radio]')].find((b) => b.textContent === "1:1").click()`);
    await sleep(100);
    const out = await save();
    assert.deepEqual([out.w, out.h], [1000, 1000], "the saved picture is the crop, at the picture's own resolution");
  },
);

test("Select drags a mark of a picture, a text callout included, and one undo puts it back", options, async () => {
  await open("?scene");
  await tool("Text");
  await draw([[0.3, 0.3]]);
  await tool("Select");
  const at = () =>
    page.ev<number[]>(
      `(() => { const e = document.querySelector(".mark-callout").getBoundingClientRect(); return [e.x + 10, e.y + e.height / 2]; })()`,
    );
  const [x, y] = await at();
  const b = await stage();
  await draw([
    [(x - b.x) / b.w, (y - b.y) / b.h],
    [(x - b.x) / b.w + 0.1, (y - b.y) / b.h + 0.1],
  ]);
  const [x2, y2] = await at();
  assert.ok(
    Math.abs(x2 - x - 0.1 * b.w) < 4 && Math.abs(y2 - y - 0.1 * b.h) < 4,
    `moved by the drag: ${x2 - x}, ${y2 - y}`,
  );
  assert.equal(await page.ev(`document.querySelectorAll(".shot-mark").length`), 1, "one mark, moved");
  await page.key("z", process.platform === "darwin" ? 4 : 2);
  const [x3] = await at();
  assert.ok(Math.abs(x3 - x) < 4, "undo put it back in one step");
});

test("a drag released in the same breath as its last move still moves the mark", options, async () => {
  await open("?scene");
  await tool("Text");
  await draw([[0.3, 0.3]]);
  await tool("Select");
  const at = () =>
    page.ev<number[]>(
      `(() => { const e = document.querySelector(".mark-callout").getBoundingClientRect(); return [e.x + 10, e.y + e.height / 2]; })()`,
    );
  const [x, y] = await at();
  // press, then move and release while the page is busy: the events queue and run one after the other with no render
  // between the move and the release (a flick of the pointer)
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await sleep(100);
  void page.ev(`new Promise((r) => { const t = Date.now(); while (Date.now() - t < 500); r(true); })`);
  await sleep(50);
  await Promise.all([
    page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + 40, y: y + 30, button: "left", buttons: 1 }),
    page.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: x + 40,
      y: y + 30,
      button: "left",
      clickCount: 1,
    }),
  ]);
  await sleep(200);
  const [x2, y2] = await at();
  assert.ok(Math.abs(x2 - x - 40) < 4 && Math.abs(y2 - y - 30) < 4, `moved by the flick: ${x2 - x}, ${y2 - y}`);
  assert.equal(await page.ev(`document.querySelectorAll(".shot-mark").length`), 1, "one mark, moved");
});

test("light and dark: the pen's colours follow the theme, and every key has a name", options, async () => {
  await open();
  await tool("Pen");
  const ink = () =>
    page.ev<string[]>(
      `[...document.querySelectorAll(".shot-pen-color i")].map((i) => getComputedStyle(i).backgroundColor)`,
    );
  const light = await ink();
  await theme("dark");
  const dark = await ink();
  assert.equal(new Set(light).size, 5, "five colours");
  assert.notDeepEqual(light, dark, "they follow the theme");
  const unnamed = await page.ev<string[]>(
    `[...document.querySelectorAll(".pb-imgedit button")].filter((b) => !(b.getAttribute("aria-label") || b.title || b.textContent.trim())).map((b) => b.outerHTML)`,
  );
  assert.deepEqual(unnamed, [], "no key without a name");
  // Tab reaches the pen's keys from the tool strip
  await page.ev(`document.querySelector(".shot-tool").focus()`);
  const reached = new Set<string>();
  for (let i = 0; i < 40; i++) {
    await page.key("Tab");
    reached.add(
      await page.ev<string>(`document.activeElement.getAttribute("aria-label") || document.activeElement.title || ""`),
    );
  }
  for (const n of ["Small pen", "Large pen", "Red colour", "Ink colour", "Rotate left", "Rotate right"])
    assert.ok(reached.has(n), `Tab reaches ${n}`);
});

test(
  "the tool strip is one row from 1024 px up, with Rotate and Undo at the end of the options row",
  options,
  async () => {
    for (const width of [1024, 1280, 1440]) {
      await page.resize(width, 760);
      await open();
      for (const t of ["Select", "Pen", "Crop"]) {
        await tool(t);
        const m = await page.ev<{
          tops: number[];
          strip: number;
          end: number;
          options: number;
          rotate: boolean;
        }>(`(() => {
        const r = (e) => e.getBoundingClientRect();
        const tools = [...document.querySelectorAll(".shot-tool")];
        const opt = r(document.querySelector(".shot-options")), end = r(document.querySelector(".shot-tools-end"));
        return { tops: [...new Set(tools.map((b) => r(b).top))], strip: r(document.querySelector(".shot-tools")).height,
          end: end.right, options: opt.right, rotate: !!document.querySelector("[aria-label='Rotate left']") && end.top >= opt.top };
      })()`);
        assert.equal(m.tops.length, 1, `${width} px, ${t}: the ten tools are on one row`);
        assert.ok(m.strip < 40, `${width} px: the strip is one row high (${m.strip})`);
        assert.ok(m.rotate && Math.abs(m.end - m.options) < 2, `${width} px: Rotate and Undo end the options row`);
      }
    }
  },
);

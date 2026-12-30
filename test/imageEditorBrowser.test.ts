import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join } from "node:path";
import { after, before, test } from "node:test";
import { type Chromium, CTRL, ALT, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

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
/** The pen's colour from the wheel's ready colours: the key opened, the swatch pressed, the panel closed with Escape. */
const ready = async (name: string) => {
  await page.ev(`document.querySelector(".pb-color-key").click()`);
  assert.ok(await page.until(`!!document.querySelector(".pop-float .pb-color-swatch")`), "the panel opens");
  await page.ev(`document.querySelector('.pop-float [aria-label=${JSON.stringify(name)}]').click()`);
  await page.key("Escape");
  assert.ok(await page.until(`!document.querySelector(".pop-float")`), "Escape closes it");
};
/** The colour the pen has, from the key's name. */
const penColor = () =>
  page.ev<string>(`document.querySelector(".pb-color-key").getAttribute("aria-label").replace("Colour ", "")`);
const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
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
    `[...document.querySelectorAll(".dialog-head button")].find((b) => b.textContent.trim() === "Save").click()`,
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
/** What the editor says of a save that didn't work, and nothing while it says nothing. */
const said = () => page.ev<string | null>(`document.querySelector('.dialog [role="alert"]')?.textContent ?? null`);
/** Has the write under way fail (`?reject`), and waits for the editor to say why. */
const refuse = async () => {
  assert.ok(await page.until("!!window.refuse", 100, 100), "a write is under way");
  await page.ev("window.refuse(); delete window.refuse");
  assert.ok(await page.until(`!!document.querySelector('.dialog [role="alert"]')`, 100, 100), "it says why");
};
const pixel = (x: number, y: number) =>
  page.ev<number[]>(`[...window.out.getContext("2d").getImageData(${x}, ${y}, 1, 1).data]`);
const red = ([r, g, b]: number[]) => r > 180 && g < 90 && b < 90;

test("a pen stroke is in the saved picture's pixels, where it was drawn, at its full resolution", options, async () => {
  await open();
  await tool("Pen");
  await press("Large pen");
  await ready("Gold");
  const gold = await penColor();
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
  assert.deepEqual(
    await pixel(1500, 1000),
    [...hexRgb(gold), 255],
    `exactly the colour picked, ${gold}, at the stroke's middle`,
  );
  assert.deepEqual(await pixel(300, 300), [204, 51, 51, 255], "the picture is untouched away from it");
  assert.deepEqual(await pixel(1400, 1400), [204, 51, 51, 255], "and beside it");
  assert.deepEqual(await pixel(2600, 300), [51, 51, 204, 255]);
});

test("the stroke stays on the same spot of the picture when it is turned and cropped", options, async () => {
  await open();
  await tool("Pen");
  await press("Large pen");
  await ready("Red");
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

/** A row chosen (its field shows on it alone), and `text` put in the field. */
const type = async (i: number, text: string) => {
  await page.ev(`document.querySelectorAll(".shot-mark")[${i}].click()`);
  await page.ev(`(() => { const el = document.querySelectorAll(".shot-mark")[${i}].querySelector("input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(text)});
    el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
};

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
        ["Small pen", "Red", 0.56],
        ["Medium pen", "Gold", 0.62],
        ["Large pen", "Teal", 0.68],
        ["Large pen", "Accent", 0.74],
        ["Medium pen", "Black", 0.8],
      ];
      for (const [size, colour, y] of pens) {
        await press(size);
        await ready(colour);
        await draw(
          Array.from({ length: 30 }, (_, i): [number, number] => [0.55 + i * 0.012, y + Math.sin(i / 3) * 0.018]),
        );
      }
      await tool("Select");
      await sleep(200);
      const kinds = await page.ev<string[]>(`[...document.querySelectorAll(".shot-mark b")].map((b) => b.textContent)`);
      assert.deepEqual(
        [...new Set(kinds)].sort(),
        ["Arrow", "Box", "Callout", "Focus", "Letter", "Number", "Pen", "Redact"], // a text is named by its words
        "every kind is in the list",
      );
      assert.equal(kinds.filter((k) => k === "Pen").length, 1, "the five strokes in a row are one line");
      assert.equal(await page.ev(`document.querySelector(".shot-pen-run small").textContent`), "5 strokes");
      assert.equal(await page.ev(`document.querySelector(".shot-pen-run").getAttribute("aria-expanded")`), "false");
      await type(kinds.indexOf("Callout"), "Sunrise");
      await page.ev(`document.activeElement.blur()`);
      await sleep(200);
      await snap(`picture-marks-${look}`);
      // opened: each stroke with a small copy of itself and its size
      await page.ev(`document.querySelector(".shot-pen-run").click()`);
      await sleep(200);
      const rows = await page.ev<string[]>(
        `[...document.querySelectorAll('.shot-mark[aria-level="2"] small')].map((c) => c.textContent)`,
      );
      assert.equal(rows.length, 5);
      assert.deepEqual(rows, ["Small pen", "Medium pen", "Large pen", "Large pen", "Medium pen"]);
      await snap(`picture-marks-open-${look}`);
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
    assert.equal(await page.ev(`document.querySelector(".shot-tools-end .shot-size").textContent`), "1600 × 900");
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

test("every key has a name, and Tab reaches the pen's keys", options, async () => {
  await open();
  await tool("Pen");
  const unnamed = await page.ev<string[]>(
    `[...document.querySelectorAll(".dialog button")].filter((b) => !(b.getAttribute("aria-label") || b.title || b.textContent.trim())).map((b) => b.outerHTML)`,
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
  for (const n of ["Small pen", "Large pen", "Rotate left", "Rotate right"])
    assert.ok(reached.has(n), `Tab reaches ${n}`);
  assert.ok(
    [...reached].some((n) => /^Colour #[0-9a-f]{6}$/.test(n)),
    "and the colour key",
  );
});

/** The colour of a stroke as the list shows it: the ink of its small picture. */
const strokeColor = async (i: number) =>
  page.ev<string>(
    `"#" + getComputedStyle(document.querySelectorAll(".shot-mark")[${i}].querySelector(".item-mark path")).stroke
      .match(/[0-9]+/g).map((n) => Number(n).toString(16).padStart(2, "0")).join("")`,
  );

for (const look of ["light", "dark"])
  test(`a picture's stroke is the colour picked, to the pixel, and has no edge, ${look}`, options, async () => {
    await open(`?theme=${look}`);
    await tool("Pen");
    await press("Large pen");
    // a colour that is no ready one: typed into the wheel's code
    await page.ev(`document.querySelector(".pb-color-key").click()`);
    assert.ok(await page.until(`!!document.querySelector(".pop-float input")`));
    await page.ev(
      `(() => { const i = document.querySelector('.pop-float [aria-label="Colour code"]'); i.focus(); i.select(); })()`,
    );
    await page.send("Input.insertText", { text: "#12ab34" });
    await page.key("Escape");
    assert.equal(await penColor(), "#12ab34");
    await draw([
      [0.25, 0.5],
      [0.5, 0.5],
      [0.75, 0.5],
    ]);
    assert.equal(await strokeColor(0), "#12ab34", "the list shows the colour");
    const out = await save();
    // the stroke is 8 × the picture's mark scale wide; the middle line of it is at y 1000
    assert.deepEqual(
      await pixel(1500, 1000),
      [0x12, 0xab, 0x34, 255],
      `the exact colour in the saved picture, ${look}`,
    );
    // beside the stroke, past its half width (4 × 3 × 1.25... a few pixels), the picture itself: no edge on a picture
    const half = Math.round((8 * 1.25 * Math.max(1, Math.max(out.w, out.h) / 1000)) / 2);
    for (const dy of [half + 1, half + 2, half + 3, half + 4]) {
      assert.deepEqual(await pixel(1000, 1000 - dy), [204, 51, 51, 255], `no edge ${dy} px above it`);
      assert.deepEqual(await pixel(1000, 1000 + dy), [204, 51, 51, 255], `no edge ${dy} px below it`);
    }
  });

test("a selected stroke has its line in the editor, and the saved picture has none of it", options, async () => {
  await open();
  await tool("Pen");
  await press("Large pen");
  await ready("Gold");
  await draw([
    [0.25, 0.5],
    [0.5, 0.5],
    [0.75, 0.5],
  ]);
  await tool("Select");
  assert.equal(await page.ev(`document.querySelectorAll(".shot-select").length`), 0, "a new stroke is not selected");
  await draw([[0.5, 0.5]]);
  assert.equal(await page.ev(`document.querySelectorAll(".shot-select").length`), 1, "a press on the stroke picks it");
  assert.equal(await page.ev(`document.querySelector(".shot-opts .shot-label").textContent`), "Selected stroke");
  // on screen: the accent line round the stroke, in the editor's own pixels
  const accent = await page.ev<string>(
    `(() => { const i = document.createElement("i"); i.style.color = "var(--accent)"; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; })()`,
  );
  const lined = await page.ev<boolean>(
    `!!document.querySelector(".shot-select .mark-select-line") && getComputedStyle(document.querySelector(".shot-select .mark-select-line")).stroke === ${JSON.stringify(accent)}`,
  );
  assert.ok(lined, "the line is the accent");
  await snap("picture-selected");
  // saved: the same pixels as when nothing was selected, and the accent nowhere round the stroke
  await save();
  const column = (x: number) =>
    page.ev<number[][]>(
      `Array.from({ length: 160 }, (_, i) => [...window.out.getContext("2d").getImageData(${x}, 920 + i, 1, 1).data])`,
    );
  const withLine = await column(1000);
  await draw([[0.05, 0.05]]);
  assert.equal(
    await page.ev(`document.querySelectorAll(".shot-select").length`),
    0,
    "a press on nothing picks nothing",
  );
  await save();
  assert.deepEqual(withLine, await column(1000), "nothing of the selection is in the saved picture");
  const [ar, ag, ab] = accent.match(/\d+/g)!.map(Number);
  assert.ok(
    withLine.every(([r, g, b]) => Math.abs(r - ar) + Math.abs(g - ag) + Math.abs(b - ab) > 30),
    "no accent pixel round the stroke",
  );
});

test(
  "Escape closes the colour panel and nothing else; a press on the picture closes it as the stroke starts",
  options,
  async () => {
    await open();
    await tool("Pen");
    await page.ev(`document.querySelector(".pb-color-key").click()`);
    assert.ok(await page.until(`!!document.querySelector(".pop-float .pb-color")`), "open");
    await page.key("Escape");
    assert.ok(await page.until(`!document.querySelector(".pop-float")`), "closed");
    assert.equal(
      await page.ev(`document.querySelector(".shot-tool[aria-pressed=true]").textContent`),
      "PenP",
      "the Pen tool stays",
    );
    assert.equal(await page.ev(`!!document.querySelector(".shot-frame")`), true, "and the window");
    assert.equal(
      await page.ev(`document.activeElement === document.querySelector(".pb-color-key")`),
      true,
      "the focus is on the key",
    );
    // open again; a stroke begins on the picture: the panel is gone with the first press and the stroke is drawn
    await page.ev(`document.querySelector(".pb-color-key").click()`);
    assert.ok(await page.until(`!!document.querySelector(".pop-float .pb-color")`));
    await draw([
      [0.7, 0.5],
      [0.8, 0.6],
      [0.9, 0.8],
    ]);
    assert.equal(
      await page.ev(`!!document.querySelector(".pop-float")`),
      false,
      "the panel closed as the stroke began",
    );
    assert.equal(await page.ev(`document.querySelectorAll(".shot-mark").length`), 1, "and the stroke was drawn");
    // now Escape is the window's: the tool goes back to Select
    await page.key("Escape");
    assert.equal(await page.ev(`document.querySelector(".shot-tool[aria-pressed=true]").textContent`), "SelectV");
  },
);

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

test("at 480 px the tools stay off the foot, and the picture and the list have room", options, async () => {
  // as the image editor is opened, and in the screenshot window's dialog
  for (const query of ["", "?shot"])
    for (const height of [700, 681, 680, 400]) {
      const at = `480 × ${height} px${query}`;
      await page.resize(480, height);
      await open(query);
      // the tool's own row is one to three rows high: each key can be pressed, scrolled to if need be, and the foot's too
      for (const t of ["Select", "Pen", "Crop"]) {
        await tool(t);
        const covered = await page.ev<string[]>(`(() => {
          const free = (b) => { const r = b.getBoundingClientRect();
            return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); };
          const editor = document.querySelector(".dialog-body");
          const bar = [...document.querySelectorAll(".dialog-head button:not(:disabled)")].filter((b) => !free(b));
          const keys = [...document.querySelectorAll(".shot-card button:not(:disabled)")].filter((b) => {
            const r = b.getBoundingClientRect(), box = editor.getBoundingClientRect();
            if (r.bottom > box.bottom) editor.scrollTop += r.bottom - box.bottom;
            return !free(b);
          });
          editor.scrollTop = 0;
          return [...bar, ...keys].map((b) => b.textContent || b.getAttribute("aria-label"));
        })()`);
        assert.deepEqual(covered, [], `${at}, ${t}: every key can be pressed`);
      }
      // the picture is whole on its stage, large enough to draw on; a mark lands where the pointer is, scrolled or not
      await tool("Number");
      await page.ev('document.querySelector(".shot-stage").scrollIntoView({ block: "end" })');
      const room = await page.ev<{ stage: number[]; picture: number[] }>(`(() => {
        const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom]; };
        return { stage: box(".shot-stage"), picture: box(".shot-frame") };
      })()`);
      const [x, y, right, bottom] = room.picture;
      assert.ok(x >= room.stage[0] && y >= room.stage[1], `${at}: the picture is whole (${JSON.stringify(room)})`);
      assert.ok(right <= room.stage[2] && bottom <= room.stage[3], `${at}: the picture is whole`);
      assert.ok(right - x >= 220 && bottom - y >= 150, `${at}: it is ${right - x} by ${bottom - y} px`);
      for (const p of [0.2, 0.35, 0.5, 0.65, 0.8]) await draw([[p, 0.5]]);
      const list = await page.ev<{ rows: string[]; last: boolean; own: boolean }>(`(() => {
        const list = document.querySelector(".shot-marks"), rows = [...list.querySelectorAll(".item-row")];
        const last = rows.at(-1); last.scrollIntoView({ block: "nearest" });
        const r = last.getBoundingClientRect();
        return { rows: rows.map((e) => e.textContent), own: list.scrollHeight > list.clientHeight + 1,
          last: last.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
      })()`);
      assert.equal(list.rows.length, 5, `${at}: five marks`);
      assert.ok(
        /at 1[45]\d\d, (9[89]\d|10[01]\d)/.test(list.rows[2]),
        `${at}: the third in the middle (${list.rows[2]})`,
      );
      assert.ok(list.last, `${at}: the list's last row can be reached`);
      // too low for both: the body scrolls as one, not the list in a box of its own
      if (height <= 680) assert.equal(list.own, false, `${at}: the list has its full height`);
      if (!query) await snap(`narrow-480x${height}`);
    }
});

test("closing with unsaved marks asks first, whichever way out; with none it closes at once", options, async () => {
  const closed = () => page.ev<boolean>("!!window.cancelled");
  const asked = () => page.ev<boolean>(`!!document.querySelector('[aria-label="Discard the changes?"]')`);
  const focused = () => page.ev<string>("document.activeElement.textContent");
  const button = (name: string, within = "") =>
    page.ev<{ x: number; y: number }>(
      `(() => { const b = [...document.querySelectorAll(${JSON.stringify(`${within} button`)})].find((b) => (b.getAttribute("aria-label") || b.textContent).startsWith(${JSON.stringify(name)})); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
    );
  /** The three ways out, each as the user takes it: a key, or the pointer. (5, 5) is beside the window. */
  const ways: [string, () => Promise<unknown>][] = [
    ["Esc", () => page.key("Escape")],
    ["the close key", async () => page.click(...xy(await button("Close", ".dialog-head")))],
    ["a press beside the window", () => page.click(5, 5)],
  ];
  const xy = (p: { x: number; y: number }) => [p.x, p.y] as const;

  for (const [way, go] of ways) {
    await open();
    await go();
    await sleep(100);
    assert.ok(await closed(), `${way}: nothing drawn, so it closes`);
    assert.ok(!(await asked()), way);
  }

  for (const theme of ["light", "dark"]) {
    await open(`?theme=${theme}`);
    await tool("Pen");
    await draw([
      [0.25, 0.4],
      [0.5, 0.6],
      [0.75, 0.4],
    ]);
    await page.key("Escape"); // the pen back to Select, as before
    for (const [way, go] of ways) {
      await go();
      await sleep(150);
      assert.ok(await asked(), `${way}: asks`);
      assert.ok(!(await closed()), `${way}: and stays`);
      assert.match(await focused(), /^Cancel/, `${way}: the focus is on the answer that keeps them`);
      if (way === "Esc") await snap(`discard-picture-${theme}`);
      await page.click(5, 5);
      await sleep(100);
      assert.ok(await asked(), `${way}: a press beside the question leaves it`);
      await page.key("Enter"); // Cancel
      await sleep(100);
      assert.ok(!(await asked()) && !(await closed()), `${way}: kept`);
      assert.equal(await page.ev(`document.querySelectorAll(".shot-mark").length`), 1);
    }
  }
  await page.key("Escape");
  await sleep(100);
  await page.click(...xy(await button("Discard")));
  await sleep(100);
  assert.ok(await closed(), "Discard closes it");
});

test("the app is told once something is drawn or turned, and when nothing is any more", options, async () => {
  const told = () => page.ev<boolean[]>("window.changes");
  const key = (starts: string) =>
    page.ev(`[...document.querySelectorAll("button")].find((b) => b.textContent.startsWith("${starts}")).click()`);
  await page.resize(1280, 860); // the strokes need the picture in sight, whatever size the test before left
  await open();
  assert.deepEqual(await told(), [], "opened");
  await press("Rotate right");
  await sleep(100);
  assert.deepEqual(await told(), [true]);
  await key("Reset");
  await sleep(100);
  assert.deepEqual(await told(), [true, false]);
  await tool("Pen");
  await draw([
    [0.25, 0.4],
    [0.75, 0.6],
  ]);
  await sleep(100);
  await draw([
    [0.25, 0.6],
    [0.75, 0.4],
  ]);
  await sleep(100);
  assert.deepEqual(await told(), [true, false, true], "once, not at each stroke");
  await key("Undo");
  await key("Undo");
  await sleep(100);
  assert.deepEqual(await told(), [true, false, true, false]);
});

test("the app is handed the editor's save: it writes what is on screen then, or says why not", options, async () => {
  const turn = async () => {
    await press("Rotate right");
    await sleep(200);
  };
  const call = () => page.ev<string>('window.save().then(() => "saved", (e) => e.message)');
  await open();
  assert.equal(await page.ev("typeof window.save"), "undefined", "nothing changed: no save to call");
  for (let i = 0; i < 3; i++) await turn(); // handed out at the first turn
  assert.equal(await call(), "saved");
  assert.deepEqual(
    await page.ev("createImageBitmap(window.saved.blob).then((b) => [b.width, b.height])"),
    [2000, 3000],
    "as turned by now, not as when the save was handed out",
  );

  await open("?reject");
  await turn();
  await page.ev('window.why = window.save().then(() => "saved", (e) => e.message); 0');
  await refuse();
  assert.equal(await page.ev("window.why"), "the disk is full");
  assert.equal(await said(), "the disk is full");
});

test(
  "why a save failed stands under the picture, off the tools and keys, until the next save or change",
  options,
  async () => {
    const click = (name: string) =>
      page.ev(
        `[...document.querySelectorAll(".dialog-head button")].find((b) => b.textContent.trim() === "${name}").click()`,
      );
    // as the image editor is opened, and in the screenshot window's dialog, wide and narrow
    for (const query of ["?reject", "?reject&shot"])
      for (const width of [1280, 480]) {
        const at = `${width} px ${query}`;
        await page.resize(width, 700);
        await open(query);
        await press("Rotate right");
        await click("Save");
        await refuse();
        assert.equal(await said(), "the disk is full", at);
        await page.ev('document.querySelector(\'.dialog [role="alert"]\').scrollIntoView({ block: "nearest" })');
        const place = await page.ev<{ stage: number; line: number[]; body: number; covered: string[] }>(`(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const free = (b) => { const r = b.getBoundingClientRect();
          return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); };
        const line = box('.dialog [role="alert"]');
        const keys = [...document.querySelectorAll(".dialog-head button:not(:disabled)")];
        return { stage: box(".shot-stage").bottom, line: [line.top, line.bottom],
          body: box(".dialog-body").bottom, covered: keys.filter((b) => !free(b)).map((b) => b.textContent) };
      })()`);
        assert.ok(place.line[0] >= place.stage && place.line[1] <= place.body, `${at}: ${JSON.stringify(place)}`);
        assert.deepEqual(place.covered, [], `${at}: every tool and key can be pressed`);
        await snap(`error-${width}${query.includes("shot") ? "-shot" : ""}`);
        await click("Save"); // the next save begins
        assert.ok(await page.until("!!window.refuse", 100, 100));
        assert.equal(await said(), null, `${at}: gone as the next save begins`);
        await refuse();
        await press("Rotate right"); // the picture is changed again
        assert.ok(await page.until(`!document.querySelector('.dialog [role="alert"]')`, 50, 100), `${at}: gone`);
        await click("Save");
        await refuse();
        await click("Reset");
        assert.ok(await page.until(`!document.querySelector('.dialog [role="alert"]')`, 50, 100), `${at}: Reset`);
      }
    await page.resize(1280, 860);
  },
);

test("a row dragged in the marks list draws the mark in that place, and one Undo takes it back", options, async () => {
  await open();
  await page.resize(1280, 760);
  await tool("Box");
  await draw([
    [0.1, 0.1],
    [0.3, 0.3],
  ]);
  await tool("Number");
  await draw([[0.5, 0.5]]);
  await tool("Arrow");
  await draw([
    [0.6, 0.6],
    [0.8, 0.8],
  ]);
  await tool("Select");
  const names = () =>
    page.ev<string>(`[...document.querySelectorAll(".shot-mark b")].map((b) => b.textContent).join()`);
  assert.equal(await names(), "Box,Number,Arrow");
  await page.settle();
  const at = (i: number) =>
    page.ev<[number, number]>(
      `(() => { const r = document.querySelectorAll(".shot-mark .item-row-name")[${i}].getBoundingClientRect(); return [r.x + 4, r.y + r.height / 2]; })()`,
    );
  const [[x, from], [, to]] = [await at(0), await at(2)];
  const mouse = (type: string, y: number) =>
    page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1 });
  await mouse("mousePressed", from);
  for (let i = 1; i <= 8; i++) await mouse("mouseMoved", from + ((to + 12 - from) * i) / 8);
  await mouse("mouseReleased", to + 12);
  await page.settle();
  assert.equal(await names(), "Number,Arrow,Box");
  await page.ev(`[...document.querySelectorAll("button")].find((b) => b.textContent.startsWith("Undo")).click()`);
  await sleep(100);
  assert.equal(await names(), "Box,Number,Arrow", "one step of Undo");
});

test(
  "several marks dragged at once keep their order and stay chosen; only Alt ↑ ↓ rings the row",
  options,
  async () => {
    await open();
    await page.resize(1280, 760);
    await tool("Box");
    await draw([
      [0.1, 0.1],
      [0.3, 0.3],
    ]);
    await tool("Number");
    await draw([[0.5, 0.5]]);
    await tool("Arrow");
    await draw([
      [0.6, 0.6],
      [0.8, 0.8],
    ]);
    await tool("Redact");
    await draw([
      [0.1, 0.6],
      [0.3, 0.8],
    ]);
    await tool("Select");
    const names = () =>
      page.ev<string>(`[...document.querySelectorAll(".shot-mark b")].map((b) => b.textContent).join()`);
    const chosen = () =>
      page.ev<string>(
        `[...document.querySelectorAll('.shot-mark[aria-selected="true"] b')].map((b) => b.textContent).join()`,
      );
    /** The row with the focus, by name, and its ring. */
    const held = () =>
      page.ev<string>(
        "((a) => `${a.querySelector('b')?.textContent} ${getComputedStyle(a).outlineStyle}`)(document.activeElement)",
      );
    const at = (i: number) =>
      page.ev<[number, number]>(
        `(() => { const r = document.querySelectorAll(".shot-mark .item-row-name")[${i}].getBoundingClientRect(); return [r.x + 4, r.y + r.height / 2]; })()`,
      );
    const mouse = (type: string, x: number, y: number, modifiers = 0) =>
      page.send("Input.dispatchMouseEvent", { type, x, y, modifiers, button: "left", buttons: 1, clickCount: 1 });
    const click = async (i: number, modifiers = 0) => {
      await page.settle();
      const [x, y] = await at(i);
      await mouse("mousePressed", x, y, modifiers);
      await mouse("mouseReleased", x, y, modifiers);
    };
    /** Drags row `i` by its name to a little past the middle of row `j`. */
    const drag = async (i: number, j: number) => {
      await page.settle();
      const [[x, from], [, to]] = [await at(i), await at(j)];
      const end = to + Math.sign(j - i) * 12;
      await mouse("mousePressed", x, from);
      for (let n = 1; n <= 8; n++) await mouse("mouseMoved", x, from + ((end - from) * n) / 8);
      await mouse("mouseReleased", x, end);
      await page.settle();
    };
    assert.equal(await names(), "Box,Number,Arrow,Redact");
    await click(0);
    await click(2, CTRL);
    assert.equal(await chosen(), "Box,Arrow");

    await drag(0, 3);
    assert.equal(await names(), "Number,Redact,Box,Arrow", "both went, in their order");
    assert.equal(await chosen(), "Box,Arrow", "and stay chosen");
    assert.equal(await held(), "Box none", "the row taken hold of has the focus, without a ring");

    await page.key("ArrowUp", ALT);
    await sleep(100);
    assert.equal(await names(), "Number,Box,Arrow,Redact");
    assert.equal(await chosen(), "Box,Arrow");
    assert.equal(await held(), "Box solid", "a move by a key shows where it is");

    await drag(2, 0);
    assert.equal(await names(), "Box,Arrow,Number,Redact");
    assert.equal(await chosen(), "Box,Arrow");
    assert.equal(await held(), "Arrow none", "a drag takes the ring away again");
  },
);

// paperboat-ui#473: the toast of a failed Save lay over Save and Cancel, and closing it asked "Discard the changes?"
test("a failed Save's toast leaves Save and Reset free, and closing it is no press outside", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(`?fail&scene&theme=${theme}`);
    await page.resize(1280, 900);
    await sleep(300);
    await tool("Box");
    await draw([
      [0.2, 0.2],
      [0.4, 0.4],
    ]);
    await page.ev(
      `[...document.querySelectorAll(".dialog-head button")].find((b) => b.textContent.trim() === "Save").click()`,
    );
    assert.ok(await page.until('!!document.querySelector(".toast.failed")'), "the failure is said");
    await page.settle();
    // what is on top at the middle of each key is the key itself
    const covered = await page.ev<string[]>(`[...document.querySelectorAll(".dialog-head button")].filter((b) => {
      const r = b.getBoundingClientRect();
      return !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }).map((b) => b.textContent.trim())`);
    await snap(`save-failed-${theme}`);
    assert.deepEqual(covered, [], `${theme}: no key is under the toast`);
    // a real press on the toast's ×
    const x = await page.ev<{ x: number; y: number }>(`(() => {
      const r = document.querySelector(".toast .remove").getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    await page.click(x.x, x.y);
    assert.ok(await page.until('!document.querySelector(".toast")'), "the toast closes");
    assert.equal(
      await page.ev('document.querySelectorAll("[role=dialog], [role=alertdialog]").length'),
      1,
      "no question",
    );
  }
});

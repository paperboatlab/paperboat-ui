import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join } from "node:path";
import { after, before, test } from "node:test";
import { channels } from "../src/controls/colorModel.ts";
import { type Chromium, MAC, MOD, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// The pen over a screenshot in Chromium (test/pen.page.tsx: the annotate editor over a 900 × 560 "window", saved the way
// Screenshot.tsx saves and copies it): a stroke is the colour picked to the pixel in each theme, with a thin edge in the
// window's own background that stays in the saved picture; Select picks and moves a stroke or any mark placed by hand, from
// the pointer's own points; with Ctrl (⌘) down the part under a still pointer shows and a click takes it; an arrow, an area
// and a text are dragged by their handles; the selected stroke's line is on screen only; the wheel's drag is one step of
// undo for the selected stroke and changes only the next one without; the pointer is the brush at the stroke's size and
// colour. Skipped where no Chromium is installed.

let page: Chromium, url: string, server: Server;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("pen", { width: 1500, height: 1000 });
  await page.bundle("test/pen.page.tsx", {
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

type Pt = [number, number];
const open = async (query = "") => {
  await page.navigate(url + query);
  await page.until('!!document.querySelector(".shot-image svg image")');
  await sleep(300);
};
const tool = (name: string) =>
  page.ev(
    `[...document.querySelectorAll(".shot-tool")].find((b) => b.textContent.startsWith(${JSON.stringify(name)})).click()`,
  );
const press = (label: string) => page.ev(`document.querySelector('[aria-label=${JSON.stringify(label)}]').click()`);
const marks = () => page.ev<Record<string, any>[]>(`JSON.parse(JSON.stringify(window.marks))`);
const steps = () => page.ev<number>(`window.steps`);
/** The image on the stage, in viewport pixels, and how many of them are an image pixel. */
const stage = () =>
  page.ev<{ x: number; y: number; w: number; h: number; k: number }>(
    `(() => { const r = document.querySelector(".shot-image").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, k: r.width / 900 }; })()`,
  );
/** A place of the image (its pixels) in the viewport. */
const at = async ([x, y]: Pt): Promise<Pt> => {
  const b = await stage();
  return [b.x + x * b.k, b.y + y * b.k];
};
const mouse = (type: string, [x, y]: Pt, buttons = 0) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    ...(type === "mouseMoved" ? { buttons } : { button: "left", clickCount: 1 }),
  });
/** A drag along `pts` (the picture's pixels). */
const draw = async (pts: Pt[]) => {
  const v = await Promise.all(pts.map(at));
  await mouse("mouseMoved", v[0]);
  await mouse("mousePressed", v[0]);
  for (const p of v.slice(1)) await mouse("mouseMoved", p, 1);
  await mouse("mouseReleased", v[v.length - 1]);
  await sleep(150);
};
/** A colour typed into the wheel's code, the panel closed again. */
const pick = async (code: string) => {
  await page.ev(`document.querySelector(".pb-color-key").click()`);
  assert.ok(await page.until(`!!document.querySelector(".pop-float input")`));
  await page.ev(
    `(() => { const i = document.querySelector('.pop-float [aria-label="Colour code"]'); i.focus(); i.select(); })()`,
  );
  await page.send("Input.insertText", { text: code });
  await page.key("Escape");
  assert.ok(await page.until(`!document.querySelector(".pop-float")`));
};
const penColor = () =>
  page.ev<string>(`document.querySelector(".pb-color-key").getAttribute("aria-label").replace("Colour ", "")`);
const snap = async (name: string) => {
  if (!process.env.SHOT_UI) return;
  await sleep(250);
  page.save("SHOT_UI", name, await page.shot());
};
/** The marked picture as Save and Copy make it, on `window.out`; one of its pixels. */
const save = async () => {
  await page.ev(`window.save()`);
  assert.ok(await page.until("!!window.out"));
};
const pixel = (x: number, y: number) =>
  page.ev<number[]>(`[...window.out.getContext("2d").getImageData(${x}, ${y}, 1, 1).data]`);
const rgb = (hex: string) => [...channels(hex).map((c) => Math.round(c * 255)), 255];
/** A kit colour as `#rrggbb` in this page's theme and app (the page reads it where a marked picture would). */
const kit = (css: string) => page.ev<string>(`window.read(${JSON.stringify(css)})`);

for (const look of ["light", "dark"])
  test(
    `over a screenshot a stroke is the colour picked, to the pixel, with a thin edge of the window's own background, ${look}`,
    options,
    async () => {
      await open(`?theme=${look}`);
      await tool("Pen");
      await press("Medium pen");
      await pick("#12ab34");
      assert.equal(await penColor(), "#12ab34");
      await draw([
        [400, 300],
        [500, 300],
        [600, 300],
      ]);
      const [m] = await marks();
      assert.equal(m.color, "#12ab34", "the scene holds the colour as picked");
      const y = m.points[0][1],
        x = Math.round((m.points[0][0] + m.points.at(-1)[0]) / 2);
      await save();
      assert.deepEqual(await pixel(x, y), rgb("#12ab34"), `the exact colour in the saved picture, ${look}`);
      // a medium stroke is 5 px wide over a screenshot (4 × 1.25), with 1.75 px of edge on each side: the pixel rows 3 and 4 off
      // the middle line are all edge, the window's own background; two further out, the picture
      const panel = await kit("var(--surface-panel)");
      assert.deepEqual(await pixel(x, y + 3), rgb(panel), `the edge below, ${panel}`);
      assert.deepEqual(await pixel(x, y - 4), rgb(panel), "the edge above");
      assert.deepEqual(await pixel(x, y + 6), [0xc9, 0xb4, 0x58, 255], "past the edge, the picture itself");
      assert.deepEqual(await pixel(x, y - 7), [0xc9, 0xb4, 0x58, 255]);
      await snap(`screenshot-strokes-${look}`);
    },
  );

test("the window's background is the edge in each theme: the two are not the same colour", options, async () => {
  await open("?theme=light");
  const light = await kit("var(--surface-panel)");
  await open("?theme=dark");
  assert.notEqual(await kit("var(--surface-panel)"), light);
});

test(
  "Select picks and drags a stroke and a number over a screenshot; the stroke's line is on screen only",
  options,
  async () => {
    await open();
    await tool("Pen");
    await pick("#d92d20");
    await draw([
      [400, 300],
      [500, 300],
      [600, 300],
    ]);
    await tool("Number");
    await draw([[800, 100]]);
    await tool("Select");
    assert.equal(await page.ev(`document.querySelectorAll(".shot-select").length`), 0);
    // the marker was placed by hand, so the pointer moves it
    const [stroke, marker] = await marks();
    await draw([
      [800, 100],
      [850, 150],
    ]);
    const [mx, my] = (await marks())[1].at;
    assert.ok(Math.abs(mx - marker.at[0] - 50) <= 1 && Math.abs(my - marker.at[1] - 50) <= 1, `moved: ${mx}, ${my}`);
    assert.equal(await page.ev(`document.querySelectorAll(".shot-select").length`), 0, "a number has no line");
    // and a stroke
    await draw([
      [500, 300],
      [540, 340],
    ]);
    const moved = (await marks())[0];
    const dx = moved.points[0][0] - stroke.points[0][0],
      dy = moved.points[0][1] - stroke.points[0][1];
    assert.ok(Math.abs(dx - 40) <= 1 && Math.abs(dy - 40) <= 1, `moved by the drag: ${dx}, ${dy}`);
    assert.equal(moved.color, "#d92d20");
    assert.equal(
      await page.ev(`document.querySelectorAll(".shot-select").length`),
      1,
      "and left selected, with its line",
    );
    assert.equal(await page.ev(`document.querySelector(".shot-opts .shot-label").textContent`), "Selected stroke");
    assert.equal(await steps(), 4, "the stroke, the marker, two moves");
    await snap("screenshot-selected");
    // on screen: pixels of the accent round the stroke; in the saved picture: none, and the same as when nothing is selected
    const accent = await kit("var(--accent)");
    await save();
    const y = moved.points[0][1],
      x = Math.round((moved.points[0][0] + moved.points.at(-1)[0]) / 2);
    const column = () =>
      page.ev<number[][]>(
        `Array.from({ length: 60 }, (_, i) => [...window.out.getContext("2d").getImageData(${x}, ${y - 30} + i, 1, 1).data])`,
      );
    const withLine = await column();
    const [ar, ag, ab] = rgb(accent);
    assert.ok(
      withLine.every(([r, g, b]) => Math.abs(r - ar) + Math.abs(g - ag) + Math.abs(b - ab) > 30),
      "no accent pixel in the saved picture",
    );
    await draw([[100, 500]]);
    assert.equal(await page.ev(`document.querySelectorAll(".shot-select").length`), 0);
    await save();
    assert.deepEqual(withLine, await column(), "the saved picture is the same selected or not");
  },
);

test("with the key down the part under a still pointer shows, and a click takes it", options, async () => {
  await open();
  await tool("Box");
  const name = () => page.ev<string | null>(`document.querySelector(".shot-hover-name b")?.textContent ?? null`);
  const over = await at([100, 300]);
  await mouse("mouseMoved", over);
  await sleep(100);
  assert.equal(await name(), null, "no ring without the key");
  assert.equal(
    await page.ev(`document.querySelector(".shot-key-note").textContent`),
    MAC ? "Hold ⌘ to mark a part of the app" : "Hold Ctrl to mark a part of the app",
  );
  const key = MAC ? "Meta" : "Control";
  await page.keyDown(key, MOD);
  await sleep(100);
  assert.equal(await name(), "Files", "shown without a move");
  await snap("screenshot-key-held");
  await page.keyUp(key);
  await sleep(100);
  assert.equal(await name(), null, "gone without a move");
  // Ctrl and a click: the box is on the part
  for (const type of ["mousePressed", "mouseReleased"])
    await page.send("Input.dispatchMouseEvent", {
      type,
      x: over[0],
      y: over[1],
      button: "left",
      clickCount: 1,
      modifiers: MOD,
    });
  await sleep(150);
  assert.deepEqual(await marks(), [{ kind: "box", on: { label: "Files" } }]);
  // the same click without the key draws nothing
  await draw([[100, 300]]);
  assert.equal((await marks()).length, 1);
});

/** The middle of an element on the page, in viewport pixels. */
const middle = (selector: string) =>
  page.ev<Pt>(
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  );
/** A drag from one viewport point by (dx, dy). */
const pull = async (from: Pt, dx: number, dy: number, modifiers = 0) => {
  const send = (type: string, [x, y]: Pt, extra: object) =>
    page.send("Input.dispatchMouseEvent", { type, x, y, modifiers, ...extra });
  await send("mouseMoved", from, {});
  await send("mousePressed", from, { button: "left", clickCount: 1 });
  await send("mouseMoved", [from[0] + dx / 2, from[1] + dy / 2], { buttons: 1 });
  await send("mouseMoved", [from[0] + dx, from[1] + dy], { buttons: 1 });
  await send("mouseReleased", [from[0] + dx, from[1] + dy], { button: "left", clickCount: 1 });
  await sleep(200);
};

test(
  "drawn by hand and reshaped by hand: an arrow by its ends and middle, a box by its handles, a text made wider",
  options,
  async () => {
    await open();
    const k = (await stage()).k;
    const near = (a: number, b: number) => Math.abs(a - b) <= 2;
    await tool("Arrow");
    await draw([
      [300, 450],
      [450, 470],
      [600, 450],
    ]);
    assert.deepEqual((await marks())[0], {
      kind: "arrow",
      points: [
        [300, 450],
        [600, 450],
      ],
    });
    await tool("Select");
    assert.equal(await page.ev(`document.querySelectorAll(".shot-end").length`), 3, "its ends and its middle");
    await pull(await at([600, 450]), 0, -100 * k);
    let [end] = (await marks())[0].points.slice(-1);
    assert.ok(near(end[0], 600) && near(end[1], 350), `the head moved: ${end}`);
    await pull(await at([450, 400]), 0, 60 * k);
    const bent = (await marks())[0];
    assert.equal(bent.points.length, 3, "bent");
    assert.ok(bent.smooth && near(bent.points[1][1], 460), `through where it was let go: ${bent.points[1]}`);
    await snap("screenshot-arrow-bent");

    await tool("Box");
    await draw([
      [320, 140],
      [480, 260],
    ]);
    await tool("Select");
    await pull(await middle(".shot-crop.mark-box .h.se"), 60 * k, 40 * k);
    const box = (await marks())[1].rect;
    assert.ok(near(box[0], 320) && near(box[1], 140) && near(box[2], 220) && near(box[3], 160), `resized: ${box}`);
    await snap("screenshot-box-handles");

    await tool("Text");
    await draw([[500, 200]]);
    await tool("Select");
    const wide = () => page.ev<number>(`document.querySelector(".mark-callout").getBoundingClientRect().width`);
    const before = await wide();
    await pull(await middle(".shot-end.width"), 90 * k, 0);
    const text = (await marks())[2];
    assert.ok(near(text.width * k, before + 90 * k), `wider by the drag: ${text.width * k} from ${before}`);
    assert.ok(near(await wide(), text.width * k), "drawn as wide");
    assert.deepEqual(text.at, [500, 200], "where it was");
    await snap("screenshot-text-width");
    assert.equal(await steps(), 7, "three marks, and one step for each of the four reshapes");
  },
);

test("a drag let go in the same breath as its last move moves the stroke to where it was let go", options, async () => {
  await open();
  await tool("Pen");
  await draw([
    [400, 300],
    [500, 300],
    [600, 300],
  ]);
  await tool("Select");
  const before = (await marks())[0];
  const from = await at([500, 300]);
  await mouse("mouseMoved", from);
  await mouse("mousePressed", from);
  await sleep(100);
  void page.ev(`new Promise((r) => { const t = Date.now(); while (Date.now() - t < 500); r(true); })`);
  await sleep(50);
  // the move and the release arrive together, with no render between them: the end is read from the drag's own points
  await Promise.all([
    mouse("mouseMoved", [from[0] + 45, from[1] + 30], 1),
    mouse("mouseReleased", [from[0] + 45, from[1] + 30]),
  ]);
  await sleep(250);
  const after = (await marks())[0];
  const k = (await stage()).k;
  const dx = after.points[0][0] - before.points[0][0],
    dy = after.points[0][1] - before.points[0][1];
  assert.ok(Math.abs(dx - 45 / k) <= 1.5 && Math.abs(dy - 30 / k) <= 1.5, `moved by the flick: ${dx}, ${dy}`);
  assert.equal(await steps(), 2, "the stroke and its move");
});

test(
  "the wheel with a stroke selected changes that stroke in one step; with none, only the next one",
  options,
  async () => {
    await open();
    await tool("Pen");
    await pick("#d92d20");
    await draw([
      [400, 300],
      [500, 300],
      [600, 300],
    ]);
    const one = (await marks())[0];
    // nothing selected: the wheel is for the next stroke
    await pick("#009688");
    assert.equal((await marks())[0].color, "#d92d20", "the stroke drawn is as it was");
    assert.equal(await steps(), 1);
    await draw([
      [400, 400],
      [500, 400],
      [600, 400],
    ]);
    assert.equal((await marks())[1].color, "#009688", "the next stroke has the colour");
    // select the first and drag over the wheel: it follows the drag, and the whole drag is one step of undo
    await tool("Select");
    await draw([[500, 300]]);
    assert.equal(await page.ev(`document.querySelector(".shot-opts .shot-label").textContent`), "Selected stroke");
    assert.match(await penColor(), /#d92d20/);
    const n = await steps();
    await page.ev(`document.querySelector(".pb-color-key").click()`);
    assert.ok(await page.until(`!!document.querySelector(".pop-float .pb-color-disc")`));
    const d = await page.ev<{ x: number; y: number; r: number }>(
      `(() => { const b = document.querySelector(".pop-float .pb-color-disc").getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, r: b.width / 2 }; })()`,
    );
    await mouse("mouseMoved", [d.x + d.r * 0.5, d.y]);
    await mouse("mousePressed", [d.x + d.r * 0.5, d.y]);
    await mouse("mouseMoved", [d.x, d.y + d.r * 0.5], 1);
    await mouse("mouseMoved", [d.x - d.r * 0.5, d.y], 1);
    const live = await page.ev<string>(`document.querySelectorAll(".shot-image .mark-pen")[0].style.stroke`);
    assert.notEqual(live, "", "the stroke is drawn in the colour as it goes");
    assert.equal((await marks())[0].color, "#d92d20", "but not yet kept");
    assert.equal(await steps(), n, "no step yet");
    await mouse("mouseReleased", [d.x - d.r * 0.5, d.y]);
    await sleep(100);
    const now = (await marks())[0];
    assert.match(now.color, /^#[0-9a-f]{6}$/);
    assert.notEqual(now.color, "#d92d20");
    assert.equal(await steps(), n + 1, "the whole drag is one step");
    assert.deepEqual(now.points, one.points);
    await page.key("Escape");
    await page.ev(
      `[...document.querySelectorAll(".shot-tools-end .key")].find((b) => b.textContent.startsWith("Undo")).click()`,
    );
    await sleep(100);
    assert.equal((await marks())[0].color, "#d92d20", "one undo takes the drag back whole");
    assert.equal(await steps(), n);
  },
);

test(
  "the pointer is the brush: the stroke's size and colour, where it is; the cursor is the brush's",
  options,
  async () => {
    await open();
    await tool("Pen");
    await pick("#12ab34");
    const probe = () =>
      page.ev<{ r: number; cx: number; cy: number; fill: string; shown: string; cursor: string } | null>(
        `(() => { const c = document.querySelector(".shot-brush circle"); if (!c) return null;
        const s = getComputedStyle(c); return { r: +c.getAttribute("r"), cx: +c.getAttribute("cx"), cy: +c.getAttribute("cy"), fill: s.fill,
          shown: s.display, cursor: getComputedStyle(document.querySelector(".shot-image")).cursor }; })()`,
      );
    const b = await stage();
    await mouse("mouseMoved", [b.x + 200, b.y + 150]);
    let p = (await probe())!;
    assert.equal(p.shown, "block");
    assert.ok(Math.abs(p.cx - 200) < 1 && Math.abs(p.cy - 150) < 1, `at the pointer: ${p.cx}, ${p.cy}`);
    assert.equal(p.fill, "rgb(18, 171, 52)", "in the stroke's colour");
    assert.equal(p.cursor, "none");
    // the stroke's width as it is drawn: 4 × 1.25 over a screenshot, in screen pixels
    const medium = p.r;
    assert.ok(
      Math.abs(medium - (5 * b.k) / 2) < 0.2,
      `a medium brush is the stroke's width: ${medium} for ${(5 * b.k) / 2}`,
    );
    await press("Large pen");
    await mouse("mouseMoved", [b.x + 210, b.y + 160]);
    p = (await probe())!;
    assert.ok(Math.abs(p.r - (10 * b.k) / 2) < 0.2, `a large one is twice that: ${p.r}`);
    await snap("screenshot-brush");
    await press("Small pen");
    await mouse("mouseMoved", [b.x + 220, b.y + 170]);
    assert.ok((await probe())!.r >= 2.5, "never too small to see");
    // off the image: gone; a tool that is not the pen has none
    await mouse("mouseMoved", [3, 3]);
    assert.equal((await probe())!.shown, "none");
    await tool("Select");
    assert.equal(await probe(), null);
  },
);

test("the sizes are short lines in the stroke's colour, the width of the stroke each draws", options, async () => {
  await open();
  await tool("Pen");
  await pick("#12ab34");
  const lines = await page.ev<{ stroke: string; width: number }[]>(
    `[...document.querySelectorAll(".shot-pen-size path")].map((p) => ({ stroke: getComputedStyle(p).stroke, width: parseFloat(getComputedStyle(p).strokeWidth) }))`,
  );
  assert.deepEqual(
    lines.map((l) => l.stroke),
    Array(3).fill("rgb(18, 171, 52)"),
  );
  assert.ok(
    lines[0].width < lines[1].width && lines[1].width < lines[2].width,
    `thin to thick: ${lines.map((l) => l.width)}`,
  );
  assert.ok(
    Math.abs(lines[1].width / lines[0].width - 2) < 0.01 && Math.abs(lines[2].width / lines[1].width - 2) < 0.01,
  );
});

test(
  "three strokes fold into one line; picking one on the image opens the line with that stroke picked",
  options,
  async () => {
    await open();
    await tool("Pen");
    for (const y of [200, 300, 400])
      await draw([
        [400, y],
        [500, y],
        [600, y],
      ]);
    const head = `document.querySelector(".shot-pen-run")`;
    assert.equal(await page.ev(`${head}.textContent.includes("3 strokes")`), true);
    assert.equal(await page.ev(`${head}.getAttribute("aria-expanded")`), "false", "folded");
    assert.equal(await page.ev(`document.querySelectorAll(".shot-mark").length`), 1, "one line for the three");
    await tool("Select");
    await draw([[500, 300]]);
    assert.equal(await page.ev(`${head}.getAttribute("aria-expanded")`), "true", "opened by the pick");
    assert.equal(await page.ev(`document.querySelectorAll('.shot-mark[aria-level="2"]').length`), 3);
    assert.equal(
      await page.ev(`document.querySelectorAll('.shot-mark[aria-level="2"][aria-selected="true"]').length`),
      1,
    );
    assert.equal(
      await page.ev(
        `document.querySelectorAll('.shot-mark[aria-level="2"]')[1].getAttribute("aria-selected") === "true"`,
      ),
      true,
      "the middle one",
    );
    await snap("screenshot-list-open");
    await page.ev(`${head}.click()`);
    assert.equal(await page.ev(`${head}.getAttribute("aria-expanded")`), "false", "and it folds again when asked");
    await snap("screenshot-list-folded");
  },
);

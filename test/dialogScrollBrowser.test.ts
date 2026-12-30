// A Dialog in a window too low for it (dialogScroll.page.tsx): its head and keys stay, what is between scrolls, its four
// corners stay round, and every scroll bar is a thin thumb with no arrows and no track. In a browser; skipped where no
// Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("dialog-scroll", { width: 1000, height: 600 });
  url = await page.bundle("test/dialogScroll.page.tsx");
});
after(() => page?.close());

const open = async (width = 800, height = 500, zoom = 1) => {
  await page.resize(width, height, zoom);
  await page.navigate(url);
  assert.ok(await page.until('!!document.querySelector(".dialog")'));
  await page.settle();
};
const show = async (s: { rows: number; keys?: boolean; type?: string; suggests?: boolean }) => {
  await page.ev(`window.at.show(${JSON.stringify(s)})`);
  await sleep(80);
};
// the box that scrolls the rows, found as the eye does, whatever it is called: the test fails on the old window too
const BODY = `(() => { let e = document.querySelector(".dialog .set-row");
  while (getComputedStyle(e).overflowY === "visible") e = e.parentElement; return e; })()`;
const PLAIN = `document.querySelector(".dialog-body")`; // in a window that fits, nothing scrolls
const at = (box = BODY) =>
  page.ev<{
    scrolls: boolean;
    above: boolean;
    below: boolean;
    top: number;
    most: number;
    bar: number;
    window: number;
    headOnTop: boolean;
    keysOnTop: boolean;
    inSight: boolean;
  }>(`(() => {
    const d = document.querySelector(".dialog"), b = ${box};
    const hit = (e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); };
    const keys = d.querySelector(".dialog-actions .key:last-child");
    const r = d.getBoundingClientRect();
    return {
      scrolls: b.hasAttribute("data-overflows"), above: b.hasAttribute("data-above"), below: b.hasAttribute("data-below"),
      top: b.scrollTop, most: b.scrollHeight - b.clientHeight, bar: b.offsetWidth - b.clientWidth,
      window: d.scrollHeight - d.clientHeight,
      headOnTop: hit(d.querySelector(".dialog-head .remove")), keysOnTop: !keys || hit(keys),
      inSight: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
    };
  })()`);

/** The colours of the screen's pixels at `points`, as [r, g, b]. */
const pixels = async (points: [number, number][]) => {
  const png = await page.shot();
  return page.ev<number[][]>(`new Promise((done) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      done(${JSON.stringify(points)}.map(([x, y]) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3)));
    };
    img.src = "data:image/png;base64,${png}";
  })`);
};
const colour = (token: string) =>
  page.ev<number[]>(`(() => { const e = document.body.appendChild(document.createElement("i"));
    e.style.color = "var(${token})"; const c = getComputedStyle(e).color.match(/\\d+/g).slice(0, 3).map(Number); e.remove(); return c; })()`);
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) <= 3);

test("a window that fits is a plain one: nothing scrolls, nothing is clipped", options, async () => {
  await open();
  const m = await at(PLAIN);
  assert.deepEqual([m.scrolls, m.above, m.below, m.window, m.bar], [false, false, false, 0, 0]);
  assert.deepEqual(
    await page.ev(
      `(() => { const s = getComputedStyle(${PLAIN}); return [s.overflow, s.margin, s.padding, s.borderWidth]; })()`,
    ),
    ["visible", "0px", "0px", "0px"],
  );
});

for (const theme of ["light", "dark"])
  test(
    `a tall window keeps its head, keys and corners, its middle scrolling by a thin bar (${theme})`,
    options,
    async () => {
      await open();
      await page.ev(`document.documentElement.dataset.theme = "${theme}"`);
      await show({ rows: 30 });
      const m = await at();
      assert.equal(m.window, 0, "the window itself doesn't scroll");
      assert.ok(m.headOnTop && m.keysOnTop && m.inSight, `× and the keys are in sight: ${JSON.stringify(m)}`);
      assert.ok(m.scrolls && m.below && !m.above, "more below, none above");
      assert.equal(m.bar, 10, "a thin bar");
      // a line parts it from the keys, none from the head yet
      const lines = () =>
        page.ev<boolean[]>(`(() => { const s = getComputedStyle(${BODY});
        return [s.borderTopColor, s.borderBottomColor].map((c) => c !== "rgba(0, 0, 0, 0)"); })()`);
      assert.deepEqual(await lines(), [false, true]);

      const box = await page.ev<{ left: number; top: number; right: number; bottom: number }>(
        `JSON.parse(JSON.stringify(document.querySelector(".dialog").getBoundingClientRect()))`,
      );
      const inner = await page.ev<{ top: number; bottom: number; right: number }>(
        `JSON.parse(JSON.stringify(${BODY}.getBoundingClientRect()))`,
      );
      const [surface, thumb] = [await colour("--surface-raised"), await colour("--line-strong")];
      const x = Math.floor(inner.right) - 5;
      const [thumbAt, noArrow, noTrack, ...corners] = await pixels([
        [x, Math.ceil(inner.top) + 14], // the thumb, at the top
        [x, Math.floor(inner.bottom) - 6], // where an arrow would be
        [x, Math.floor(inner.bottom) - 30], // the track
        ...([
          [box.left + 2, box.top + 2],
          [box.right - 3, box.top + 2],
          [box.left + 2, box.bottom - 3],
          [box.right - 3, box.bottom - 3],
        ].map(([a, b]) => [Math.round(a), Math.round(b)]) as [number, number][]),
      ]);
      assert.ok(near(thumbAt, thumb), `the thumb in our ink: ${thumbAt} for ${thumb}`);
      assert.ok(near(noArrow, surface) && near(noTrack, surface), `no arrow, no track: ${noArrow} ${noTrack}`);
      // outside the round corner lies the scrim, darker than the window
      for (const [i, c] of corners.entries()) assert.ok(!near(c, surface) && !near(c, thumb), `corner ${i}: ${c}`);

      await page.ev(`${BODY}.scrollTop = 100`);
      await sleep(60);
      assert.deepEqual(await lines(), [true, true]);
      await page.ev(`${BODY}.scrollTop = 100000`);
      await sleep(60);
      assert.deepEqual(await lines(), [true, false]);
    },
  );

test(
  "a tall sheet is one card under its bar, which scrolls; × stays and Page Down reaches the rest",
  options,
  async () => {
    await open();
    await show({ rows: 30, keys: false, type: "sheet" });
    const m = await at();
    assert.deepEqual([m.window, m.headOnTop, m.inSight, m.scrolls], [0, true, true, true]);
    assert.equal(await page.ev(`${BODY}.className`), "pb-sheet");
    await page.ev(`document.querySelector(".dialog-head .remove").focus()`);
    await page.key("PageDown");
    await sleep(250);
    assert.ok((await at()).top > 100);
  },
);

test("the keys, the wheel, a drag of the thumb and Tab all reach what is out of sight", options, async () => {
  await open();
  await show({ rows: 30 });
  const press = async (key: string) => {
    await page.key(key);
    await sleep(250); // Chromium scrolls smoothly
  };
  // the focus where it opens, on ×: the body isn't around it
  await page.ev(`document.querySelector(".dialog-head .remove").focus()`);
  await press("PageDown");
  const down = (await at()).top;
  assert.ok(down > 100, `Page Down: ${down}`);
  await press("ArrowDown");
  assert.equal(Math.round((await at()).top - down), 40);
  await press("PageUp");
  assert.ok((await at()).top < 100);
  await press("End");
  const m = await at();
  assert.ok(m.most - m.top < 2 && !m.below, `End: ${m.top} of ${m.most}`);
  await press("Home");
  assert.equal((await at()).top, 0);
  // in a field the keys are the field's
  await page.ev(`document.querySelector('[aria-label="Setting 1"]').focus()`);
  await press("End");
  assert.equal((await at()).top, 0);

  const mid = await page.ev<{ x: number; y: number; right: number; top: number }>(
    `(() => { const r = ${BODY}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, right: r.right, top: r.top }; })()`,
  );
  await page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: mid.x, y: mid.y, deltaX: 0, deltaY: 120 });
  await sleep(300);
  assert.ok((await at()).top > 60, "the wheel");

  await page.ev(`${BODY}.scrollTop = 0`);
  const grab = { x: mid.right - 5, y: mid.top + 14, button: "left", clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...grab });
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...grab, y: grab.y + 80, buttons: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...grab, y: grab.y + 80 });
  await sleep(100);
  assert.ok((await at()).top > 80, "the thumb dragged");

  await page.ev(`${BODY}.scrollTop = 0; document.querySelector('[aria-label="Setting 1"]').focus()`);
  for (let i = 0; i < 19; i++) await page.key("Tab");
  await sleep(100);
  assert.deepEqual(
    await page.ev(`(() => { const f = document.activeElement, r = f.getBoundingClientRect(), b = ${BODY}.getBoundingClientRect();
      return [f.getAttribute("aria-label"), r.top >= b.top && r.bottom <= b.bottom]; })()`),
    ["Setting 20", true],
  );
});

test("without keys only the head is parted from it; a finder's middle reaches its edges", options, async () => {
  await open();
  await show({ rows: 30, keys: false });
  await page.ev(`${BODY}.scrollTop = 100`);
  await sleep(60);
  assert.equal(await page.ev(`getComputedStyle(${BODY}).borderBottomColor`), "rgba(0, 0, 0, 0)");
  assert.equal((await at()).window, 0);

  await show({ rows: 30, type: "finder" });
  await sleep(100);
  const m = await at();
  assert.ok(m.scrolls && m.window === 0 && m.headOnTop && m.keysOnTop, JSON.stringify(m));
  assert.deepEqual(
    await page.ev(`(() => { const d = document.querySelector(".dialog").getBoundingClientRect(), b = ${BODY}.getBoundingClientRect();
      return [Math.round(b.left - d.left), Math.round(d.right - b.right)]; })()`),
    [1, 1],
    "from edge to edge, inside the window's line",
  );
});

test("at a text size of 125 % in 960 by 600, and at a browser's zoom", options, async () => {
  await open(960, 600);
  await show({ rows: 30 });
  await page.ev("window.at.scale(1.25)");
  await sleep(150);
  let m = await at();
  assert.ok(m.scrolls && m.window === 0 && m.headOnTop && m.keysOnTop && m.inSight, `125 %: ${JSON.stringify(m)}`);
  // a browser zoomed to 150 %: the page is that much smaller
  await open(640, 400, 1.5);
  await show({ rows: 30 });
  m = await at();
  assert.ok(m.scrolls && m.window === 0 && m.headOnTop && m.keysOnTop && m.inSight, `zoomed: ${JSON.stringify(m)}`);
  // a short one has no bar at a zoom either
  await show({ rows: 1 });
  assert.equal((await at(PLAIN)).scrolls, false);
});

test("every box that scrolls has the same bar, and one that hides it stays hidden", options, async () => {
  await open();
  assert.deepEqual(
    await page.ev(
      `["plain", "hidden"].map((id) => { const e = document.getElementById(id); return e.offsetWidth - e.clientWidth; })`,
    ),
    [10, 0],
  );
});

const box = (selector: string) =>
  page.ev<{ x: number; top: number; bottom: number; height: number }>(`(() => {
    const r = document.querySelector('${selector}').getBoundingClientRect();
    return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom, height: r.height };
  })()`);
/** The field of modifiers clicked: its suggestions make the window higher. */
const suggest = async () => {
  const { height } = await box(".dialog");
  await page.click(...(await page.middle(`document.querySelector('[aria-label="Modifiers"]')`)));
  assert.ok(await page.until(`document.querySelector(".dialog").offsetHeight > ${height}`), "the suggestions come");
  await sleep(80);
};

test("a click on a key at the foot reaches it, though the field it leaves takes a row with it", options, async () => {
  await open(1000, 600);
  await show({ rows: 1, type: "form", suggests: true });
  await suggest();
  const tall = (await box(".dialog")).height;
  // the key's lower edge: what the window loses above it would move it up at the press
  const ok = await box(".dialog-actions .key");
  await page.click(ok.x, ok.bottom - 3);
  assert.equal(await page.ev("window.pressed"), 1, "the click reached the key");
  assert.equal(await page.ev("window.held"), "", "and what the click changes finds the window free again");
  assert.ok(await page.until(`document.querySelector(".dialog").offsetHeight < ${tall}`), "then the window shrank");
});

test("once used, a window keeps its top edge: it grows downwards and moves up only to fit", options, async () => {
  await open(1000, 600);
  await show({ rows: 1, type: "sheet", suggests: true });
  // not used yet: in the middle, whatever comes into it
  const first = await box(".dialog");
  assert.ok(Math.abs(first.top - (600 - first.bottom)) <= 1, `in the middle: ${JSON.stringify(first)}`);
  await show({ rows: 2, type: "sheet", suggests: true });
  const more = await box(".dialog");
  assert.ok(more.top < first.top && Math.abs(more.top - (600 - more.bottom)) <= 1, "still in the middle");

  await suggest();
  const used = await box(".dialog");
  const key = await box(".dialog-head .key.primary");
  assert.ok(Math.abs(used.top - more.top) <= 1, "used, it grows downwards");
  // left by the keyboard: what goes is taken from the foot
  await page.key("Tab");
  assert.ok(await page.until(`document.querySelector(".dialog").offsetHeight < ${used.height}`), "the suggestions go");
  assert.equal((await box(".dialog-head .key.primary")).top, key.top, "the key stands where it stood");
  // a list that grows
  await show({ rows: 3, type: "sheet", suggests: true });
  const grown = await box(".dialog");
  assert.deepEqual([grown.top, grown.bottom > more.bottom], [used.top, true], "grown downwards");
  await show({ rows: 30, type: "sheet", suggests: true });
  const full = await box(".dialog");
  assert.ok(full.top < used.top && full.top >= 32 && full.bottom <= 600 - 31, `up to fit: ${JSON.stringify(full)}`);
  await show({ rows: 2, type: "sheet", suggests: true });
  assert.ok(Math.abs((await box(".dialog")).top - used.top) <= 1, "and back where it was");
  // at a browser tab's own text size the page is zoomed: taking the window moves nothing there either
  await open(1000, 700);
  await page.ev("window.at.scale(1.25)");
  await show({ rows: 2, type: "sheet", suggests: true });
  await sleep(150);
  const zoomed = await box(".dialog");
  await page.click(...(await page.middle(`document.querySelector(".dialog-head h2")`)));
  assert.ok(await page.until(`document.querySelector(".dialog-scrim").dataset.still !== undefined`));
  assert.ok(Math.abs((await box(".dialog")).top - zoomed.top) <= 1, "not moved by the taking");
  await page.ev("window.at.scale(1)");
  // the app's window changes size: in the middle again
  await page.resize(1000, 800);
  assert.ok(
    await page.until(`(() => { const r = document.querySelector(".dialog").getBoundingClientRect();
      return Math.abs(r.top - (800 - r.bottom)) <= 1; })()`),
    "in the middle of the new size",
  );
});

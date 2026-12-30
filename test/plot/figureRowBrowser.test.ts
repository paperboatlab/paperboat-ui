// A figure's row of legend keys and its pinned point, in Chromium (figureRow.page.tsx): the row at every width, a mark
// on the key of a curve drawn with dots and of a patch, and the pinned point's × in sight in a small figure. Skipped
// where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

let c: Chromium;
before(async () => {
  if (NO_CHROMIUM) return;
  c = await openChromium("figure-row", { width: 1800, height: 700 });
  await c.navigate(await c.bundle("test/plot/figureRow.page.tsx", { body: "margin:0" }));
  assert.ok(await c.until("typeof window.figureSweep === 'function'"), "the page");
  await c.ev("window.figureShow('marks', 640, 400), document.fonts.ready.then(() => true)");
});
after(async () => c?.close());

const options = { skip: NO_CHROMIUM, timeout: 240_000 };
const counts = JSON.stringify(Array.from({ length: 25 }, (_, i) => i + 2));

test("2 to 26 curves from 300 to 1700 px: the row holds, and a key and N more can be pressed", options, async () => {
  assert.deepEqual(await c.ev<string[]>(`window.figureSweep(${counts}, 300, 1700, 5)`), []);
});

/** Each key's name, with the shapes of its mark ("" for none). */
const marks = () =>
  c.ev<[string, string][]>(
    `[...document.querySelectorAll(".pb-plot2d-above .pb-plot-signal")].map((k) => [
      k.getAttribute("aria-label"),
      [...k.querySelectorAll(".pb-plot-mark svg > *")].map((s) => s.tagName).join(" "),
    ])`,
  );

test(
  "a curve drawn with dots, and a patch, show a piece of their mark on their key; a plain line none",
  options,
  async () => {
    await c.ev(`window.figureShow("marks", 640, 400), true`);
    await sleep(100);
    assert.deepEqual(await marks(), [
      ["model", ""],
      ["measured", "circle"],
      ["sampled", "line circle"],
    ]);
    await c.ev(`window.figureShow("entries", 640, 400), true`);
    await sleep(100);
    assert.deepEqual(await marks(), [
      ["fit", ""],
      ["band", "rect"],
    ]);
  },
);

/** A click in the middle of the plot pins the point under the pointer. */
const pin = async (width: number, height: number) => {
  await c.ev(`window.figureShow("pin", ${width}, ${height}), true`);
  await sleep(300);
  const [px, py] = await c.middle(`document.querySelector(".pb-plot2d .u-over")`);
  await c.click(px, py);
  assert.ok(await c.until(`!!document.querySelector(".pb-plot2d-readout.pinned")`), "pinned");
  await sleep(300);
};
/** What of the pinned readout is out of sight: its × and its values, whole and reachable. */
const hidden = () =>
  c.ev<string[]>(
    `(() => {
      const figure = document.querySelector("#root").getBoundingClientRect();
      const parts = [...document.querySelectorAll(".pb-plot2d-readout.pinned > :is(button, span)")];
      return parts.filter((el) => {
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return el.scrollWidth > el.clientWidth + 1 || r.right > figure.right || r.bottom > figure.bottom || !at || !el.contains(at);
      }).map((el) => el.textContent);
    })()`,
  );

test("a pinned point keeps its room: a line of its own where the bar has none", options, async () => {
  for (const [width, height] of [
    [320, 260],
    [220, 160],
  ]) {
    await pin(width, height);
    assert.equal(
      await c.ev(`!!document.querySelector(".pb-plot-gap .pb-plot2d-readout")`),
      false,
      `${width}: its own line`,
    );
    assert.deepEqual(await hidden(), [], `${width}×${height}: all in sight`);
    await c.ev(`document.querySelector(".pb-plot2d-pin-clear").click(), true`);
    await sleep(100);
    assert.equal(await c.ev(`!!document.querySelector(".pb-plot2d-readout.pinned")`), false, "let go");
  }
  await pin(900, 400);
  assert.equal(
    await c.ev(`!!document.querySelector(".pb-plot-gap .pb-plot2d-readout.pinned")`),
    true,
    "wide: in the bar",
  );
  assert.deepEqual(await hidden(), []);
});

/** Where a figure's title stands, `width` wide with `n` curves: in the row, or over the plot; and whether it is whole. */
const titled = async (title: string, n: number, width: number) => {
  await c.ev(`window.figureTitle(${JSON.stringify(title)}, ${n}, ${width}), true`);
  await sleep(200);
  return c.ev<{ over: boolean; whole: boolean; under: boolean; off: number }>(`(() => {
    const head = document.querySelector(".pb-plot2d-above .pb-plothead"), name = head.querySelector(".pb-plot-name");
    const key = head.querySelector(".pb-plot-signal"), plot = document.querySelector(".pb-plot2d-main");
    const [h, t, p] = [head, name, plot].map((el) => el.getBoundingClientRect());
    const text = document.createRange();
    text.selectNodeContents(name);
    const all = [...text.getClientRects()];
    const left = Math.min(...all.map((r) => r.left)), right = Math.max(...all.map((r) => r.right));
    return {
      over: head.dataset.name === "over",
      whole: name.scrollWidth <= name.clientWidth && left >= h.left - 1 && right <= h.right + 1 && t.bottom <= p.top + 1,
      under: !!key && t.top >= key.getBoundingClientRect().bottom - 1,
      off: Math.round(Math.abs((left + right) / 2 - (h.left + h.right) / 2)),
    };
  })()`);
};

test(
  "a figure's title is never cut: beside its keys where it fits, else on its own line over the plot",
  options,
  async () => {
    const long = "Step response of the closed loop with the tuned controller";
    const beside = await titled(long, 2, 1200);
    assert.deepEqual([beside.over, beside.whole], [false, true]);
    const own = await titled(long, 2, 360);
    assert.deepEqual([own.over, own.whole, own.under], [true, true, true]);
    assert.ok(own.off <= 4, "in the middle");
    const short = await titled("Figure", 2, 360);
    assert.deepEqual([short.over, short.whole], [false, true]);
    const alone = await titled(long, 1, 300);
    assert.deepEqual([alone.over, alone.whole], [true, true]);
    const back = await titled(long, 2, 1200);
    assert.deepEqual([back.over, back.whole], [false, true]);
  },
);

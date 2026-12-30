// A plot's row of signal keys (src/plot/bar/PlotHead.tsx) at every width, in Chromium (plotRow.page.tsx). Its count of
// keys once fed itself: "6 more" is wider than "7 more" in proportional figures, so showing one key made the next
// measurement show another, until React gave up and the page was blank. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

let c: Chromium;
before(async () => {
  if (NO_CHROMIUM) return;
  c = await openChromium("plot-row", { width: 1800, height: 700 });
  await c.navigate(await c.bundle("test/plot/plotRow.page.tsx", { body: "margin:0" }));
  assert.ok(await c.until("typeof window.sweep === 'function'"), "the page");
  await c.ev("window.ready()");
});
after(async () => c?.close());

const options = { skip: NO_CHROMIUM, timeout: 240_000 };
const counts = JSON.stringify(Array.from({ length: 25 }, (_, i) => i + 2));

test("2 to 26 signals from 300 to 1700 px: the row holds, and a key and N more can be pressed", options, async () => {
  assert.deepEqual(await c.ev<string[]>(`window.sweep(${counts}, 300, 1700, 5)`), []);
});

test("numbers that grow longer during a run don't send the row round", options, async () => {
  assert.deepEqual(await c.ev<string[]>(`window.grow(${JSON.stringify([2, 5, 8, 12, 14, 26])}, 300, 1700, 10)`), []);
});

// Whatever the font does: with nothing keeping "N more" one width, the count still can't feed itself.
test("with nothing keeping N more one width, the row still never goes round", options, async () => {
  await c.ev(`(() => {
    const style = document.createElement("style");
    style.textContent = ".pb-plot-rest .pb-plot-count { min-width: 0 !important } .pb-plot-rest { font-variant-numeric: proportional-nums !important } .pb-plot-count { font-variant-numeric: proportional-nums !important }";
    document.head.append(style);
    return true;
  })()`);
  const faults = await c.ev<string[]>(`window.grow(${JSON.stringify([8, 12, 14])}, 300, 1700, 10)`);
  assert.deepEqual(faults, []);
});

/** Where the numbers of a Scope of `n` signals `width` wide are: in its keys, on its screen, in its keys' tooltips. */
const where = async (n: number, width: number, live = true, small = false) => {
  await c.ev(`window.scope(${n}, ${width}, ${live}, ${small}), true`);
  await sleep(200);
  return c.ev<{ fold: string; keys: boolean; screen: string; right: number; top: number; tips: string[]; dot: string }>(
    `(() => {
      const scope = document.querySelector(".instrument.scope"), head = scope.querySelector(".pb-plothead");
      const line = scope.querySelector(".screen > .pb-plot-now"), screen = scope.querySelector(".screen");
      const seen = (el) => !!el && getComputedStyle(el).visibility === "visible" && getComputedStyle(el).display !== "none";
      const [a, b] = [line.lastElementChild.getBoundingClientRect(), screen.getBoundingClientRect()];
      return {
        fold: head.dataset.fold ?? "",
        keys: seen(head.querySelector(".pb-plot-signal .pb-plot-reading")),
        screen: seen(line) ? line.textContent : "",
        right: Math.round(b.right - a.right),
        top: Math.round(a.top - b.top),
        tips: [...head.querySelectorAll(".pb-plot-signals > .pb-plot-signal")].map((k) => k.dataset.tip),
        dot: getComputedStyle(head.querySelector(".pb-plot-state"), "::before").display,
      };
    })()`,
  );
};

test("numbers with no room beside the names stand on the screen, else in the keys' tooltips", options, async () => {
  const wide = await where(2, 900);
  assert.deepEqual([wide.keys, wide.screen], [true, ""]);
  assert.deepEqual(wide.tips, ["Hide signal 1", "Hide signal 2"]);

  const folded = await where(2, 300);
  assert.match(folded.fold, /values/);
  assert.deepEqual([folded.keys, folded.screen], [false, "1.500V1.500V"]);
  assert.ok(folded.right >= 0 && folded.right <= 16 && folded.top >= 0 && folded.top <= 12, JSON.stringify(folded));
  assert.deepEqual(folded.tips, ["Hide signal 1", "Hide signal 2"], "the screen says them");
  await c.ev("window.next(2.25), true");
  await sleep(100);
  assert.equal(await c.ev(`document.querySelector(".pb-plot-now").textContent`), "2.250V2.250V");

  // a small tile's row never has them, and eight numbers don't fit across it either
  const full = await where(8, 320, true, true);
  assert.deepEqual([full.keys, full.screen], [false, ""]);
  assert.equal(full.tips[0], "Hide signal 1\n1.500 V");
  await c.ev("window.next(3), true");
  await sleep(100);
  assert.equal(await c.ev(`document.querySelector(".pb-plot-signal").dataset.tip`), "Hide signal 1\n3.000 V");

  const roomAgain = await where(2, 900);
  assert.deepEqual(roomAgain.tips, ["Hide signal 1", "Hide signal 2"]);
});

test("a result whose word has no room keeps a dot", options, async () => {
  const folded = await where(2, 300, false);
  assert.match(folded.fold, /state/);
  assert.equal(folded.dot, "block");
});

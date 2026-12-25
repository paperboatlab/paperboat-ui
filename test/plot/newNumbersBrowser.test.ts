// A Plot2D given new numbers under the same names draws them, in Chromium (newNumbers.page.tsx): as a plot built with
// them would, at Home; where the user zoomed, if they did; with the hidden curves and the cursors as they were, and no
// old number in a pinned or pointed readout. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

const options = { skip: NO_CHROMIUM, timeout: 60_000 };
let c: Chromium;
if (!NO_CHROMIUM) {
  before(async () => {
    c = await openChromium("new-numbers", { width: 700, height: 700 });
    await c.navigate(await c.bundle("test/plot/newNumbers.page.tsx"));
    assert.ok(await c.until(`document.querySelectorAll("canvas").length === 2`), "the plots");
  });
  after(() => c?.close());
}

const set = async (which: "live" | "twin" | "twinView", spec: object) => {
  await c.ev(`window.${which}(${JSON.stringify(spec)})`);
  await sleep(150);
};
const pixels = (id: string) => c.ev<string>(`document.querySelector("#${id} canvas").toDataURL()`);
const same = async (why: string) => assert.ok((await pixels("live")) === (await pixels("twin")), why);
/** Both built anew, the live one without what a test before left in it. */
async function start(spec: object) {
  await set("live", { curves: 0 });
  await set("live", spec);
  await set("twin", spec);
  await same("the same numbers, the same picture");
}
/** A place in a plot's area, as parts of its width and height. */
const place = (id: string, fx: number, fy: number) =>
  c.ev<[number, number]>(
    `(({ x, y, width, height }) => [x + width * ${fx}, y + height * ${fy}])(document.querySelector("#${id} .u-over").getBoundingClientRect())`,
  );
const mouse = (type: string, [x, y]: [number, number], more: object = {}) =>
  c.send("Input.dispatchMouseEvent", { type, x, y, pointerType: "mouse", ...more });
const readout = () => c.ev<string>(`document.querySelector("#live .pb-plot2d-readout").textContent`);

for (const [what, from, to] of [
  ["curves", {}, { amp: 3 }],
  ["curves over a longer x", {}, { to: 20 }],
  ["a lines layer", { curves: 0, layer: "lines" }, { curves: 0, layer: "lines", amp: 3 }],
  ["a heatmap", { layer: "heatmap" }, { layer: "heatmap", amp: 3 }],
] as const)
  test(`new numbers are drawn: ${what}`, options, async () => {
    await start(from);
    const before = await pixels("live");
    await set("live", to);
    await set("twin", to);
    assert.ok((await pixels("live")) !== before, "drawn again");
    await same("as a plot built with them");
  });

test("from no curves to some and back", options, async () => {
  await start({ curves: 0 });
  for (const spec of [{}, { curves: 0 }, { amp: 2 }]) {
    await set("live", spec);
    await set("twin", spec);
    await same(JSON.stringify(spec));
  }
});

test("new arrays with the same numbers draw nothing", options, async () => {
  await start({ layer: "lines" });
  await c.ev(`document.querySelector("#live canvas").pbKept = true`);
  const drawn = await c.ev<number>("window.draws");
  for (let i = 0; i < 3; i++) await set("live", { layer: "lines" });
  assert.equal(await c.ev("window.draws"), drawn);
  assert.equal(await c.ev(`document.querySelector("#live canvas").pbKept`), true, "not built again");
});

test("a zoomed plot stays where it is, and Home then has all the new numbers", options, async () => {
  await start({});
  await mouse("mouseWheel", await place("live", 0.3, 0.5), { deltaX: 0, deltaY: -240 });
  await sleep(150);
  const [x0, x1, y0, y1] = await c.ev<number[]>("window.view");
  assert.ok(x1 - x0 < 10, "zoomed in");
  await mouse("mouseMoved", [690, 690]);
  const next = { amp: 2, to: 20 };
  await set("live", next);
  // built at Home and zoomed after, as the live one was: the margins its labels hang into are the same
  await set("twin", next);
  await set("twinView", { x: [x0, x1], y: [y0, y1] });
  await same("the new numbers, at the zoomed place");
  await c.ev(`document.querySelector('#live button[aria-label^="Home"]').click()`);
  await set("twin", next);
  await c.ev("document.activeElement.blur()");
  await same("Home: the new numbers' whole extent, x too");
});

test("hidden curves stay hidden, and the cursors stay", options, async () => {
  await start({});
  for (const id of ["live", "twin"]) {
    await c.ev(`[...document.querySelectorAll("#${id} .pb-plot2d-legend button")].at(-1).click()`);
    await c.ev(`document.querySelector('#${id} button[title^="Dual measurement"]').click()`);
  }
  await c.ev("document.activeElement.blur()");
  await sleep(150);
  await same("the same things done to both");
  const before = await readout();
  await set("live", { amp: 3 });
  // the twin keeps what was done to it: its numbers change, so it is compared through a plot built with them too
  await set("twin", { amp: 3 });
  await c.ev(`[...document.querySelectorAll("#twin .pb-plot2d-legend button")].at(-1).click()`);
  await c.ev(`document.querySelector('#twin button[title^="Dual measurement"]').click()`);
  await c.ev("document.activeElement.blur()");
  await sleep(150);
  await same("one curve hidden, A and B where they were");
  assert.notEqual(await readout(), before, "A and B read the new numbers");
});

test("a pinned point follows its x, or goes; what is under the pointer is never old", options, async () => {
  await start({ curves: 1 });
  // the curve's sample at x = 4: sin(2) = 0.91
  const at = await c.ev<[number, number]>(
    `(({ x, y, width, height }) => [x + width * 0.4, y + height * (1 - (0.91 - (-0.96)) / (1 - (-0.96)))])(document.querySelector("#live .u-over").getBoundingClientRect())`,
  );
  await mouse("mouseMoved", at);
  await sleep(100);
  assert.match(await readout(), /x=4(\.0+)?y=0\.91/, "pointing at it");
  await set("live", { curves: 1, amp: 3 });
  assert.match(await readout(), /y=(?!0\.91)/, "under the pointer, nothing of the old numbers");

  await set("live", { curves: 1 });
  await mouse("mouseMoved", at);
  await mouse("mousePressed", at, { button: "left", clickCount: 1 });
  await mouse("mouseReleased", at, { button: "left", clickCount: 1 });
  await mouse("mouseMoved", [690, 690]);
  await sleep(100);
  assert.match(await readout(), /x=4(\.0+)?y=0\.91/, "pinned");
  await set("live", { curves: 1, amp: 3 });
  assert.match(await readout(), /x=4(\.0+)?y=2\.73/, "the same x, its new value");
  await set("live", { curves: 1, amp: 3, gap: true });
  assert.doesNotMatch(await readout(), /[xy]=/, "no sample there any more: the point is gone");
});

test("a pinned heatmap cell reads its new value", options, async () => {
  await start({ layer: "heatmap" });
  // the upper right cell of the four, which holds 3 times the amplitude, at most 6
  const at = await place("live", 0.75, 0.25);
  await mouse("mouseMoved", at);
  await mouse("mousePressed", at, { button: "left", clickCount: 1 });
  await mouse("mouseReleased", at, { button: "left", clickCount: 1 });
  await mouse("mouseMoved", [690, 690]);
  await sleep(100);
  assert.match(await readout(), /z=3/);
  await set("live", { layer: "heatmap", amp: 3 });
  assert.match(await readout(), /z=2/);
});

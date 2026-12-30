// What a plot's popovers do, in Chromium (plotMore.page.tsx): ↑↓ Home End in their lists, the kit's tooltips in them,
// closing when the key they hang from goes away, one at a time, and a trigger set to Once armed again. Skipped where no
// Chromium is installed.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

let c: Chromium;
let url = "";
before(async () => {
  if (NO_CHROMIUM) return;
  c = await openChromium("plot-more", { width: 900, height: 900 });
  url = await c.bundle("test/plot/plotMore.page.tsx", { body: "margin:0" });
});
after(async () => c?.close());
beforeEach(async () => {
  if (NO_CHROMIUM) return;
  await c.navigate(url);
  assert.ok(await c.until("document.querySelectorAll('canvas').length >= 2"), "the plots");
  await c.settle();
});

const options = { skip: NO_CHROMIUM, timeout: 60_000 };
const q = JSON.stringify;
const count = (sel: string) => c.ev<number>(`document.querySelectorAll(${q(sel)}).length`);
const at = () =>
  c.ev<string>(
    `(document.activeElement.getAttribute("aria-label") || document.activeElement.textContent || "").trim()`,
  );
const onPlot = (name: string) =>
  c.ev<boolean>(`document.activeElement === document.querySelector("#${name} figure.scope")`);
const press = async (sel: string) => {
  await c.ev(`document.querySelector(${q(sel)}).click()`);
  await sleep(150);
};
const pointer = async (sel: string) => {
  const [x, y] = await c.middle(`document.querySelector(${q(sel)})`);
  await c.click(x, y);
  await sleep(150);
};
const hover = async (sel: string) => {
  const [x, y] = await c.middle(`document.querySelector(${q(sel)})`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, pointerType: "mouse" });
  await sleep(700);
  return c.ev<string>(`document.querySelector(".bar-tip")?.textContent ?? ""`);
};
const keys = async (...names: string[]) => {
  const seen: string[] = [];
  for (const name of names) {
    await c.key(name);
    seen.push(await at());
  }
  return seen;
};

test("↑ ↓ Home End move in More's lists, in N more and in Add signal", options, async () => {
  await press("#one .pb-plot-morekey");
  await c.ev(`document.querySelector(".pb-plot-items .menu-item:not([aria-disabled])").focus(), true`);
  const items = await c.ev<string[]>(
    `[...document.querySelectorAll('.pb-plot-items .menu-item:not([aria-disabled="true"])')].map((e) => e.textContent.trim())`,
  );
  assert.ok(items.length > 2, `${items}`);
  assert.deepEqual(await keys("ArrowDown", "End", "ArrowDown", "Home", "ArrowUp"), [
    items[1],
    items.at(-1),
    items[0],
    items[0],
    items.at(-1),
  ]);
  await c.key("Escape");

  await press("#one .pb-plot-rest");
  const rest = await c.ev<string[]>(
    `[...document.querySelectorAll(".pb-plot-others .pb-plot-signal")].map((e) => e.getAttribute("aria-label"))`,
  );
  assert.ok(rest.length > 1, "signals wait");
  await c.ev(`document.querySelector(".pb-plot-others .pb-plot-signal").focus(), true`);
  assert.deepEqual(await keys("ArrowDown", "End", "Home"), [rest[1], rest.at(-1), rest[0]]);
  await c.key("Escape");

  await press("#one .pb-plot-add");
  await c.ev(`document.querySelector(".pb-plot-pop input").focus(), true`);
  assert.deepEqual(await keys("ArrowDown", "ArrowDown", "End", "ArrowDown"), ["gain.y", "sum.y", "step.y", "gain.y"]);
  await c.key("Escape");

  await press("#one .pb-plot-span");
  await c.ev(`document.querySelector(".pb-plot-items .menu-item").focus(), true`);
  const spans = await keys("ArrowDown", "End");
  assert.equal(spans[1], "Whole run");
});

test(
  "the popovers' controls have the kit's tooltips: G at Grid, T at Trigger, the drag at Level",
  options,
  async () => {
    await press("#one .pb-plot-morekey");
    assert.equal(await hover(".pb-plot-pop .switch"), "GridG");
    assert.equal(await hover(".pb-plot-pop .select"), "TriggerT");
    await c.key("Escape");
    await c.ev(`window.moreSet("one", { trigger: { source: "s0", level: 0, edge: "rising" } }), true`);
    await sleep(150);
    await pointer("#one .pb-plot-trigger");
    assert.match(await hover('.pb-plot-pop input[aria-label="Trigger level"]'), /drag it/i);
    assert.equal(await hover('.pb-plot-pop [role="radio"]'), "TriggerT");
  },
);

test("a popover whose key goes away or folds closes, and the focus goes to the plot", options, async () => {
  const gone = async (what: string) => {
    await sleep(200);
    assert.equal(await count(".pop-float"), 0, `${what}: closed`);
    assert.ok(await onPlot("one"), `${what}: the focus on the plot, not ${await at()}`);
  };
  await pointer("#one .pb-plot-morekey");
  await c.ev(`document.querySelector(".pb-plot-pop .switch").focus(), true`);
  await c.ev(`window.moreSize("one", 700, 190), true`);
  await gone("More, the plot low");
  await c.ev(`window.moreSize("one", 700, 340), true`);
  await sleep(200);

  await pointer("#one .pb-plot-add");
  await c.ev(`window.moreSize("one", 700, 190), true`);
  await gone("Add signal, the plot low");
  await c.ev(`window.moreSize("one", 700, 340), true`);
  await sleep(200);

  await pointer("#one .pb-plot-rest");
  await c.ev(`document.querySelector(".pb-plot-others .pb-plot-signal").focus(), true`);
  await c.ev(`window.moreSize("one", 700, 190), true`);
  await gone("N more, the plot low");
  await c.ev(`window.moreSize("one", 700, 340), true`);
  await sleep(200);

  await pointer("#one .pb-plot-span");
  await c.ev(`window.moreSize("one", 330, 340), true`);
  await gone("Time shown, folded into More");
  await c.ev(`window.moreSize("one", 700, 340), true`);
  await sleep(200);

  await c.ev(`window.moreSet("one", { trigger: { source: "s0", level: 0 } }), true`);
  await sleep(150);
  await pointer("#one .pb-plot-trigger");
  await c.ev(`window.moreSet("one", { trigger: undefined }), true`);
  await gone("Trigger, turned off from elsewhere");
});

test("one plot's popover at a time, from the keyboard too", options, async () => {
  await c.ev(`document.querySelector("#one .pb-plot-morekey").focus(), true`);
  await c.key("Enter");
  await sleep(150);
  await c.ev(`document.querySelector("#two .pb-plot-morekey").focus(), true`);
  await c.key("Enter");
  await sleep(150);
  assert.equal(await count(".pb-plot-pop"), 1);
  await c.ev(`document.querySelector("#one .pb-plot-rest").focus(), true`);
  await c.key("Enter");
  await sleep(150);
  assert.equal(await count(".pb-plot-pop"), 0);
  assert.equal(await count(".pb-plot-others"), 1);
});

test("a trigger set to Once that has fired is armed again by Freeze", options, async () => {
  const status = () => c.ev<string>(`document.querySelector("#one .pb-results").dataset.status`);
  const until = async (want: string) => {
    for (let i = 0; i < 40 && (await status()) !== want; i++) {
      await c.ev("window.moreStep(10), true");
      await sleep(30);
    }
    assert.equal(await status(), want);
  };
  await c.ev(`window.moreSet("one", { trigger: { source: "s0", level: 0, single: true } }), true`);
  await until("frozen"); // fired
  await c.ev(`document.querySelector("#one figure.scope").focus(), true`);
  await c.key("f");
  await sleep(150);
  assert.equal(await status(), "armed", "not held again at the edge it fired at");
  await until("frozen"); // and fires at the next one
});

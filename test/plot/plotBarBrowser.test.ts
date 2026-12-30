// The plots' row and bar (src/plot/bar/) in Chromium (plotBar.page.tsx): many signals in one row with the rest behind
// "N more", a sample rewriting numbers alone, the short form of a low plot, and what a keyboard and a screen reader get.
// Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

let c: Chromium;
before(async () => {
  if (NO_CHROMIUM) return;
  c = await openChromium("plot-bar", { width: 900, height: 900 });
  await c.navigate(await c.bundle("test/plot/plotBar.page.tsx", { body: "margin:0" }));
  assert.ok(await c.until("document.querySelectorAll('canvas').length >= 3"), "the plots");
  await c.settle();
});
after(async () => c?.close());

const options = { skip: NO_CHROMIUM, timeout: 60_000 };
const count = (sel: string) => c.ev<number>(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
const texts = (sel: string) =>
  c.ev<string[]>(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim())`);
const click = async (sel: string) => {
  await c.ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
  await sleep(100);
};

test("26 signals stand in one row, the rest behind N more, the same keys in its list", options, async () => {
  const head = "#many .pb-plothead";
  assert.ok((await c.ev<number>(`document.querySelector("${head}").offsetHeight`)) <= 26, "one row");
  const out = await count(`${head} .pb-plot-signals > .pb-plot-signal.pb-plot-away`);
  assert.ok(out > 0 && out < 26, `${out} wait`);
  assert.deepEqual(await texts(`${head} .pb-plot-rest`), [`${out} more`]);
  await click(`${head} .pb-plot-rest`);
  assert.equal(await count(".pb-plot-others .pb-plot-signal"), out);
  assert.equal((await texts(".pb-plot-others .pb-plot-signame")).at(-1), "signal 26");
  await click(".pb-plot-others .pb-plot-signal");
  assert.equal(
    await c.ev(`document.querySelector(".pb-plot-others .pb-plot-signal").getAttribute("aria-pressed")`),
    "false",
  );
  await c.key("Escape");
  await sleep(100);
  assert.equal(await count(".pb-plot-others"), 0);
});

test("a sample rewrites the numbers alone: nothing of the row or the bar is drawn again", options, async () => {
  const step = async (n: number) => {
    for (let i = 0; i < n; i++) {
      await c.ev("window.step(), true");
      await sleep(40);
    }
  };
  await step(40); // the numbers' boxes reach their widest
  await c.ev(`(() => {
    window.changed = [];
    window.watch = new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target.nodeType === 3 ? r.target.parentElement : r.target;
        window.changed.push(r.type + " " + el.className + (r.attributeName ? " " + r.attributeName : ""));
      }
    });
    for (const part of document.querySelectorAll("#many :is(.pb-plothead, .pb-plotbar)"))
      window.watch.observe(part, { subtree: true, childList: true, attributes: true, characterData: true });
  })()`);
  const number = () => c.ev<string>(`document.querySelector("#many .pb-plothead .pb-plot-value").textContent`);
  const was = await number();
  await step(10);
  assert.notEqual(await number(), was, "the numbers run");
  const changed = await c.ev<string[]>("(window.watch.disconnect(), window.changed)");
  assert.ok(changed.length, "seen");
  assert.deepEqual([...new Set(changed)], ["characterData pb-plot-value"]);
});

test("a low plot has its name, state and keys in one row under it, its signals in More", options, async () => {
  assert.equal(await count("#low .pb-plothead"), 0);
  assert.deepEqual(await texts("#low .pb-plot-caption .pb-plot-name"), ["low"]);
  assert.equal(await count("#low .pb-plot-caption .pb-plotbar"), 1);
  assert.equal(await count("#low .scope-legend"), 1);
  assert.equal(await count("#low .scope-legend button"), 0, "the legend is text");
  await click("#low .pb-plot-morekey");
  assert.deepEqual(await texts(".pb-plot-pop .pb-plot-signame"), ["signal 1", "signal 2"]);
  assert.ok((await texts(".pb-plot-pop .pb-plot-keys button")).includes("Add signal"));
  await click(".pb-plot-pop .pb-plot-signal");
  assert.equal(await count("#low .scope-entry.off"), 1);
  await click(".pb-plot-pop .pb-plot-signal");
  await c.key("Escape");
  await sleep(100);
});

test("a figure changes form as its height does", options, async () => {
  const form = async () => ({
    row: await count("#figure .pb-plothead"),
    // the title over the plot, as the script draws it: a short figure's alone
    over: await texts("#figure .pb-plot2d-title"),
    legend: await count("#figure .pb-plot2d-legend .pb-plot2d-entry"),
  });
  assert.deepEqual(await form(), { row: 1, over: [], legend: 0 });
  await c.ev("window.tall(200), true");
  await sleep(200);
  assert.deepEqual(await form(), { row: 0, over: ["Step response"], legend: 2 });
  assert.ok(
    await c.ev<boolean>(
      `(() => { const at = (s) => document.querySelector("#figure " + s).getBoundingClientRect(); return at(".pb-plot2d-title").bottom <= at(".u-over").top; })()`,
    ),
    "the title stands above the plot",
  );
  assert.equal(await count("#figure .pb-plot-caption .pb-plot-name"), 0, "and not again in the row under it");
  assert.equal(await count("#figure .pb-plot2d-legend button"), 0);
  await click("#figure .pb-plot-morekey");
  assert.deepEqual(await texts(".pb-plot-pop .pb-plot-signame"), ["position", "speed"]);
  await c.key("Escape");
  await c.ev("window.tall(300), true");
  await sleep(200);
  assert.deepEqual(await form(), { row: 1, over: [], legend: 0 });
});

test("Tab goes through in reading order, and every key has its name where only its icon shows", options, async () => {
  await c.ev(`document.querySelector("#many .pb-plot-add").focus()`);
  const at = () =>
    c.ev<string>(`(() => {
      const el = document.activeElement;
      return el.getAttribute("aria-label") || el.textContent.trim();
    })()`);
  const order: string[] = [];
  for (let i = 0; i < 6; i++) {
    await c.key("Tab");
    order.push(await at());
  }
  assert.deepEqual(order, ["Freeze", "Time", "Last 10 s", "Move", "Fit", "Measure"]);
  assert.deepEqual(
    await c.ev(
      `[...document.querySelectorAll("#many .pb-plotbar [role=radiogroup]")].map((g) => g.getAttribute("aria-label"))`,
    ),
    ["View", "Drag to"],
  );
  assert.equal(await count("#many .pb-plotbar button[aria-pressed]"), 2, "Freeze and Measure");
  // the low plot's bar has no room for words: the names stay
  const names = await c.ev<string[]>(
    `[...document.querySelectorAll("#low button")].map((b) => b.getAttribute("aria-label") || b.textContent.trim())`,
  );
  assert.ok(names.length > 3 && names.every(Boolean), names.join(", "));
});

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, SHIFT, sleep } from "./browser.ts";

// A bottom panel with a foot (Panel `foot`), in Chromium (panelFoot.page.tsx): its head is a strip at the foot of its
// card, which reaches the bay's inner edge, the same strip when hidden; the foot's notch covers neither end of the strip in a
// narrow bay or a wide one; Tab goes start, notch, hide key, body; hiding the panel leaves the focus in the notch; a key
// with `data-tip` shows its lines on a pointer resting on it and on keyboard focus (tipsRef), above it where there is
// no room below. Without `foot` the panel is as before. PANEL_SHOTS=<dir> saves screenshots.

const HEIGHT = 500;
let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("panel-foot", { width: 1100, height: HEIGHT });
  url = await page.bundle("test/panelFoot.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const open = async (query = "") => {
  await page.resize(1100, HEIGHT);
  // a window in front has the focus, and only then does a page hear of it moving
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.navigate(`${url}?${query}`);
  await page.until('!!document.querySelector(".notch-peek")');
  await ev("document.fonts.ready.then(() => true)");
  await page.settle();
};

type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };
const rect = (selector: string) =>
  ev<Rect>(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })()`);
const style = (selector: string, name: string) =>
  ev<string>(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).${name}`);
const panel = ".panel.bottom";
const strip = `${panel} > .pb-foot-strip`;
const hideKey = `${panel} .hide-key`;
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 0.6, `${what}: ${a} and ${b}`);

test("one card to the bay's inner edge: the body at its top, the head a strip at its foot", options, async () => {
  await open();
  const [bay, box, foot, body] = [
    await rect(".bay"),
    await rect(panel),
    await rect(strip),
    await rect(`${panel} > .panel-body`),
  ];
  assert.notEqual(await style(panel, "backgroundColor"), "rgba(0, 0, 0, 0)", "the whole panel is the card");
  assert.equal(await style(panel, "borderTopWidth"), "1px");
  assert.equal(await style(panel, "borderBottomWidth"), "0px", "no line of its own on the bay's");
  assert.equal(await style(`${panel} > .panel-body`, "borderTopWidth"), "0px");
  near(box.height, 220, "the panel keeps the app's height");
  near(foot.height, 40, "the strip's height");
  near(body.top, box.top + 1, "the body opens the panel: nothing above it");
  near(body.bottom, foot.top, "the strip is under the body");
  near(foot.bottom, box.bottom, "the strip is the card's foot");
  near(box.bottom, bay.bottom - 1, "the card reaches the bay's inner edge");
  const name = await rect("#name");
  near(name.left, foot.left + 12, "the name at the strip's left end");
  near((await rect(hideKey)).right, foot.right - 5, "the hide key at its right end");
  near((name.top + name.bottom) / 2, (foot.top + foot.bottom) / 2, "the name on the strip's middle line");
  page.save("PANEL_SHOTS", "foot", await page.shot());
});

test("hidden, the strip is all that shows and stays where it was", options, async () => {
  await open();
  const [foot, name, key] = [await rect(strip), await rect("#name"), await rect(hideKey)];
  await ev("window.toggle()");
  await page.settle();
  near((await rect(panel)).height, 40, "hidden: the strip's height");
  for (const [was, selector] of [
    [foot, strip],
    [name, "#name"],
    [key, hideKey],
  ] as const) {
    const now = await rect(selector);
    for (const side of ["left", "top", "right", "bottom"] as const) near(now[side], was[side], `${selector} ${side}`);
  }
  assert.equal(await style(`${panel} > .panel-body`, "visibility"), "hidden");
  assert.equal(await ev(`document.querySelector(${JSON.stringify(hideKey)}).getAttribute("aria-label")`), "Show REPL");
});

/** The notch as drawn (its outline, fillets and all) meets neither end of the strip, and each end's key is on top. */
const clear = async (at: string) => {
  const notch = await rect(".notch-fill");
  assert.ok(notch.width > 20, `${at}: the notch is drawn`);
  for (const end of [".pb-foot-start", ".pb-foot-end"]) {
    const r = await rect(end);
    assert.ok(r.width > 0, `${at}: ${end} is there`);
    assert.ok(
      notch.right <= r.left || notch.left >= r.right || notch.bottom <= r.top || notch.top >= r.bottom,
      `${at}: the notch meets ${end}: ${JSON.stringify({ notch, end: r })}`,
    );
  }
  for (const key of ["#name", hideKey]) {
    const own =
      await ev<boolean>(`(() => { const k = document.querySelector(${JSON.stringify(key)}), r = k.getBoundingClientRect();
      return k.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })()`);
    assert.ok(own, `${at}: ${key} is covered`);
  }
};

test("the foot's notch covers neither end of the strip, at rest and open", options, async () => {
  for (const width of [360, 520, 1000]) {
    await open(`w=${width}`);
    await clear(`${width} at rest`);
    await ev("window.dockOpen(true)");
    await sleep(400);
    await page.settle();
    await clear(`${width} open`);
  }
});

const focused = () =>
  ev<string>(
    `(() => { const a = document.activeElement; return a.id || a.getAttribute("aria-label") || a.tagName; })()`,
  );
const press = async (key: string, modifiers = 0) => {
  await page.key(key, modifiers);
  await sleep(120);
};

test("Tab goes the name, the notch, the hide key, then the body", options, async () => {
  await open();
  await ev(`document.querySelector("#main").focus()`);
  const seen: string[] = [];
  for (let i = 0; i < 10 && seen.at(-1) !== "input"; i++) {
    await press("Tab");
    const now = await focused();
    if (seen.at(-1) !== now) seen.push(now);
  }
  const order = seen.filter((s) => s !== "Run controls");
  assert.deepEqual(order, ["name", "run", "chip", "Hide REPL", "input"]);
  await press("Tab", SHIFT);
  assert.equal(await focused(), "Hide REPL", "and back");
});

test("hiding the panel leaves the focus in the foot; in the body, it goes to the main view", options, async () => {
  await open();
  await ev(`document.querySelector("#input").focus()`);
  await ev(`window.dockOpen(true)`);
  await sleep(400);
  await ev(`document.querySelector("#run").focus()`);
  await ev("window.toggle()");
  await sleep(200);
  assert.equal(await focused(), "run", "a key in the foot keeps the focus");
  await ev("window.toggle()");
  await sleep(200);
  assert.equal(await focused(), "run");
  await ev(`document.querySelector("#input").focus()`);
  await ev("window.toggle()");
  await sleep(200);
  assert.equal(await focused(), "main", "from the body it goes to the main view, as before");
});

const tip = () => ev<string | null>('document.querySelector(".bar-tip")?.textContent ?? null');

test("a key with data-tip says its lines from the keyboard and under a resting pointer", options, async () => {
  await open();
  await ev(`document.querySelector("#main").focus()`);
  await press("Tab");
  assert.equal(await focused(), "name");
  assert.equal(await tip(), "3 runs", "on keyboard focus, at once");
  await press("Escape");
  assert.equal(await tip(), null, "Esc hides it");
  for (let i = 0; i < 6 && (await focused()) !== "chip"; i++) await press("Tab");
  assert.equal(await focused(), "chip");
  await sleep(200);
  assert.equal(await tip(), "Julia 1.11.9\nLast run 3.8 s");
  const [t, chip] = [await rect(".bar-tip"), await rect("#chip")];
  assert.ok(t.bottom <= chip.top, "no room below: above the key");
  assert.ok(t.height > 28, `two lines: ${t.height}`);
  assert.ok(t.left >= 0 && t.right <= 1100 && t.top >= 0, "inside the window");
  page.save("PANEL_SHOTS", "tip", await page.shot());
  // the pointer: after its rest, not before; gone with the pointer
  await ev(`document.activeElement.blur()`);
  assert.equal(await tip(), null);
  const name = await rect("#name");
  const move = (x: number, y: number) =>
    page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, pointerType: "mouse" });
  await move(name.left + name.width / 2, name.top + name.height / 2);
  await sleep(100);
  assert.equal(await tip(), null);
  await sleep(700);
  assert.equal(await tip(), "3 runs");
  await move(5, 5);
  await sleep(100);
  assert.equal(await tip(), null);
});

test(
  "a toast stands above the strip, off the hide key; without a foot it keeps the window's corner",
  options,
  async () => {
    for (const hidden of ["", "&hidden=1"]) {
      await open(`w=1100&toast=1${hidden}`);
      const [toast, strip] = [await rect(".toast"), await rect(".pb-foot-strip")];
      assert.ok(toast.bottom <= strip.top, `${toast.bottom} over ${strip.top}`);
    }
    await open("foot=0&toast=1");
    assert.equal(await ev('getComputedStyle(document.querySelector(".toasts")).bottom'), "14px");
  },
);

test("without a foot the panel is as before: a head over its body, hidden to the head", options, async () => {
  await open("foot=0");
  assert.deepEqual(
    await ev(
      `[document.querySelector(${JSON.stringify(panel)}).className, ...[...document.querySelector(${JSON.stringify(panel)}).children].map((c) => c.className)]`,
    ),
    ["panel bottom low", "panel-head", "panel-body"],
  );
  await ev("window.toggle()");
  await page.settle();
  near((await rect(panel)).height, 36, "hidden: the head's height");
});

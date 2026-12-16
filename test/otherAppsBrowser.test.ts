import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// Settings › General › Other apps in Chromium (otherApps.page.tsx): the two settings as picture cards. Each picture is
// still until its card is hovered or takes the keyboard focus, runs once and never loops; the chosen ones run once as
// the section comes into view; with reduced motion nothing runs; arrows choose, mirrored right to left; and it all stays
// inside the window at 390, 820 and 1440 px and at 125 %. OTHER_APPS_SHOTS=<dir> saves screenshots. Skipped where no
// Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("other-apps", { width: 1120, height: 800 });
  url = await page.bundle("test/otherApps.page.tsx", {
    body: "margin:0;font:var(--size-sm)/1.45 var(--font-sans);color:var(--text)",
  });
});
after(() => page?.close());

const open = async (query = "") => {
  await page.navigate(url + query);
  await page.until('!!document.querySelector(".settings-section")');
  await page.ev("document.fonts.ready.then(() => true)");
  await page.click(2, 2); // the pointer off the cards
};
const toSection = () =>
  page.ev(
    `[...document.querySelectorAll(".settings-section h3")].find((h) => h.textContent === "Other apps").scrollIntoView()`,
  );
const card = (label: string) =>
  `[...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent === ${JSON.stringify(label)})`;
const center = (label: string) =>
  page.ev<[number, number]>(
    `(() => { const r = ${card(label)}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  );
/** The animations running or run in a card's picture: their names, how often each runs and how long, ms. */
const runs = (label: string) =>
  page.ev<[string, number, number][]>(
    `${card(label)}.querySelector("svg").getAnimations({ subtree: true }).map((a) => [a.animationName, a.effect.getTiming().iterations, a.effect.getTiming().duration]).filter(([name]) => name)`,
  );
const playing = () => page.ev<string[]>(`[...document.querySelectorAll("[data-play]")].map((b) => b.textContent)`);
const save = async (name: string) => page.save("OTHER_APPS_SHOTS", name, await page.shot());
const CARDS = [
  ["Preview first", 2000],
  ["Straight to the app", 2800],
  ["In this window", 2600],
  ["In a new window", 1600],
] as const;

test("the chosen cards run once as the section comes into view, one after the other", options, async () => {
  await page.resize(1120, 420); // the section below the fold
  await open();
  await sleep(700);
  assert.deepEqual(await playing(), [], "not in view yet: nothing runs");
  await toSection();
  await sleep(150);
  assert.deepEqual(await playing(), []);
  await sleep(600);
  assert.deepEqual(await playing(), ["Preview first"]);
  await sleep(2200);
  assert.deepEqual(await playing(), ["Preview first", "In this window"]);
  await sleep(2900);
  assert.deepEqual(await playing(), [], "and done: nothing again");
  await page.resize(1120, 800);
});

test("a card is still until the pointer or the keyboard focus is on it, then runs once", options, async () => {
  await open();
  await toSection();
  await page.until("!document.querySelector('[data-play]')", 200, 50);
  await sleep(5600);
  for (const [label, ms] of CARDS) {
    assert.deepEqual(await runs(label), [], `${label}: still`);
    const [x, y] = await center(label);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    const on = await runs(label);
    assert.ok(on.length > 0, `${label}: runs on hover`);
    for (const [name, times, duration] of on) assert.deepEqual([times, duration], [1, ms], `${label} ${name}`);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 });
  }
  // the keyboard: Tab reaches the chosen card, the arrows choose and focus the next, and its picture runs
  await page.ev(`${card("Preview first")}.focus({ focusVisible: false })`);
  await page.key("ArrowRight");
  assert.equal(await page.ev("document.activeElement.textContent"), "Straight to the app");
  assert.equal(await page.ev("window.settings.otherFiles"), "app");
  assert.equal(await page.ev("document.activeElement.matches(':focus-visible')"), true);
  assert.ok((await runs("Straight to the app")).length > 0, "runs on keyboard focus");
  await save("cards-keyboard-focus");
  await page.key("ArrowLeft");
  assert.equal(await page.ev("window.settings.otherFiles"), "preview");
  assert.ok((await runs("Preview first")).length > 0);
});

test("right to left the arrows go the way the row reads", options, async () => {
  await open("?dir=rtl");
  await toSection();
  await page.ev(`${card("Preview first")}.focus()`);
  const [first, second] = [await center("Preview first"), await center("Straight to the app")];
  assert.ok(second[0] < first[0], "the second card is at the left");
  await page.key("ArrowLeft");
  assert.equal(await page.ev("window.settings.otherFiles"), "app");
});

test("with reduced motion nothing runs", options, async () => {
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  try {
    await open();
    await toSection();
    await sleep(700);
    for (const [label] of CARDS) {
      const [x, y] = await center(label);
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      assert.deepEqual(await runs(label), [], label);
    }
  } finally {
    await page.send("Emulation.setEmulatedMedia", { features: [] });
  }
});

test("the rows stay inside their section: 390, 820 and 1440 px, 125 %, right to left", options, async () => {
  for (const [name, width, query] of [
    ["cards-1440-light", 1440, ""],
    ["cards-1440-dark", 1440, "?theme=dark"],
    ["cards-820-125", 820, "?scale=1.25"],
    ["cards-820-rtl", 820, "?dir=rtl"],
    ["cards-390-light", 390, ""],
    ["cards-390-dark-rtl", 390, "?dir=rtl&theme=dark"],
  ] as const) {
    await page.resize(width, 800);
    await open(query);
    await toSection();
    const out = await page.ev<string[]>(
      `[...document.querySelectorAll(".pb-set-cards")].flatMap((row) => { const r = row.getBoundingClientRect();
        return [...row.querySelectorAll('[role="radio"], .sl')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < r.left - 5 || b.right > r.right + 5; }).map((e) => e.textContent); })`,
    );
    assert.deepEqual(out, [], name);
    const sideways = "((p) => p.scrollWidth - p.clientWidth)(document.querySelector('.settings-page'))";
    assert.equal(await page.ev(sideways), 0, `${name}: nothing scrolls sideways`);
    const squeezed = await page.ev<number>(
      `Math.min(...[...document.querySelectorAll(".settings-section .set-row .sl")].map((e) => e.getBoundingClientRect().width / Number(document.documentElement.style.zoom || 1)))`,
    );
    assert.ok(squeezed >= 179, `${name}: a row's words keep their width, ${squeezed}`);
    await save(name);
  }
});

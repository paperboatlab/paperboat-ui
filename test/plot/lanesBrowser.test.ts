// The labels of a Scope's lanes (drawLanes, lanes.page.tsx), in Chromium: nothing lies on anything else, however low
// the lanes. Skipped where no Chromium is installed. LANES_SHOTS=<dir> saves pictures.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";
import type { Written } from "./lanes.page.tsx";

let c: Chromium;
before(async () => {
  if (NO_CHROMIUM) return;
  c = await openChromium("lanes");
  await c.resize(1220, 440);
  await c.navigate(await c.bundle("test/plot/lanes.page.tsx", { body: "margin:0" }));
  assert.ok(await c.until("typeof window.board === 'function'"), "the page");
});
after(async () => c?.close());

const options = { skip: NO_CHROMIUM, timeout: 120_000 };
const UNITS = ["rad", "A", "V", "N m", "°C", "rad/s"];
const CARDS = ["S2", "M2", "S4", "M4", "S6", "M6"]; // the order they stand in

const shot = async (name: string) => {
  const dir = process.env.LANES_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${name}.png`, Buffer.from(await c.shot(), "base64"));
};

/** What stands at the lanes of each canvas, the time labels under them left out, and the canvases' sizes. */
const written = () =>
  c.ev<{ texts: Written[]; width: number; height: number }[]>(`[...document.querySelectorAll(".u-wrap canvas")].map(
    (canvas) => ({
      texts: (canvas.written ?? []).filter((t) => t.align !== "center" && t.align !== "start"),
      width: canvas.width,
      height: canvas.height,
    }))`);

/** That no two of a canvas's texts lie on each other and each is all on it. */
const clear = (of: { texts: Written[]; width: number; height: number }, where: string) => {
  for (const [i, a] of of.texts.entries()) {
    assert.ok(a.left >= -0.5 && a.right <= of.width + 0.5, `${where}: ${a.text} is cut at the side`);
    assert.ok(a.top >= -0.5 && a.bottom <= of.height + 0.5, `${where}: ${a.text} is cut`);
    for (const b of of.texts.slice(i + 1))
      assert.ok(
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
        `${where}: ${a.text} lies on ${b.text}`,
      );
  }
};

/** Each unit written, with what stands beside it at its right. */
const beside = (texts: Written[]) =>
  texts
    .filter((t) => UNITS.includes(t.text))
    .map((u) => {
      const tick = texts.find((t) => t !== u && t.left > u.right && t.top < u.bottom && u.top < t.bottom);
      return tick ? `${u.text} ${tick.text}` : u.text;
    });

test("small cards: no lane label or unit lies on another, at 75, 100 and 125 %", options, async () => {
  await c.ev("window.board(), document.fonts.ready.then(() => true)");
  // a browser tab's interface scale is CSS zoom on the page, as the kit's applyScale sets it
  const zoomed = (zoom: string) =>
    c.ev(`(document.documentElement.style.zoom = "${zoom}",
      document.documentElement.style.setProperty("--page-zoom", "${zoom || 1}"), true)`);
  try {
    for (const zoom of ["0.75", "1.25", "1"]) {
      await zoomed(zoom);
      await sleep(700);
      await shot(`cards-${zoom}`);
      const cards = await written();
      assert.equal(cards.length, CARDS.length);
      for (const [i, card] of cards.entries()) clear(card, `${CARDS[i]} at ${zoom}`);
    }
  } finally {
    await zoomed("");
  }
});

test("a low lane keeps its zero, the unit left of it; where units would touch, neither", options, async () => {
  await c.ev("window.board(), document.fonts.ready.then(() => true)");
  await sleep(700);
  for (const [i, card] of (await written()).entries()) {
    const n = Number(CARDS[i]!.slice(1));
    const texts = card.texts.map((t) => t.text);
    if (n === 6) assert.deepEqual(texts, [], `${CARDS[i]}: six units in 46 px`);
    else {
      assert.deepEqual(
        beside(card.texts),
        UNITS.slice(0, n).map((u) => `${u} 0`),
        CARDS[i],
      );
      assert.deepEqual(
        texts.filter((t) => !UNITS.includes(t)),
        Array(n).fill("0"),
        CARDS[i],
      );
    }
  }
});

test("a full-size Scope writes every tick where the lanes have room, and one where they haven't", options, async () => {
  const at = async (height: number, units: number) => {
    await c.ev(`window.full(${height}, ${units}), document.fonts.ready.then(() => true)`);
    await sleep(500);
    await shot(`full-${height}-${units}`);
    const [card] = await written();
    clear(card!, `${height} px, ${units} units`);
    return card!.texts;
  };
  // room: each unit inside its lane, over the ticks of the gutter
  const high = await at(420, 3);
  assert.deepEqual(
    high.filter((t) => t.align === "left").map((t) => t.text),
    UNITS.slice(0, 3),
  );
  assert.ok(high.filter((t) => t.align === "right").length >= 6, "the lanes' ticks");
  // none: the middle or zero tick, the unit beside it
  assert.deepEqual(beside(await at(160, 6)), ["rad 0", "A 0", "V 0", "N m 0", "°C 40", "rad/s 6"]);
});

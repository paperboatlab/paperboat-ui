// The names of a small card's curves on one line (NamesLine.tsx, names.page.tsx), in Chromium: a figure's and a Scope's.
// Skipped where no Chromium is installed. NAMES_SHOTS=<dir> saves pictures.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

let c: Chromium;
before(async () => {
  if (NO_CHROMIUM) return;
  c = await openChromium("names");
  await c.resize(1220, 300);
  await c.navigate(await c.bundle("test/plot/names.page.tsx", { body: "margin:0" }));
  assert.ok(await c.until("typeof window.board === 'function'"), "the page");
});
after(async () => c?.close());

const options = { skip: NO_CHROMIUM, timeout: 120_000 };
const NAMES = ["pendulum.theta", "arm.alpha", "motor.current", "motor.voltage", "load.torque", "ref.theta"];
const CARDS = ["figureS", "scopeS", "figureM", "scopeM"]; // the order they stand in

const away = () => c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1210, y: 290 });
const board = async (draw = "window.board()") => {
  await away();
  await c.ev(`${draw}, document.fonts.ready.then(() => true)`);
  await c.ev("document.activeElement?.blur(), true");
  await sleep(400);
};
const cell = (card: string) => `document.querySelectorAll(".board-cell")[${CARDS.indexOf(card)}]`;
/** A card's line as it is seen: the names on it, their rows, what stands at its end and what it opens to. */
const line = (card: string) =>
  c.ev<{
    names: string[];
    rows: number;
    more: string;
    title: string | null;
    scrolls: boolean;
    under: string[];
    top: number;
    cut: string[];
  }>(
    `(() => {
      const cell = ${cell(card)};
      const el = cell.querySelector(".pb-names");
      const box = el.getBoundingClientRect();
      const seen = [...el.querySelectorAll(":scope > .pb-name")].filter((e) => getComputedStyle(e).opacity !== "0");
      const keys = cell.querySelector(".board-cell-keys");
      const k = keys && getComputedStyle(keys).visibility !== "hidden" ? keys.getBoundingClientRect() : null;
      const on = (a, b) => a.right > b.left + 0.5 && b.right > a.left + 0.5 && a.bottom > b.top + 0.5 && b.bottom > a.top + 0.5;
      return {
        names: seen.map((e) => e.querySelector(".pb-name-text").textContent),
        rows: new Set(seen.map((e) => Math.round(e.getBoundingClientRect().top))).size,
        more: el.querySelector(".pb-names-more").textContent,
        title: el.getAttribute("title"),
        scrolls: el.scrollHeight > el.clientHeight + 1,
        // how far under the line's top the first name stands
        top: seen[0].getBoundingClientRect().top - box.top,
        // names not all there: more than their box holds, or their box more than the line
        cut: seen.map((e) => e.querySelector(".pb-name-text"))
          .filter((t) => t.scrollWidth > t.clientWidth || t.getBoundingClientRect().right > box.right + 0.5)
          .map((t) => t.textContent),
        // names under the card's keys, of those in the box
        under: k ? seen.filter((e) => on(e.getBoundingClientRect(), box) && on(e.getBoundingClientRect(), k))
          .map((e) => e.textContent) : [],
      };
    })()`,
  );
const point = async (card: string) => {
  const [px, py] = await c.middle(`${cell(card)}.querySelector(".pb-names .pb-name")`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py });
  await sleep(400);
};
const shot = async (name: string) => {
  const dir = process.env.NAMES_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${name}.png`, Buffer.from(await c.shot(), "base64"));
};

test("six names are one line on an S and an M card, the rest counted at its end", options, async () => {
  await board();
  await shot("board");
  for (const card of CARDS) {
    const l = await line(card);
    assert.equal(l.rows, 1, `${card}: one line`);
    assert.ok(l.names.length >= 1 && l.names.length < NAMES.length, `${card}: ${l.names.length} stand`);
    assert.equal(l.more, `and ${NAMES.length - l.names.length} more`, card);
    assert.equal(l.title, NAMES.join(", "), card);
  }
});

test("the drawing keeps half of the card at 75, 100 and 125 %", options, async () => {
  await board();
  // a browser tab's interface scale is CSS zoom on the page, as the kit's applyScale sets it
  for (const zoom of [0.75, 1, 1.25]) {
    await c.ev(`(document.documentElement.style.zoom = "${zoom}",
      document.documentElement.style.setProperty("--page-zoom", "${zoom}"), true)`);
    await sleep(600);
    const shares = await c.ev<number[]>(`[...document.querySelectorAll(".board-cell")].map((cell) =>
      cell.querySelector(".u-over").getBoundingClientRect().height /
        cell.querySelector(".screen").getBoundingClientRect().height)`);
    for (const [i, share] of shares.entries())
      assert.ok(share >= 0.5, `${CARDS[i]} at ${zoom}: ${Math.round(share * 100)} % of the card`);
  }
  await c.ev(
    `(document.documentElement.style.zoom = "", document.documentElement.style.removeProperty("--page-zoom"), true)`,
  );
});

test("a name is cut only where it stands alone: 1, 3 and 6 names at 75, 100 and 125 %", options, async () => {
  await away();
  for (const zoom of [0.75, 1, 1.25]) {
    await c.ev(`(document.documentElement.style.zoom = "${zoom}",
      document.documentElement.style.setProperty("--page-zoom", "${zoom}"), true)`);
    for (const kind of ["figure", "scope", "app"])
      for (const n of [1, 3, 6])
        assert.deepEqual(await c.ev(`window.cuts("${kind}", ${n})`), [], `${kind}, ${n} names at ${zoom * 100} %`);
  }
  await c.ev(
    `(document.documentElement.style.zoom = "", document.documentElement.style.removeProperty("--page-zoom"), true)`,
  );
});

test("under the pointer every name, round the card's keys, scrolled to where they don't fit", options, async () => {
  for (const card of CARDS) {
    await board();
    await point(card);
    await shot(`over-${card}`);
    const open = await line(card);
    assert.deepEqual(open.names, NAMES, card);
    assert.deepEqual([open.under, open.cut], [[], []], `${card}: whole, none under the keys`);
    // "pendulum.theta" fits beside an M card's keys, not an S card's: there that row stays free
    assert.equal(open.top < 10, card.endsWith("M"), `${card}: the first name ${Math.round(open.top)} px down`);
    if (card.endsWith("S")) assert.ok(open.scrolls, `${card}: more than the card holds`);
    // the last one is reached by scrolling
    const last = await c.ev<boolean>(`(() => {
      const el = ${cell(card)}.querySelector(".pb-names");
      el.scrollTop = el.scrollHeight;
      const end = el.querySelectorAll(":scope > .pb-name")[5].getBoundingClientRect(), box = el.getBoundingClientRect();
      return end.bottom <= box.bottom + 1 && end.top >= box.top - 1;
    })()`);
    assert.ok(last, `${card}: the last name`);
  }
  await away();
});

const LONG = ["pendulum.joint.angular_velocity_estimate", "arm.alpha", "controller.output_voltage_saturated"];
/** How high the `i`th name's text on a card's line stands. */
const height = (card: string, i: number) =>
  c.ev<number>(`${cell(card)}.querySelectorAll(".pb-name-text")[${i}].getBoundingClientRect().height`);

test("a name longer than the line is whole on the opened one, over further rows", options, async () => {
  for (const card of CARDS) {
    await board("window.long()");
    await point(card);
    await shot(`long-${card}`);
    const open = await line(card);
    assert.deepEqual([open.under, open.cut], [[], []], `${card}: whole, none under the keys`);
    if (card.endsWith("S")) assert.ok((await height(card, 0)) > 24, `${card}: over two rows or more`);
  }
  // a figure's underscores are typeset: the words lie in the line, to wrap there and to take the dots on the closed one
  assert.equal(
    await c.ev(`getComputedStyle(${cell("figureS")}.querySelector(".katex-base")).display`),
    "inline",
    "TeX in the line",
  );
  await away();
});

test("one name, cut on a line that doesn't open, is whole under the pointer", options, async () => {
  await board("window.lone(150)"); // a Scope of one long name, with nothing to open
  const [px, py] = await c.middle(`document.querySelector(".pb-name-text")`);
  for (const x of [px, px + 1]) await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y: py });
  await sleep(100);
  assert.equal(await c.ev(`document.querySelector(".pb-name-text").getAttribute("title")`), LONG[0]);
  await away();
});

test("a first name that fits beside the card's keys stands there, a Scope's value under it", options, async () => {
  for (const touch of [false, true])
    for (const card of ["figureS", "scopeS"]) {
      await board(`window.short(${touch})`);
      await point(card);
      await shot(`short-${card}${touch ? "-touch" : ""}`);
      const open = await line(card);
      const at = `${card}${touch ? ", touch" : ""}`;
      assert.deepEqual([open.under, open.cut], [[], []], `${at}: whole, none under the keys`);
      // a finger's keys leave a figure's swatch and name no room
      const beside = !(touch && card === "figureS");
      assert.equal(open.top < 10, beside, `${at}: the first name ${Math.round(open.top)} px down`);
    }
  await away();
});

test("an app's names with their × keep clear of the card's keys, beside them where one fits", options, async () => {
  // the Board's width, the first name, whether a finger's keys: what they leave on its S card
  for (const [width, first, touch, beside] of [
    [1200, "load.w", false, true], // an S card 185 px wide
    [1200, "load.w", true, false], // a finger's keys are wider
    [1200, "u", true, true],
    [1200, "pendulum.theta", false, false],
    [900, "load.w", false, false], // 135 px
  ] as const) {
    await board(`window.app(${width}, "${first}", ${touch})`);
    await point("figureS"); // the one card there is stands first
    await shot(`app-${width}-${first}${touch ? "-touch" : ""}`);
    const open = await line("figureS");
    const at = `${first}, ${width} px${touch ? ", touch" : ""}`;
    assert.deepEqual([open.under, open.cut], [[], []], `${at}: whole, none under the keys`);
    assert.equal(open.top < 10, beside, `${at}: the first name ${Math.round(open.top)} px down`);
    // the line spans the card, as an app's does
    assert.ok(
      await c.ev(`(() => { const card = ${cell("figureS")}.getBoundingClientRect(),
        line = document.querySelector(".pb-names").getBoundingClientRect();
        return line.width > card.width - 30; })()`),
      `${at}: as wide as the card`,
    );
    // and its × is whole, whichever way
    assert.ok(
      await c.ev(`(() => { const part = document.querySelector(".pb-name"), key = part.querySelector("button");
        return key.getBoundingClientRect().right <= part.getBoundingClientRect().right + 0.5; })()`),
      `${at}: the ×`,
    );
  }
  await away();
});

test("Tab reaches the line and opens it, and the arrows scroll it", options, async () => {
  await board();
  const on = () => c.ev<boolean>(`document.activeElement === ${cell("figureS")}.querySelector(".pb-names")`);
  for (let i = 0; i < 20 && !(await on()); i++) await c.key("Tab");
  assert.ok(await on(), "Tab came to it");
  await sleep(200);
  assert.deepEqual((await line("figureS")).names, NAMES);
  const top = () => c.ev<number>("document.activeElement.scrollTop");
  const was = await top();
  await c.key("ArrowDown");
  await sleep(400);
  assert.ok((await top()) > was, "scrolled");
});

test(
  "a running Scope's line is not measured again for a new value, only for one that needs more room",
  options,
  async () => {
    await board();
    const after = async (values: number[]) => {
      const from = await c.ev<number>("window.measured");
      for (const v of values) await c.ev(`window.sample(${v}), true`);
      await sleep(200);
      return (await c.ev<number>("window.measured")) - from;
    };
    assert.equal(await after(Array.from({ length: 40 }, (_, i) => 0.1 + i / 100)), 0, "forty new values");
    // "-3.00e-5" is two characters wider than "-0.250": once for each of the two Scopes' lines
    assert.equal(await after([-0.00003]), 2);
    assert.equal(await after([-0.00004, 0.3, -0.00005]), 0, "the room is kept");
  },
);

test("a number on the closed line is whole or not there, however narrow the card", options, async () => {
  for (const width of [130, 150, 170, 180, 190, 220, 300]) {
    await away();
    await c.ev(`window.narrow(${width}), document.fonts.ready.then(() => true)`);
    await sleep(300);
    const cut = await c.ev<string[]>(`(() => {
      const el = document.querySelector(".pb-names");
      const first = el.querySelector(":scope > .pb-name"), end = first.getBoundingClientRect().right;
      return [...first.querySelectorAll("b, i")]
        .filter((p) => getComputedStyle(p).opacity !== "0" && getComputedStyle(p).display !== "none")
        .filter((p) => p.getBoundingClientRect().right > end + 0.5)
        .map((p) => p.textContent);
    })()`);
    assert.deepEqual(cut, [], `at ${width} px`);
  }
});

test(
  "an app's own line: a name set aside waits whatever the room, and a key in a name shows on the open line",
  options,
  async () => {
    await away();
    await c.ev("window.chips(), document.fonts.ready.then(() => true)");
    await sleep(300);
    const read = () =>
      c.ev<{ names: string[]; keys: number; more: string; title: string | null }>(`(() => {
      const el = document.querySelector(".pb-names");
      const seen = (p) => getComputedStyle(p).opacity !== "0";
      return {
        names: [...el.querySelectorAll(".pb-name")].filter(seen).map((p) => p.querySelector(".pb-name-text").textContent),
        keys: [...el.querySelectorAll(".pb-names-key")].filter((k) => seen(k) && seen(k.parentElement)).length,
        more: el.querySelector(".pb-names-more").textContent,
        title: el.getAttribute("title"),
      };
    })()`);
    const names = NAMES.slice(0, 3);
    assert.deepEqual(await read(), { names: [NAMES[1]], keys: 0, more: "and 2 more", title: names.join(", ") });
    const [px, py] = await c.middle(`document.querySelector(".pb-names")`);
    await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py });
    await sleep(400);
    const open = await read();
    assert.deepEqual([open.names, open.keys], [names, 3]);
    await away();
  },
);

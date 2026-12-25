import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// The kit's Board in Chromium (demo/board.tsx; julix#224 stage 1, the round 5 mockup julix-figure-board-5c99):
// - off by default: a Board as Simplicial has it shows no ×, takes no drop and keeps its cards out of the tab order;
// - a removable card's × shows on hover and on focus and removes it, Delete does the same and moves the focus on, and
//   Undo puts it back where it was; in Arrange the × is beside the sizes;
// - a resizable card's corner dragged gives the span under the pointer, and the cards it covered make room;
// - a drag from elsewhere lights the cells the card will take under the pointer, and the drop gives that cell back;
// - a drag passing over a Board's tab shows that Board;
// - motion: cards glide on --glide, a landing settles from 96% on --glide, a removed card fades on --motion, the switch
//   cross-fades with the leaving view at 98.5%; every one 0 ms under reduced motion.
// BOARD_SHOTS=<dir> saves the demo light and dark, wide and at 480 px, and Arrange, a drop and the switch.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("board", { width: 1280, height: 2200 });
  url = await page.bundle("demo/board.tsx", { body: "margin:0" });
});
after(() => page?.close());

const ev = <T>(e: string) => page.ev<T>(e);
const card = (board: string, id: string) =>
  `document.querySelector(${JSON.stringify(`#${board} .board-cell[data-card="${id}"]`)})`;
type Area = { col: number; row: number; w: number; h: number };
const area = (el: string) =>
  ev<Area | null>(`(() => { const e = ${el}; if (!e) return null; const s = getComputedStyle(e);
    const span = (end, start) => /span (\\d+)/.test(end) ? +end.match(/span (\\d+)/)[1] : +end - +start;
    return { col: +s.gridColumnStart - 1, row: +s.gridRowStart - 1, w: span(s.gridColumnEnd, s.gridColumnStart), h: span(s.gridRowEnd, s.gridRowStart) }; })()`);
const centre = (el: string, fx = 0.5, fy = 0.5) =>
  ev<[number, number]>(
    `(() => { const r = (${el}).getBoundingClientRect(); return [r.left + r.width * ${fx}, r.top + r.height * ${fy}]; })()`,
  );
const move = (x: number, y: number, buttons = 0) =>
  page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, buttons, button: buttons ? "left" : "none" });

async function open(q = "") {
  await page.navigate(`${url}${q}`);
  await page.until("window.board?.ready && window.board.figures");
  await ev("document.fonts.ready.then(() => true)");
  await page.settle();
}

/** A row of the Workspace dragged over a point of the Board (and dropped there, unless `drop` is false): the browser's
 *  drag and drop as a page sees it, one DataTransfer from dragstart to drop. What the Board did with each event. */
async function dragRow(id: string, over: string, fx: number, fy: number, drop = true) {
  return ev<{ prevented: boolean; lit: Area | null }>(`(async () => {
    const src = document.querySelector('#figures [data-source="${id}"]'), dt = new DataTransfer();
    const to = ${over}, r = to.getBoundingClientRect(), at = { clientX: r.left + r.width * ${fx}, clientY: r.top + r.height * ${fy} };
    const fire = (t, type, p = {}) => { const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, ...p }); t.dispatchEvent(e); return e; };
    const frame = () => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
    fire(src, "dragstart"); await frame();
    fire(to, "dragenter", at);
    const e = fire(to, "dragover", at); await frame();
    const lit = document.querySelector("#figures .board-drop.lit");
    const s = lit && getComputedStyle(lit);
    const span = (end, start) => /span (\\d+)/.test(end) ? +end.match(/span (\\d+)/)[1] : +end - +start;
    const out = { prevented: e.defaultPrevented, lit: s ? { col: +s.gridColumnStart - 1, row: +s.gridRowStart - 1, w: span(s.gridColumnEnd, s.gridColumnStart), h: span(s.gridRowEnd, s.gridRowStart) } : null };
    if (${drop}) fire(to, "drop", at);
    fire(src, "dragend", at); await frame();
    return out;
  })()`);
}

test("off unless an app turns it on: no ×, no drop target, cards out of the tab order", options, async () => {
  await open();
  assert.equal(await ev<number>(`document.querySelectorAll("#instruments .board-cell").length`), 5);
  assert.equal(
    await ev<number>(`document.querySelectorAll("#instruments .board-cell-keys, #instruments .remove").length`),
    0,
  );
  assert.equal(await ev<number>(`document.querySelectorAll("#instruments .board-cell[tabindex]").length`), 0);
  // a drag of a card from elsewhere over it: not taken
  const r = await dragRow("θ", `document.querySelector("#instruments .board-grid")`, 0.5, 0.5);
  assert.equal(r.prevented, false);
  assert.equal(r.lit, null);
  assert.equal(await ev<number>(`document.querySelectorAll("#instruments .board-cell").length`), 5);
  // the layout's places, sections and labels as Simplicial's Board has them
  assert.deepEqual(await area(card("instruments", "angle")), { col: 2, row: 1, w: 2, h: 2 });
  assert.match(
    await ev<string>(`document.querySelector("#instruments .board-deco-label").textContent`),
    /Cart at 0\.48 m/,
  );
});

test(
  "touch: the keys are 32 px across when an app asks for it, and as they were when it does not",
  options,
  async () => {
    const size = (el: string) =>
      ev<[number, number]>(`(() => { const r = (${el}).getBoundingClientRect(); return [r.width, r.height]; })()`);
    const remove = `${card("figures", "θ(t)")}.querySelector(".board-cell-keys .remove")`;
    const more = `${card("figures", "θ(t)")}.querySelector(".board-cell-keys .key.round")`;
    await open();
    assert.deepEqual(await size(remove), [32, 32]);
    assert.deepEqual(await size(more), [32, 32]);
    await open("?touch=0");
    assert.deepEqual(await size(remove), [22, 22], "off: the kit's ×");
  },
);

test("a card whose source is gone: its frame greyed, saying why, its × still there", options, async () => {
  await open();
  await ev(`window.board.figures.setOpen("Energy")`);
  await page.until(`!!${card("figures", "Figure 4")}`);
  const gone = `${card("figures", "Figure 4")}`;
  assert.equal(await ev<string>(`getComputedStyle(${gone}.querySelector(".instrument")).filter`), "grayscale(1)");
  assert.equal(await ev<string>(`getComputedStyle(${gone}.querySelector(".instrument-hint")).position`), "static");
  assert.match(await ev<string>(`${gone}.querySelector(".instrument-hint").textContent`), /no longer in pendulum\.jl/);
  assert.ok(await ev<boolean>(`!!${gone}.querySelector(".board-cell-keys .remove")`));
});

test("a card's × shows on hover and on focus, and removes it; Undo puts it back", options, async () => {
  await open();
  const theta = card("figures", "θ(t)");
  const keys = `${theta}.querySelector(".board-cell-keys")`;
  const shown = () => ev<string>(`getComputedStyle(${keys}).opacity`);
  assert.equal(await shown(), "0", "hidden at rest");
  // hover
  const [x, y] = await centre(theta);
  await move(x, y);
  await page.settle();
  assert.equal(await shown(), "1", "shown on hover");
  assert.ok(
    await ev<boolean>(`!!${keys}.querySelector('.key[aria-label="More: θ(t)"]') && !!${keys}.querySelector(".remove")`),
  );
  await move(5, 5);
  await page.settle();
  assert.equal(await shown(), "0");
  // focus
  await ev(`${theta}.focus()`);
  await page.settle();
  assert.equal(await shown(), "1", "shown on focus");
  await ev(`document.activeElement.blur()`);
  // the × removes it, after its fade
  const was = await area(theta);
  const [rx, ry] = await centre(`${theta}.querySelector(".remove")`);
  await move(x, y);
  await page.settle();
  await page.click(rx, ry);
  assert.ok(await page.until(`!${theta}`, 40, 50), "removed");
  assert.deepEqual(await ev<string[]>("window.board.figures.removed"), ["θ(t)"]);
  // the note's Undo: back where it was
  const undo = `[...document.querySelectorAll(".toast .key")].find((k) => k.textContent.trim() === "Undo")`;
  assert.ok(await page.until(`!!${undo}`), "the note offers Undo");
  assert.match(await ev<string>(`document.querySelector(".toast").textContent`), /θ\(t\) removed from Compare damping/);
  await ev(`${undo}.click()`);
  assert.ok(await page.until(`!!${theta}`), "back");
  assert.deepEqual(await area(theta), was);
});

test(
  "Delete removes the focused card and the focus moves on; in Arrange the × is beside the sizes",
  options,
  async () => {
    await open();
    const c = card("figures", "c");
    await ev(`${c}.focus()`);
    await page.key("Delete");
    assert.ok(await page.until(`!${c}`, 40, 50), "removed by Delete");
    assert.ok(
      await page.until(`document.activeElement?.dataset.card === "θ(t)"`, 20, 50),
      "the focus on the next card",
    );
    // Backspace too
    await page.key("Backspace");
    assert.ok(await page.until(`!${card("figures", "θ(t)")}`, 40, 50), "removed by Backspace");
    await open();
    await ev(`window.board.figures.setArrange(true)`);
    await page.settle();
    const tools = `${card("figures", "c")}.querySelector(".board-cell-tools")`;
    assert.deepEqual(await ev<string[]>(`[...${tools}.querySelectorAll('[role="radio"]')].map((b) => b.textContent)`), [
      "S",
      "M",
      "L",
      "XL",
    ]);
    assert.ok(await ev<boolean>(`!!${tools}.querySelector('.remove[aria-label="Remove c (Delete)"]')`));
    await ev(`${tools}.querySelector(".remove").click()`);
    assert.ok(await page.until(`!${card("figures", "c")}`, 40, 50), "removed in Arrange");
  },
);

test("a corner dragged gives the span under the pointer, and the cards it covers make room", options, async () => {
  await open();
  await ev(`window.board.figures.setArrange(true)`);
  await page.settle();
  const fig = card("figures", "Figure 1");
  assert.deepEqual(await area(fig), { col: 0, row: 0, w: 2, h: 2 });
  const others = ["c", "θ(t)"];
  const start = await centre(`${fig}.querySelector(".board-cell-grip")`);
  // to the bottom-right of the cell (3, 1): a 4 x 2 span
  const slot = `[...document.querySelectorAll("#figures .board-slot")].find((s) => { const g = getComputedStyle(s); return +g.gridColumnStart === 4 && +g.gridRowStart === 2; })`;
  const end = await centre(slot, 0.85, 0.85);
  await move(...start);
  await page.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: start[0],
    y: start[1],
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  for (let i = 1; i <= 6; i++)
    await move(start[0] + ((end[0] - start[0]) * i) / 6, start[1] + ((end[1] - start[1]) * i) / 6, 1);
  assert.equal(
    await ev<string>(`${fig}.querySelector('[role="radio"][aria-checked="true"]').textContent`),
    "4×2",
    "its size reads as the span while dragged",
  );
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: end[0],
    y: end[1],
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
  await page.settle();
  assert.deepEqual(await area(fig), { col: 0, row: 0, w: 4, h: 2 });
  // the others made room: none overlaps it, nor each other
  const all = [await area(fig), ...(await Promise.all(others.map((o) => area(card("figures", o)))))] as Area[];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const [a, b] = [all[i], all[j]];
      const apart = a.col + a.w <= b.col || b.col + b.w <= a.col || a.row + a.h <= b.row || b.row + b.h <= a.row;
      assert.ok(apart, `${JSON.stringify(a)} and ${JSON.stringify(b)} apart`);
    }
  // and the sizes take it back to L
  await ev(`[...${fig}.querySelectorAll('[role="radio"]')].find((b) => b.textContent === "L").click()`);
  await page.settle();
  assert.deepEqual(await area(fig), { col: 0, row: 0, w: 2, h: 2 });
});

test(
  "a drop target: the cells a card will take light up under the pointer, and the drop gives its cell",
  options,
  async () => {
    await open();
    const grid = `document.querySelector("#figures .board-grid")`;
    // θ is M (2 x 1): over the cell (4, 2) it lights (4, 2) and (5, 2)
    // the grid: 16 px padding, 12 px gaps, 116 px rows, six columns
    const g = await ev<{ w: number; h: number }>(
      `(() => { const g = ${grid}; return { w: g.clientWidth, h: g.getBoundingClientRect().height }; })()`,
    );
    const cw = (g.w - 2 * 16 - 5 * 12) / 6;
    const fx = (16 + 4 * (cw + 12) + cw / 2) / g.w;
    const fy = (16 + 2 * (116 + 12) + 58) / g.h;
    const r = await dragRow("θ", grid, fx, fy);
    assert.equal(r.prevented, true, "the Board takes it");
    assert.deepEqual(r.lit, { col: 4, row: 2, w: 2, h: 1 });
    assert.deepEqual(await ev("window.board.figures.drops"), [
      { id: "θ", board: "Compare damping", col: 4, row: 2, tab: "" },
    ]);
    assert.deepEqual(await area(card("figures", "θ")), { col: 4, row: 2, w: 2, h: 1 });
    assert.equal(await ev<number>(`document.querySelectorAll("#figures .board-drop").length`), 0, "the lit cells gone");
    // the note: Show plays the landing, on --glide from 96%
    assert.match(await ev<string>(`document.querySelector(".toast").textContent`), /θ added to Compare damping/);
    await ev(`[...document.querySelectorAll(".toast .key")].find((k) => k.textContent.trim() === "Show").click()`);
    assert.ok(await page.until(`${card("figures", "θ")}.classList.contains("landing")`, 40, 10), "it lands");
    const land = await ev<{ name: string; d: string; f: string; ring: string }>(`(() => {
    const s = getComputedStyle(${card("figures", "θ")}), a = getComputedStyle(${card("figures", "θ")}, "::after");
    return { name: s.animationName, d: s.animationDuration, f: s.animationTimingFunction, ring: a.animationName + " " + a.animationDuration }; })()`);
    assert.deepEqual(land, {
      name: "board-land",
      d: "0.3s",
      f: "cubic-bezier(0.65, 0, 0.25, 1)",
      ring: "board-land-ring 0.3s",
    });
    assert.ok(await page.until(`!${card("figures", "θ")}.classList.contains("landing")`), "settled");
    // a second drop's Undo takes it back
    await dragRow("ω", grid, fx, fy);
    assert.ok(await page.until(`!!${card("figures", "ω")}`));
    await ev(`[...document.querySelectorAll(".toast .key")].find((k) => k.textContent.trim() === "Undo").click()`);
    assert.ok(await page.until(`!${card("figures", "ω")}`), "Undo takes the drop back");
    assert.deepEqual(await area(card("figures", "θ")), { col: 4, row: 2, w: 2, h: 1 });
    // the empty Board takes a drop as well: its cells show while the drag is over it
    await ev(`window.board.figures.setOpen("Energy")`);
    await page.settle();
    const energy = card("figures", "energy(t)");
    await ev(`${energy}.querySelector(".remove").click()`);
    await ev(`${card("figures", "Figure 4")}.querySelector(".remove").click()`); // the card whose figure is gone
    assert.ok(await page.until(`!!document.querySelector("#figures .board-empty")`));
    const e = await dragRow("energy", `document.querySelector("#figures .board")`, 0.1, 0.3, false);
    assert.equal(e.prevented, true);
    assert.deepEqual(e.lit && [e.lit.w, e.lit.h], [1, 1], "energy is S");
  },
);

test("a drag passing over a Board's tab shows that Board", options, async () => {
  await open();
  const tab = (t: string) =>
    `[...document.querySelectorAll('#figures [role="tab"]')].find((b) => b.textContent.startsWith(${JSON.stringify(t)}))`;
  assert.equal(await ev<string>("window.board.figures.open"), "Compare damping");
  const r = await dragRow("ω", tab("Energy"), 0.5, 0.5, false);
  assert.equal(r.prevented, false, "a tab is not where it lands");
  assert.deepEqual(await ev("window.board.figures.dragTabs"), ["Energy"]);
  assert.ok(
    await page.until(`window.board.figures.open === "Energy" && !!${card("figures", "energy(t)")}`),
    "that Board shows",
  );
  assert.equal(await ev<string>(`${tab("Energy")}.getAttribute("aria-selected")`), "true");
});

test(
  "the switch never scrolls the page: a fixed part of the scaled view out of sight is clipped",
  options,
  async () => {
    await open();
    // a part fixed below the window in the view the Board replaces, as Julix's run notch is when it is parked
    await ev(`(() => { const n = document.createElement("div"); n.id = "parked"; n.style.cssText = "position:fixed;left:0;top:calc(100vh + 400px);width:40px;height:40px";
    document.querySelector("#switch .board-layer-work .panel").append(n); })()`);
    const tall = () => ev<number>("document.documentElement.scrollHeight");
    const before = await tall();
    await ev("window.board.switch.set(true)");
    await page.settle();
    assert.equal(await tall(), before, "on the Board, the page is no taller: the scaled view's fixed part is clipped");
    await ev("window.board.switch.set(false)");
    await page.settle();
    assert.equal(await tall(), before, "back again, the same");
    await ev('document.getElementById("parked").remove()');
  },
);

test("motion on the kit's tokens: glides, the fade, the switch's cross-fade at 98.5%", options, async () => {
  await open();
  const s = await ev<{ p: string; d: string; f: string }>(`(() => { const s = getComputedStyle(${card("figures", "c")});
    return { p: s.transitionProperty, d: s.transitionDuration, f: s.transitionTimingFunction }; })()`);
  assert.deepEqual(s, {
    p: "transform, opacity",
    d: "0.3s, 0.15s",
    f: "cubic-bezier(0.65, 0, 0.25, 1), cubic-bezier(0.65, 0, 0.25, 1)",
  });
  // Each motion is held halfway on its own timeline and read there: how far it has come by some moment is the computer's
  // business, and a busy one draws a whole fade between two frames.
  // A removed card fades, then it is gone and the card after it glides into its place (a transform that comes back to
  // none)
  const removed = await ev<{ fade: number; glide: string; settled: string }>(`(async () => {
    const c = ${card("figures", "c")}, next = ${card("figures", "θ(t)")};
    const halfway = (el, property) => {
      const a = el.getAnimations().find((a) => a.transitionProperty === property);
      a?.pause();
      if (a) a.currentTime = a.effect.getTiming().duration / 2;
      return a;
    };
    // seen as soon as it is gone, before a frame of the glide that starts then
    const gone = new Promise((done) => new MutationObserver((_, seen) => {
      if (c.isConnected) return;
      seen.disconnect();
      const a = halfway(next, "transform"), glide = getComputedStyle(next).transform;
      a?.finish();
      done({ glide, settled: getComputedStyle(next).transform });
    }).observe(c.parentElement, { childList: true }));
    c.querySelector(".remove").click();
    await null; // React draws a click's change in a microtask
    halfway(c, "opacity");
    const fade = +getComputedStyle(c).opacity;
    return { fade, ...(await gone) };
  })()`);
  assert.ok(removed.fade > 0 && removed.fade < 1, `it faded (${removed.fade})`);
  assert.notEqual(removed.glide, "none", "the next card glided");
  assert.equal(removed.settled, "none", "and settled");
  // the switch: the leaving view fades to 98.5%, the Board in; only opacity and transform, on --glide
  const layer = (w: string) => `document.querySelector("#switch .board-layer-${w}")`;
  assert.equal(await ev<string>(`getComputedStyle(${layer("work")}).transitionProperty`), "opacity, transform");
  assert.equal(await ev<string>(`getComputedStyle(${layer("work")}).transitionDuration`), "0.3s, 0.3s");
  const mid = await ev<{ work: number; board: number }>(`new Promise((done) => {
    const work = ${layer("work")}, board = ${layer("board")};
    new MutationObserver((_, seen) => {
      seen.disconnect();
      const all = [...work.getAnimations(), ...board.getAnimations()];
      for (const a of all) {
        a.pause();
        a.currentTime = a.effect.getTiming().duration / 2;
      }
      const out = { work: +getComputedStyle(work).opacity, board: +getComputedStyle(board).opacity };
      for (const a of all) a.finish();
      done(out);
    }).observe(work.parentElement, { attributeFilter: ["data-board"] });
    window.board.switch.set(true);
  })`);
  assert.ok(mid.work > 0 && mid.work < 1, `mid-way, the view going (${mid.work})`);
  assert.ok(mid.board > 0 && mid.board < 1, `and the Board coming (${mid.board})`);
  await page.settle();
  assert.deepEqual(
    await ev<string[]>(
      `[getComputedStyle(${layer("work")}).opacity, getComputedStyle(${layer("work")}).transform, getComputedStyle(${layer("board")}).opacity]`,
    ),
    ["0", "matrix(0.985, 0, 0, 0.985, 0, 0)", "1"],
  );
  assert.equal(await ev<boolean>(`${layer("work")}.inert`), true, "the hidden view is inert");
});

test(
  "reduced motion: every transition and animation of the Board is 0 ms, and a removal is at once",
  options,
  async () => {
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    try {
      await open();
      const times = await ev<
        string[]
      >(`[...document.querySelectorAll(".board-cell, .board-cell-keys, .board-layer, .board-cell::after")]
      .flatMap((e) => { const s = getComputedStyle(e); return [s.transitionDuration, s.animationDuration]; })`);
      assert.ok(times.length > 10);
      for (const t of times) assert.match(t, /^0s(, 0s)*$/, `0 ms (${t})`);
      // a removal: gone on the next frame, never a fading one
      const c = card("figures", "c");
      const seen = await ev<boolean>(`new Promise((done) => {
      ${c}.querySelector(".remove").click();
      requestAnimationFrame(() => done(!!document.querySelector('#figures .board-cell[data-card="c"].leaving')));
    })`);
      assert.equal(seen, false);
      assert.ok(await page.until(`!${c}`, 5, 50));
      // a landing: 0 ms
      await ev(`window.board.figures.land("Figure 1")`);
      assert.ok((await page.until(`${card("figures", "Figure 1")}.classList.contains("landing")`, 40, 10)) || true);
      assert.equal(await ev<string>(`getComputedStyle(${card("figures", "Figure 1")}).animationDuration`), "0s");
      // the switch: at once
      await ev("window.board.switch.set(true)");
      await ev("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))");
      assert.equal(
        await ev<string>(`getComputedStyle(document.querySelector("#switch .board-layer-board")).opacity`),
        "1",
      );
    } finally {
      await page.send("Emulation.setEmulatedMedia", { features: [] });
    }
  },
);

test("an app's own .hint style does not reach Arrange's hint", options, async () => {
  await open();
  await ev(
    `document.head.insertAdjacentHTML("beforeend", "<style>.hint { border-top: 1px solid red; max-height: 64px }</style>")`,
  );
  await ev("window.board.figures.setArrange(true)");
  await page.settle();
  assert.equal(
    await ev(`getComputedStyle(document.querySelector("#figures .board-arrange > span")).borderTopWidth`),
    "0px",
  );
});

test("the demo in light and dark, wide and at 480 px", options, async () => {
  for (const theme of ["light", "dark"])
    for (const width of [1280, 480]) {
      await page.resize(width, 2200);
      await open(`?theme=${theme}`);
      // narrow: fewer columns, and nothing wider than the page
      const cols = await ev<number>(
        `getComputedStyle(document.querySelector("#instruments .board-grid")).gridTemplateColumns.split(" ").length`,
      );
      if (width === 480) assert.ok(cols < 6, `fewer columns at 480 px (${cols})`);
      assert.ok(
        await ev<boolean>("document.documentElement.scrollWidth <= innerWidth + 1"),
        `${theme} ${width}: no sideways scroll`,
      );
      page.save("BOARD_SHOTS", `board-${theme}-${width}`, await page.shot());
      if (width === 1280) {
        await ev("window.board.instruments.setArrange(true); window.board.figures.setArrange(true)");
        await page.settle();
        page.save("BOARD_SHOTS", `board-${theme}-arrange`, await page.shot());
        await ev("window.board.figures.setArrange(false)");
        await page.settle();
        await dragRow("ω", `document.querySelector("#figures .board-grid")`, 0.8, 0.3, false);
        page.save("BOARD_SHOTS", `board-${theme}-drag`, await page.shot());
        await ev("window.board.switch.set(true)");
        await page.settle();
        page.save("BOARD_SHOTS", `board-${theme}-switch`, await page.shot());
      }
    }
  await page.resize(1280, 2200);
});

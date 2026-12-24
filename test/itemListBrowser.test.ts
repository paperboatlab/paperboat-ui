import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ALT, type Chromium, CTRL, NO_CHROMIUM, openChromium, SHIFT, sleep } from "./browser.ts";

// ItemList in Chromium (itemList.page.tsx): choosing by pointer and keys, one Tab stop with the row's controls, keys
// shown only where they should be, dragging by mouse, pen and touch (dropped, put back, Esc), a list of 300 rows that
// scrolls at its edges and renders nothing while dragged, folded items, rows of different heights, and a chosen row
// looking as the file tree's. ITEM_SHOTS=<dir> saves screenshots. Skipped where no Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("item-list", { width: 900, height: 760 });
  url = await page.bundle("test/itemList.page.tsx", { body: "margin:0;font:13px sans-serif" });
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const open = async (list: string, theme = "light") => {
  await page.navigate(`${url}?list=${list}&theme=${theme}`);
  await page.until('!!document.querySelector(".pb-items")');
  await ev("document.fonts.ready.then(() => true)");
  await mouse("mouseMoved", 880, 740);
};
type State = { order: string[]; chosen: string[]; open: boolean; renders: number };
const state = () => ev<State>("window.state");
const order = async () => (await state()).order.join(" ");
const chosen = async () => (await state()).chosen.join(" ");
const moves = () => ev<{ ids: string[]; to: number }[]>("window.moves");
const row = (id: string) => `.pb-items > [data-item="${id}"]`;
type Box = { x: number; y: number; w: number; h: number; cx: number; cy: number };
const box = (selector: string) =>
  ev<Box>(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; })()`);
const mouse = (type: string, x: number, y: number, more: object = {}) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: type === "mouseMoved" ? "none" : "left",
    clickCount: 1,
    ...more,
  });
/** A click on a row's name, so no key or control of it is under the pointer. */
const click = async (id: string, modifiers = 0) => {
  const b = await box(`${row(id)} .item-row-name b`);
  await mouse("mouseMoved", b.x + 3, b.cy, { modifiers });
  await mouse("mousePressed", b.x + 3, b.cy, { modifiers });
  await mouse("mouseReleased", b.x + 3, b.cy, { modifiers });
};
/** A mouse (or pen) drag from a row's middle by `dy`, not let go. */
const grab = async (id: string, dy: number, pointerType = "mouse") => {
  await page.settle(); // a row still sliding home is not where it is pressed
  const b = await box(`${row(id)} .item-row-name`);
  const at = { x: b.x + 4, y: b.cy };
  const more = { pointerType, buttons: 1, button: "left" };
  await mouse("mouseMoved", at.x, at.y, { pointerType });
  await mouse("mousePressed", at.x, at.y, more);
  for (let i = 1; i <= 8; i++) await mouse("mouseMoved", at.x, at.y + (dy * i) / 8, more);
  return { x: at.x, y: at.y + dy };
};
const letGo = (at: { x: number; y: number }, pointerType = "mouse") =>
  mouse("mouseReleased", at.x, at.y, { pointerType });
const drag = async (id: string, dy: number, pointerType = "mouse") =>
  letGo(await grab(id, dy, pointerType), pointerType);
/** How far the middle of one row is from the middle of another. */
const apart = async (from: string, to: string) => (await box(row(to))).cy - (await box(row(from))).cy;
const touch = (type: string, x = 0, y = 0) =>
  page.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
const attr = (selector: string, name: string) =>
  ev<string | null>(`document.querySelector('${selector}').getAttribute('${name}')`);
const focused = () =>
  ev<string>(
    `(() => { const a = document.activeElement; return a.dataset.item ?? a.getAttribute("aria-label") ?? a.id ?? a.tagName; })()`,
  );
const keysWidth = (id: string) =>
  ev<number>(`document.querySelector('${row(id)} .pb-items-keys').getBoundingClientRect().width`);
const save = async (name: string) => page.save("ITEM_SHOTS", name, await page.shot());

test(
  "a list with nothing to press is a listbox; with keys or controls a grid; with folded items a treegrid",
  options,
  async () => {
    await open("plain");
    assert.equal(await attr(".pb-items", "role"), "listbox");
    assert.equal(await attr(".pb-items", "aria-multiselectable"), "true");
    assert.equal(await attr(".pb-items", "aria-label"), "plain");
    assert.equal(await attr(row("b"), "role"), "option");
    assert.equal(await attr(row("b"), "aria-posinset"), "2");
    assert.equal(await attr(row("b"), "aria-setsize"), "5");
    assert.equal(await ev("document.querySelector('[data-item=a] .item-mark').textContent"), "👩‍🚀 ", "two letters");

    await open("layers");
    assert.equal(await attr(".pb-items", "role"), "grid");
    assert.equal(await attr(".pb-items", "aria-rowcount"), "5");
    assert.equal(await attr(row("b"), "role"), "row");
    assert.equal(await attr(row("b"), "aria-rowindex"), "2");
    assert.equal(await attr(row("b"), "aria-selected"), "false");
    assert.equal(await attr(`${row("b")} .item-row-name`, "role"), "gridcell");
    assert.equal(await attr(`${row("b")} .pb-items-keys`, "role"), "gridcell");

    await open("marks");
    assert.equal(await attr(".pb-items", "role"), "treegrid");
    assert.equal(await attr(row("pen"), "aria-expanded"), "false");
    assert.equal(await attr(row("pen"), "aria-selected"), null, "a heading isn't chosen");
    assert.equal(await attr(row("two"), "aria-level"), "1");
    assert.equal(await attr(row("two"), "aria-posinset"), "2");
  },
);

test("a click chooses one, Ctrl adds and takes away, Shift takes the run", options, async () => {
  await open("layers");
  await click("b");
  assert.equal(await chosen(), "b");
  assert.equal(await attr(row("b"), "aria-selected"), "true");
  await click("d", CTRL);
  assert.equal(await chosen(), "b d");
  await click("b", CTRL);
  assert.equal(await chosen(), "d");
  await click("b");
  await click("d", SHIFT);
  assert.equal(await chosen(), "b c d");
  await click("c");
  assert.equal(await chosen(), "c", "a plain click on one of several chooses it alone");
});

test("the arrows choose, Shift extends, Home and End, Ctrl only moves, Space takes and lets go", options, async () => {
  await open("layers");
  await ev("document.getElementById('before').focus()");
  await page.key("Tab");
  assert.equal(await focused(), "a");
  assert.equal(await chosen(), "", "the focus alone chooses nothing");
  await page.key("ArrowDown");
  assert.equal(`${await focused()}|${await chosen()}`, "b|b");
  await page.key("ArrowDown", SHIFT);
  await page.key("ArrowDown", SHIFT);
  assert.equal(`${await focused()}|${await chosen()}`, "d|b c d");
  await page.key("ArrowUp", SHIFT);
  assert.equal(await chosen(), "b c");
  await page.key("End");
  assert.equal(`${await focused()}|${await chosen()}`, "e|e");
  await page.key("Home", SHIFT);
  assert.equal(await chosen(), "a b c d e");
  await page.key("Home");
  await page.key("ArrowDown", CTRL);
  await page.key("ArrowDown", CTRL);
  assert.equal(`${await focused()}|${await chosen()}`, "c|a", "Ctrl moves only the focus");
  await page.key(" ");
  assert.equal(await chosen(), "a c");
  await page.key(" ");
  assert.equal(await chosen(), "a");
  await page.key("Enter");
  assert.equal(await chosen(), "c");
  await page.key("a", CTRL);
  assert.equal(await chosen(), "a b c d e");
});

test("one Tab stop: the row, then its keys, then out; a key works without choosing its row", options, async () => {
  await open("layers");
  await ev("document.getElementById('before').focus()");
  await page.key("Tab");
  await page.key("Tab");
  assert.equal(await focused(), "Delete a");
  await page.key("Tab");
  assert.equal(await focused(), "after", "no other row or its keys in the Tab order");
  await page.key("Tab", SHIFT);
  assert.equal(await focused(), "Delete a");
  await page.key("ArrowLeft");
  assert.equal(await focused(), "a", "← from the first key comes back to the row");
  await page.key("ArrowDown");
  await page.key("ArrowDown");
  await page.key("ArrowRight");
  assert.equal(await focused(), "Delete c");
  await page.key("ArrowDown");
  assert.equal(await focused(), "Delete c", "the arrows from a key move no row");
  await page.key("ArrowLeft");
  await page.key("ArrowDown", CTRL);
  assert.equal(await chosen(), "c");
  await page.key("ArrowRight");
  await page.key("Enter");
  await page.until("window.state.order.length === 4");
  assert.equal(await order(), "a b c e", "the key deleted its own row");
  assert.equal(await chosen(), "c", "without choosing it");
  assert.equal(await focused(), "e", "the focus stays in the list, at the same place");
  // by the pointer: a press on a key neither chooses nor drags
  await mouse("mouseMoved", (await box(row("b"))).cx, (await box(row("b"))).cy);
  const key = await box(`${row("b")} .pb-items-keys button`);
  await mouse("mouseMoved", key.cx, key.cy);
  await mouse("mousePressed", key.cx, key.cy);
  await mouse("mouseMoved", key.cx, key.cy + 100, { buttons: 1 });
  await mouse("mouseReleased", key.cx, key.cy + 100);
  assert.deepEqual(await moves(), []);
  await mouse("mouseMoved", key.cx, key.cy);
  await mouse("mousePressed", key.cx, key.cy);
  await mouse("mouseReleased", key.cx, key.cy);
  await page.until("window.state.order.length === 3");
  assert.equal(`${await order()}|${await chosen()}`, "a c e|c");
});

test("keys take no room until the pointer, keyboard focus or being the one chosen shows them", options, async () => {
  await open("layers");
  assert.equal(await keysWidth("b"), 0);
  const b = await box(row("b"));
  await mouse("mouseMoved", b.cx, b.cy);
  assert.ok((await keysWidth("b")) >= 20, "under the pointer");
  await click("c");
  await mouse("mouseMoved", 880, 740);
  assert.ok((await keysWidth("c")) >= 20, "on the one chosen row");
  await click("d", CTRL);
  await mouse("mouseMoved", 880, 740);
  assert.deepEqual([await keysWidth("c"), await keysWidth("d")], [0, 0], "not on several");
  await page.key("ArrowDown", CTRL);
  assert.ok((await keysWidth("e")) >= 20, "with the keyboard's focus");
});

test("controls in a row work without choosing or dragging it; one chosen at most", options, async () => {
  await open("connectors");
  assert.equal(await attr(".pb-items", "aria-multiselectable"), "false");
  const input = await box(`${row("b")} input`);
  await mouse("mousePressed", input.cx, input.cy);
  await mouse("mouseReleased", input.cx, input.cy);
  await page.key("5");
  await page.key(" ");
  await page.key("ArrowLeft");
  await page.key("ArrowDown");
  assert.equal(await ev(`document.querySelector('${row("b")} input').value.includes("5 ")`), true, "typed into");
  assert.equal(await chosen(), "");
  await click("b");
  await click("c", CTRL);
  assert.equal(await chosen(), "c");
  await click("d", SHIFT);
  assert.equal(await chosen(), "d");
});

test(
  "a mouse drags a row to another place; one that ends where it began, or Escape, moves nothing",
  options,
  async () => {
    await open("layers");
    await drag("b", await apart("b", "d"));
    await page.until("window.moves.length === 1");
    assert.equal(await order(), "a c b d e");
    assert.deepEqual(await moves(), [{ ids: ["b"], to: 3 }]);
    assert.equal(await chosen(), "", "the release chose nothing");
    assert.equal(await ev("document.querySelector('.pb-said').textContent"), "b moved to 3 of 5");
    const heard = "document.querySelector('.pb-said').getBoundingClientRect()";
    assert.deepEqual([await ev(`${heard}.width`), await ev(`${heard}.height`)], [1, 1], "heard, never seen");
    await drag("b", 6);
    let at = await grab("a", 120);
    await mouse("mouseMoved", at.x, at.y - 120, { buttons: 1 });
    await letGo({ x: at.x, y: at.y - 120 });
    assert.equal((await moves()).length, 1, "back where it began");
    at = await grab("a", 130);
    assert.equal(await attr(".pb-items", "data-moving"), "");
    assert.equal(await attr(row("a"), "data-lifted"), "");
    await page.settle();
    await save("item-drag-light");
    await page.key("Escape");
    assert.equal(await attr(".pb-items", "data-moving"), null, "Escape drops the drag");
    assert.equal(
      await ev("[...document.querySelectorAll('.pb-items > [data-item]')].every((r) => !r.style.transform)"),
      true,
    );
    await letGo(at);
    assert.equal((await moves()).length, 1);
    assert.equal(await chosen(), "", "and its release chooses nothing");
    // past the list's end it stays inside the list
    at = await grab("a", 600);
    const last = await box(row("e"));
    const held = await box(row("a"));
    assert.ok(held.y + held.h <= (await box(".pb-items")).y + (await box(".pb-items")).h + 1, "kept inside");
    assert.ok(held.y >= last.y, "at the end");
    await letGo(at);
    await page.until("window.moves.length === 2");
    assert.equal(await order(), "c b d e a");
  },
);

test("several chosen go together; a row that isn't chosen goes alone", options, async () => {
  await open("layers");
  await click("a");
  await click("c", CTRL);
  await drag("c", (await apart("c", "e")) + 10);
  await page.until("window.moves.length === 1");
  assert.equal(await order(), "b d e a c");
  await drag("b", (await apart("b", "e")) + 6);
  await page.until("window.moves.length === 2");
  assert.equal(await order(), "d e b a c");
  assert.deepEqual((await moves())[1].ids, ["b"]);
});

test("a pen drags as a mouse does", options, async () => {
  await open("layers");
  await drag("a", await apart("a", "c"), "pen");
  await page.until("window.moves.length === 1");
  assert.equal(await order(), "b a c d e");
});

test("a finger drags after holding still; a swipe scrolls the list and moves nothing", options, async () => {
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  try {
    await open("many");
    const b = await box(row("row3"));
    await touch("touchStart", b.x + 80, b.cy);
    for (let i = 1; i <= 10; i++) await touch("touchMove", b.x + 80, b.cy - i * 15);
    await touch("touchEnd");
    await page.until("document.getElementById('box').scrollTop > 0");
    assert.ok(await ev("document.getElementById('box').scrollTop > 0"), "the swipe scrolled");
    assert.deepEqual(await moves(), []);

    await open("layers");
    const a = await box(row("a"));
    const down = await apart("a", "c");
    await touch("touchStart", a.x + 80, a.cy);
    await sleep(450);
    assert.equal(await attr(".pb-items", "data-moving"), "", "held still: it is taken hold of");
    for (let i = 1; i <= 6; i++) await touch("touchMove", a.x + 80, a.cy + (down * i) / 6);
    await touch("touchEnd");
    await page.until("window.moves.length === 1");
    assert.equal(await order(), "b a c d e");
  } finally {
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  }
});

test("300 rows: nothing renders while one is dragged, and the list scrolls at its edge", options, async () => {
  await open("many");
  const renders = (await state()).renders;
  const scroller = await box("#box");
  const b = await box(row("row2"));
  const at = await grab("row2", scroller.y + scroller.h - 6 - b.cy);
  await page.until("document.getElementById('box').scrollTop > 400", 80, 50);
  assert.ok(await ev("document.getElementById('box').scrollTop > 400"), "it scrolled on at the edge");
  assert.equal((await state()).renders, renders, "no render while dragging");
  const top = await ev<number>("document.getElementById('box').scrollTop");
  await mouse("mouseMoved", at.x, scroller.y + scroller.h / 2, { buttons: 1 });
  await letGo({ x: at.x, y: scroller.y + scroller.h / 2 });
  await page.until("window.moves.length === 1");
  const move = (await moves())[0];
  assert.ok(move.to > Math.floor(top / 46), `dropped far down the list (${move.to})`);
  assert.equal((await state()).order.indexOf("row2"), move.to - 1);
  assert.ok(
    (await ev<number>("document.getElementById('box').scrollHeight")) < 300 * 50,
    "the drag made no room below",
  );
});

test("Alt ↑ ↓ moves the row and the focus goes with it, whatever the ids are", options, async () => {
  for (const list of ["layers", "places"]) {
    await open(list);
    const id = (name: string) => (list === "places" ? String("abcde".indexOf(name)) : name);
    await click(id("b"));
    await page.key("ArrowDown", ALT);
    await page.until("window.moves.length === 1");
    assert.equal(await order(), "a c b d e", list);
    assert.equal(await ev("document.activeElement.querySelector('b').textContent"), "b", `${list}: the focus follows`);
    await page.key("ArrowDown", ALT);
    await page.until("window.moves.length === 2");
    assert.equal(await order(), "a c d b e", list);
    assert.equal(await ev("document.activeElement.querySelector('b').textContent"), "b", list);
    await page.key("ArrowUp", ALT);
    assert.equal(await order(), "a c b d e", list);
  }
});

test("the focus ring is the keys': a mouse drag keeps the focus without it, Alt ↑ ↓ shows it", options, async () => {
  /** The row with the focus, by name, and its ring. */
  const held = () =>
    ev<string>(
      "((a) => `${a.querySelector('b').textContent} ${getComputedStyle(a).outlineStyle}`)(document.activeElement)",
    );
  for (const list of ["layers", "places"]) {
    await open(list);
    const id = async (name: string) => (list === "places" ? String((await order()).split(" ").indexOf(name)) : name);
    await click(await id("b"));
    await page.key("ArrowDown", ALT);
    assert.equal(await held(), "b solid", `${list}: after a key, though the mouse put the focus there`);
    // a row that has the ring loses it to a drag, down and up: the page moves it, or moves the others round it
    for (const [to, past, after] of [
      ["d", 6, "a c d b e"],
      ["c", -6, "a b c d e"],
    ] as const) {
      await drag(await id("b"), (await apart(await id("b"), await id(to))) + past);
      assert.equal(await order(), after, list);
      assert.equal(await held(), "b none", `${list}: after a drag to ${to}`);
      await page.key(past > 0 ? "ArrowUp" : "ArrowDown", ALT);
      assert.equal(await held(), "b solid", `${list}: and a key shows it again`);
    }
  }
});

test("folded items open and close by pointer and keys", options, async () => {
  await open("marks");
  const shownRows = () =>
    ev<string>("[...document.querySelectorAll('.pb-items > [data-item]')].map((r) => r.dataset.item).join(' ')");
  assert.equal(await shownRows(), "one two pen gone box");
  await click("pen");
  assert.equal(await shownRows(), "one two pen s1 s2 s3 gone box");
  assert.equal(await attr(row("pen"), "aria-expanded"), "true");
  assert.equal(await chosen(), "", "the heading isn't chosen");
  assert.equal(await attr(row("s1"), "aria-level"), "2");
  assert.ok((await box(row("s1"))).x > (await box(row("pen"))).x + 20, "set in from its heading");
  await click("pen");
  assert.equal(await shownRows(), "one two pen gone box");
  // by keyboard: → opens, → goes in, ← goes back to the heading, ← closes
  await page.key("ArrowRight");
  assert.equal(await attr(row("pen"), "aria-expanded"), "true");
  await page.key("ArrowRight");
  assert.equal(`${await focused()}|${await chosen()}`, "s1|");
  await page.key("ArrowDown");
  assert.equal(`${await focused()}|${await chosen()}`, "s2|s2");
  await page.key("ArrowLeft");
  assert.equal(await focused(), "pen");
  await page.key("ArrowLeft");
  assert.equal(await attr(row("pen"), "aria-expanded"), "false");
  await page.key("Enter");
  assert.equal(await attr(row("pen"), "aria-expanded"), "true");
  await page.key(" ");
  assert.equal(await attr(row("pen"), "aria-expanded"), "false");
  // a run passes over the heading
  await page.key(" ");
  await click("two");
  await click("gone", SHIFT);
  assert.equal(await chosen(), "two s1 s2 s3 gone");
});

test("a field and keys under a row, a waiting row dashed, a picture that is its own tile", options, async () => {
  await open("marks");
  assert.equal(await ev("!!document.querySelector('[aria-label=Legend]')"), false, "no field until chosen");
  await click("one");
  assert.equal(await ev("!!document.querySelector('[aria-label=Legend]')"), true);
  const field = await box('[aria-label="Legend"]');
  const name = await box(`${row("one")} .item-row-name`);
  assert.ok(field.y >= name.y + name.h && Math.abs(field.x - name.x) < 4, "under the name");
  await mouse("mousePressed", field.cx, field.cy);
  await mouse("mouseMoved", field.cx, field.cy + 80, { buttons: 1 });
  await mouse("mouseReleased", field.cx, field.cy + 80);
  assert.deepEqual(await moves(), [], "a drag in the field moves nothing");
  await page.key("x");
  await page.key("ArrowDown");
  assert.equal(await chosen(), "one");
  const style = (selector: string, property: string) =>
    ev<string>(`getComputedStyle(document.querySelector('${selector}')).${property}`);
  assert.equal(await style(row("gone"), "borderTopStyle"), "dashed");
  assert.equal(await style(row("two"), "borderTopStyle"), "solid");
  assert.equal(await style(`${row("one")} .pb-items-bare`, "borderTopStyle"), "none");
  await save("item-marks-light");
});

test("rows of different heights drag past each other", options, async () => {
  await open("marks");
  // the tall waiting row to the top, then the first row (with its field) to the end
  await drag("gone", (await box(row("one"))).y - (await box(row("gone"))).cy);
  await page.until("window.moves.length === 1");
  assert.equal(await order(), "gone one two pen box");
  await click("one");
  const at = await grab("one", 400);
  await page.settle();
  const [one, two] = [await box(row("one")), await box(row("two"))];
  assert.ok(one.h > two.h, "the chosen row is the taller");
  const above = await box(row("box"));
  assert.ok(Math.abs(above.y + above.h + 2 - one.y) < 3, "the rows above closed up by its height");
  await letGo(at);
  await page.until("window.moves.length === 2");
  assert.equal(await order(), "gone two pen box one");
  // an open heading goes with what is in it
  await click("pen");
  await drag("pen", (await box(row("gone"))).y - (await box(row("pen"))).cy);
  await page.until("window.moves.length === 3");
  assert.equal(await order(), "pen gone two box one");
});

test("a chosen row looks as a chosen row of the file tree, light and dark, in any item row", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open("layers", theme);
    await click("b");
    await mouse("mouseMoved", 880, 740);
    await ev(`document.body.insertAdjacentHTML("beforeend",
      '<button class="file-row on" id="file">file</button><div class="item-row" id="bare" aria-selected="true">x</div>')`);
    const look = (selector: string) =>
      ev<string[]>(`(() => { const s = getComputedStyle(document.querySelector('${selector}'));
        const edge = s.boxShadow.includes("inset") ? s.boxShadow.replace(/\\s*0px.*$/, "") : s.borderTopColor;
        return [s.backgroundColor, edge]; })()`);
    const file = await look("#file");
    assert.deepEqual(await look(row("b")), file, `${theme}: ItemList's row`);
    assert.deepEqual(await look("#bare"), file, `${theme}: a plain .item-row (ToolkitList's)`);
    await save(`item-chosen-${theme}`);
  }
});

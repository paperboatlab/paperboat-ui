import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type DropPlace, placeAt } from "../src/controls/gripDrag.ts";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// A row dragged by its grip to a place among rows that hold rows (demo/nested.tsx): which place a pointer is at; the
// copy, the line and the drop by mouse and by touch; given up by Escape and far outside; a key that is clicked or
// dragged; a box that scrolls at its edge; a page zoomed in. GRIP_SHOTS=<dir> saves screenshots. The browser's tests are
// skipped where no Chromium is installed.

test("a pointer is at the line nearest to it, and between two near ones the innermost that begins left of it", () => {
  const place = (at: string, y: number, left: number): DropPlace<string> => ({ at, y, left, right: 400 }),
    all = [
      place("first", 10, 0),
      place("in the loop", 100, 30),
      place("after the loop", 106, 0),
      place("last", 200, 0),
    ],
    at = (x: number, y: number) => placeAt(all, x, y)?.at;
  assert.equal(at(50, 0), "first");
  assert.equal(at(50, 54), "first");
  assert.equal(at(50, 60), "in the loop");
  assert.equal(at(10, 60), "after the loop");
  assert.equal(at(50, 120), "in the loop"); // the other is nearer, and close by
  assert.equal(at(-20, 104), "after the loop"); // left of them all: the outermost
  assert.equal(at(50, 190), "last");
  assert.equal(placeAt([], 0, 0), null);
});

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("grip-drag", { width: 700, height: 600 });
  url = await page.bundle("demo/nested.tsx");
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const open = async (query = "") => {
  await page.navigate(`${url}?${query}`);
  await page.until('!!document.querySelector(".row-grip")');
};
type Box = { x: number; y: number; w: number; h: number };
const box = (selector: string) =>
  ev<Box | null>(`(() => { const r = document.querySelector('${selector}')?.getBoundingClientRect();
    return r && { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
const middle = async (selector: string) => {
  const b = (await box(selector))!;
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
};
const grip = (id: string) => `#${id} .row-grip`;
type At = { x: number; y: number };
const send = (type: string, at: At, touch: boolean) =>
  touch
    ? page.send("Input.dispatchTouchEvent", {
        type: { down: "touchStart", move: "touchMove", up: "touchEnd" }[type],
        touchPoints: type === "up" ? [] : [at],
      })
    : page.send("Input.dispatchMouseEvent", {
        type: { down: "mousePressed", move: "mouseMoved", up: "mouseReleased" }[type],
        ...at,
        button: "left",
        buttons: type === "up" ? 0 : 1,
        clickCount: 1,
      });
/** From the middle of what `selector` finds to `to`, not let go. */
const take = async (selector: string, to: At, touch = false) => {
  const from = await middle(selector);
  await send("down", from, touch);
  for (let i = 1; i <= 6; i++)
    await send("move", { x: from.x + ((to.x - from.x) * i) / 6, y: from.y + ((to.y - from.y) * i) / 6 }, touch);
};
const drops = () => ev<string[][]>("window.drops");
/** Just over the row, a little right of where it begins. */
const over = async (id: string, dx = 40) => {
  const b = (await box(`#${id}`))!;
  return { x: b.x + dx, y: b.y + 2 };
};

test("a row goes where the line is, by mouse and by touch, also into a row and out of it", options, async () => {
  for (const touch of [false, true]) {
    await open();
    const b1 = (await box("#b1"))!;
    await take(grip("a"), await over("b1"), touch);
    const line = (await box(".drop-line"))!,
      copy = (await box(".drag-copy"))!;
    assert.deepEqual([line.x, Math.round(line.y + 1.5), line.w], [b1.x, b1.y, b1.w]);
    assert.ok(copy.x > b1.x + 40 && copy.y > b1.y, "the copy is beside the pointer");
    assert.equal(await ev("document.querySelector('.drag-copy').textContent"), "Weigh the pendulum");
    if (!touch) await page.save("GRIP_SHOTS", "light", await page.shot());
    await send("up", await over("b1"), touch);
    assert.equal(await ev("document.querySelectorAll('.drop-line, .drag-copy').length"), 0);
    // out of the row it is in: the line after that row begins further left
    const c = await over("c", 4);
    await take(grip("deep"), c, touch);
    await send("up", c, touch);
    // into a row that is empty
    const inside = await middle("[data-in=empty]");
    await take(grip("a"), inside, touch);
    await send("up", inside, touch);
    assert.deepEqual(await drops(), [
      ["a", "b", "b1"],
      ["deep", "", "c"],
      ["a", "empty", ""],
    ]);
    assert.deepEqual(await ev("window.lifts"), [true, false, true, false, true, false]);
  }
});

// with the mouse: for a finger Chrome looks for the nearest key itself, which not every browser does
test("a press a little beside the dots of a grip takes hold of it too", options, async () => {
  await open();
  const at = await middle(grip("c")),
    to = await over("b1");
  for (const [dx, dy] of [
    [12, 0],
    [0, 13],
    [12, -13],
  ]) {
    const from = { x: at.x + dx, y: at.y + dy };
    await send("down", from, false);
    for (let i = 1; i <= 4; i++) await send("move", { x: from.x, y: from.y + ((to.y - from.y) * i) / 4 }, false);
    assert.equal(await ev("document.querySelector('.drag-copy')?.textContent"), "Take the mean", `${dx}, ${dy}`);
    await page.key("Escape");
    await send("up", from, false);
  }
});

test("Escape gives a drag up, and so does letting go far outside; a small move is none", options, async () => {
  await open();
  await take(grip("a"), await over("c"));
  await page.key("Escape");
  assert.equal(await ev("document.querySelectorAll('.drop-line, .drag-copy').length"), 0);
  await send("up", await over("c"), false);
  await take(grip("a"), { x: 640, y: 200 });
  assert.equal(await ev("document.querySelector('.drop-line').hidden"), true);
  await send("up", { x: 640, y: 200 }, false);
  const a = await middle(grip("a"));
  await send("down", a, false);
  await send("move", { x: a.x + 2, y: a.y + 2 }, false);
  assert.equal(await ev("document.querySelectorAll('.drag-copy').length"), 0);
  await send("up", a, false);
  assert.deepEqual(await drops(), []);
});

test("a key is clicked, or what it stands for is dragged in, and not both", options, async () => {
  await open();
  const key = await middle("#new");
  await send("down", key, false);
  await send("up", key, false);
  assert.equal(await ev("window.clicks"), 1);
  await take("#new", await over("b2"));
  await send("up", await over("b2"), false);
  assert.deepEqual(await drops(), [["new", "b", "b2"]]);
  // back over the key: neither a drop nor a click
  await take("#new", { x: key.x, y: key.y + 90 });
  await send("move", key, false);
  await send("up", key, false);
  assert.equal(await ev("window.clicks"), 1);
});

test("a box that scrolls goes on scrolling at its edge, and the drop is where the line then is", options, async () => {
  await open();
  const list = (await box("#list"))!,
    edge = { x: list.x + 60, y: list.y + list.h - 6 };
  await take(grip("a"), edge);
  await page.until(
    "(() => { const l = document.getElementById('list'); return l.scrollTop + l.clientHeight >= l.scrollHeight - 1; })()",
  );
  await sleep(50);
  await send("up", edge, false);
  assert.deepEqual(await drops(), [["a", "", ""]]);
});

test("in a page zoomed in, the line and the copy are at the pointer too", options, async () => {
  await open("zoom=1.25&theme=dark");
  const b1 = (await box("#b1"))!,
    to = await over("b1");
  await take(grip("a"), to);
  const line = (await box(".drop-line"))!,
    copy = (await box(".drag-copy"))!;
  assert.ok(Math.abs(line.x - b1.x) < 1 && Math.abs(line.w - b1.w) < 1, JSON.stringify({ line, b1 }));
  assert.ok(Math.abs(copy.x - to.x - 12) < 1, JSON.stringify({ copy, to }));
  await page.save("GRIP_SHOTS", "zoomed-dark", await page.shot());
  await send("up", to, false);
  assert.deepEqual(await drops(), [["a", "b", "b1"]]);
});

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// A block's name beside a wire at its bottom (#288), on a real React Flow canvas (nameBeside.page.tsx), in Chromium:
// where the name stands with and without a wire, what stays where it was, the other wires, a drag and Fit view. Skipped
// where no Chromium is installed (CHROME names one).

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("name-beside", { width: 720, height: 560 });
  url = await page.bundle("test/canvas/nameBeside.page.tsx");
});
after(() => page?.close());

type Box = { left: number; right: number; top: number; bottom: number; x: number };
const box = (selector: string) =>
  page.ev<Box>(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, x: r.left + r.width / 2 };
  })()`);
const node = (id: string) => `.react-flow__node[data-id="${id}"]`;
const name = (id: string) => box(`${node(id)} .plate-cap`);
const plate = (id: string) => box(`${node(id)} .plate`);
const port = (id: string, handle: string) => box(`${node(id)} .react-flow__handle[data-handleid="${handle}"]`);

async function settle() {
  await page.settle();
  await sleep(150); // measured again, the wires routed again
  await page.settle();
}
async function open() {
  await page.navigate(url);
  await page.until(`document.querySelectorAll(".react-flow__node .plate").length === 6`, 100);
  await settle();
}
async function wire(...ends: string[]) {
  await page.ev(`window.wire(${ends.map((e) => JSON.stringify(e)).join()})`);
  await page.until(`document.querySelectorAll(".react-flow__edge").length === ${ends.length}`, 100);
  await settle();
}
/** The wires that run through the name of `id`, sampled every pixel. */
const across = (id: string) =>
  page.ev<string[]>(`(() => {
    const r = document.querySelector('${node(id)} .plate-cap').getBoundingClientRect();
    return [...document.querySelectorAll(".react-flow__edge")].filter((edge) => {
      const path = edge.querySelector(".react-flow__edge-path");
      const m = path.getScreenCTM(), length = path.getTotalLength();
      for (let l = 0; l <= length; l++) {
        const p = path.getPointAtLength(l).matrixTransform(m);
        if (p.x > r.left + 1 && p.x < r.right - 1 && p.y > r.top + 1 && p.y < r.bottom - 1) return true;
      }
      return false;
    }).map((edge) => edge.dataset.id);
  })()`);
/** The block's box ends where its name does, within the whole pixels it is measured in. */
const holds = (b: Box, cap: Box, what: string) =>
  assert.ok(b.right >= cap.right - 0.5 && b.right <= cap.right + 2, `${what}: ${b.right} and ${cap.right}`);
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1, `${what}: ${a} and ${b}`);

test("a wire at the bottom: the name stands right of it, plate and ports stay, the box holds it", options, async () => {
  await open();
  const [was, plateWas, portWas] = [await box(node("one")), await plate("one"), await port("one", "b")];
  near((await name("one")).x, plateWas.x, "under the middle without a wire");
  await wire("one.b far.t");
  near((await name("one")).left, portWas.x + 6, "right of the wire");
  assert.deepEqual(await plate("one"), plateWas);
  assert.deepEqual(await port("one", "b"), portWas);
  const [now, cap] = [await box(node("one")), await name("one")];
  near(now.left, was.left, "the box starts where it did");
  holds(now, cap, "and reaches the name's end");
  assert.deepEqual(await across("one"), []);
  await wire();
  near((await name("one")).x, plateWas.x, "back under the middle");
  near((await box(node("one"))).right, was.right, "the box as before");
});

test("another wire keeps off a name beside a wire", options, async () => {
  await open();
  await wire("up.d down.t");
  const straight = await page.ev<number>(`document.querySelector(".react-flow__edge-path").getBBox().width`);
  assert.equal(straight, 0, "straight down while the first block's name is under it");
  await wire("up.d down.t", "one.b far.t");
  assert.deepEqual(await across("one"), []);
});

test(
  "of several wired bottom ports, the name stands right of the rightmost; a value goes with it",
  options,
  async () => {
    await open();
    await wire("two.l far.t");
    near((await name("two")).left, (await port("two", "l")).x + 6, "right of the only one");
    await wire("two.l far.t", "two.r far.s");
    near((await name("two")).left, (await port("two", "r")).x + 6, "right of the right one");
    assert.equal(await page.ev(`document.querySelector('${node("two")} .plate-val').textContent`), "2.5");
    const value = await box(`${node("two")} .plate-val`);
    assert.ok(value.left > (await port("two", "r")).x + 6, "the value beside the name went too");
  },
);

test("a turned block's port at the bottom moves its name too", options, async () => {
  await open();
  await wire("turned.y far.t");
  near((await name("turned")).left, (await port("turned", "y")).x + 6, "right of the turned port's wire");
  assert.deepEqual(await across("turned"), []);
});

test("a longer name still starts by the wire, and the box takes it in", options, async () => {
  await open();
  await wire("one.b far.t");
  const was = await name("one");
  await page.ev(`window.rename("one", "the capacitor of the input filter")`);
  await settle();
  const now = await name("one");
  near(now.left, (await port("one", "b")).x + 6, "its start, by the wire");
  assert.ok(now.right - now.left > was.right - was.left + 60);
  holds(await box(node("one")), now, "the box");
});

test("the name doesn't jump while a wire is pulled or its block dragged", options, async () => {
  await open();
  const mouse = (type: string, x: number, y: number, held: boolean) =>
    page.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: held || type !== "mouseMoved" ? "left" : "none",
      buttons: held ? 1 : 0,
      clickCount: type === "mouseMoved" ? 0 : 1,
    });
  const start = await name("one");
  const from = await port("one", "b");
  const to = await port("far", "t");
  const y = (b: Box) => (b.top + b.bottom) / 2;
  await mouse("mousePressed", from.x, y(from), true);
  for (let i = 1; i <= 8; i++) {
    await mouse("mouseMoved", from.x + ((to.x - from.x) * i) / 8, y(from) + ((y(to) - y(from)) * i) / 8, true);
    await page.settle();
    assert.deepEqual(await name("one"), start, "while the wire is pulled");
  }
  await mouse("mouseReleased", to.x, y(to), false);
  await settle();
  near((await name("one")).left, from.x + 6, "once the wire is made");

  const held = await plate("one");
  await mouse("mousePressed", held.x, y(held), true);
  for (let i = 1; i <= 8; i++) {
    await mouse("mouseMoved", held.x + i * 6, y(held) - i * 8, true);
    await page.settle();
    near((await name("one")).left, (await port("one", "b")).x + 6, "while the block is dragged");
  }
  await mouse("mouseReleased", held.x + 48, y(held) - 64, false);
});

test("Fit view takes the name in", options, async () => {
  await open();
  await wire("one.b far.t", "turned.y far.s");
  await page.ev(`window.rename("turned", "the gain of the outer loop")`);
  await settle();
  await page.ev("window.fit()");
  await settle();
  const canvas = await box(".react-flow");
  for (const id of ["one", "two", "turned", "up", "down", "far"]) {
    const cap = await name(id);
    assert.ok(cap.left >= canvas.left - 0.5 && cap.right <= canvas.right + 0.5, `${id}'s name is in the view`);
  }
});

test("the box's empty part beside the plate takes no pointer, the plate and the name still do", options, async () => {
  await open();
  await wire("one.b far.t");
  const [all, face, cap] = [await box(node("one")), await plate("one"), await name("one")];
  const mid = (b: Box) => (b.top + b.bottom) / 2;
  const on = (x: number, y: number) =>
    page.ev<boolean>(`!!document.elementFromPoint(${x}, ${y}).closest('${node("one")}')`);
  assert.ok(all.right > face.right + 10, "the box is wider than the plate here");
  assert.equal(await on((face.right + all.right) / 2 + 5, mid(face)), false, "beside the plate");
  assert.equal(await on(face.x, mid(face)), true, "the plate");
  assert.equal(await on(cap.x, mid(cap)), true, "the name");
  const tag = await box(`${node("one")} .beside-block`);
  assert.equal(await on(tag.x, mid(tag)), true, "what stands beside the block in its node");
});

test("the card of a block with a wider box still opens on its plate", options, async () => {
  await open();
  await wire("one.b far.t");
  assert.ok((await box(node("one"))).right > (await plate("one")).right + 10);
  const at = await plate("one");
  for (const clickCount of [1, 2])
    for (const type of ["mousePressed", "mouseReleased"])
      await page.send("Input.dispatchMouseEvent", {
        type,
        x: at.x,
        y: (at.top + at.bottom) / 2,
        button: "left",
        clickCount,
      });
  await settle();
  near((await box(`${node("one")} .block-float`)).left, at.left, "the card's left edge on the plate's");
});

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// A canvas of 300 wires draws itself again while a run goes (a part's value changes): the wires, which did not change,
// are not drawn again with it, locked or not. In a part's drag only the wires whose routes change are drawn again.
// Still, so large a canvas is a layer of its own, which a drag of it moves.
// Skipped where no Chromium is installed (CHROME names one).

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
// React tells its devtools of every commit. Counted from there: how often a wire was drawn again, by the props of its
// hit path, which are new each time it is. (The Profiler above counts a wire whose edge was only asked, too.)
const DRAWINGS = `
  window.drawings = 0;
  const walk = (f) => {
    for (; f; f = f.sibling) {
      const was = f.alternate;
      if (f.type === "path" && f.memoizedProps.className === "wire-hit nokey" && f.memoizedProps !== was?.memoizedProps)
        window.drawings++;
      if (!was || f.child !== was.child) walk(f.child);
    }
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), inject: () => 1, checkDCE() {}, onScheduleFiberRoot() {},
    onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, onCommitFiberRoot: (_, root) => walk(root.current),
  };
`;

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("canvas-wires-redraw", { width: 1200, height: 800 });
  url = await page.bundle("test/canvas/wiresRedraw.page.tsx", { head: `<script>${DRAWINGS}</script>` });
});
after(() => page?.close());

for (const [query, name] of [
  ["", "a locked canvas"],
  ["?open", "a canvas that takes changes"],
])
  test(`${name} draws no wire again when a part's value changes`, options, async () => {
    await page.navigate(`${url}${query}`);
    await page.until(`document.querySelectorAll(".react-flow__edge").length === 300`, 200);
    await page.settle();
    await sleep(600); // ports measured, the view fitted, wires routed round the parts
    const before = await page.ev<number>("window.redraws()");
    let ms = 0;
    for (let i = 0; i < 20; i++) ms += await page.ev<number>("window.step()");
    const drawn = (await page.ev<number>("window.redraws()")) - before;
    console.log(`# ${name}: ${drawn} wires drawn again in 20 steps, ${(ms / 20).toFixed(1)} ms a step`);
    assert.equal(drawn, 0);
  });

test("a part dragged draws again only the wires whose routes change", options, async () => {
  await page.navigate(`${url}?open`);
  await page.until(`document.querySelectorAll(".react-flow__edge").length === 300`, 200);
  await page.settle();
  await sleep(600); // ports measured, the view fitted, wires routed round the parts
  const ends = () =>
    page.ev<string[]>(
      `["w149", "w150"].map((id) => document.querySelector('[data-id="' + id + '"] .wire-hit').getAttribute("d"))`,
    );
  const was = await ends();
  const [x, y] = await page.ev<[number, number]>(
    `(() => { const r = document.querySelector('[data-id="p150"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  );
  const mouse = (type: string, by: number, buttons: number) =>
    page.send("Input.dispatchMouseEvent", {
      type,
      x: x + by,
      y: y + by,
      button: buttons || type !== "mouseMoved" ? "left" : "none",
      buttons,
      clickCount: 1,
      pointerType: "mouse",
    });
  // the pointer on the part lights its wires and fades the rest, which draws them all: before the count begins
  await mouse("mouseMoved", 0, 0);
  await page.settle();
  const before = await page.ev<number>("window.drawings");
  await mouse("mousePressed", 0, 1);
  for (let by = 2; by <= 20; by += 2) await mouse("mouseMoved", by, 1);
  await mouse("mouseReleased", 20, 0);
  await page.settle();
  await sleep(600); // every wire routed again once the part lies still
  const drawn = (await page.ev<number>("window.drawings")) - before;
  console.log(`# ${drawn} wires drawn in a drag of 10 moves`);
  assert.notDeepEqual(await ends(), was, "the part's two wires follow it");
  // the two at the part and the few whose way it blocks or frees, a move; not all 300
  assert.ok(drawn >= 10 && drawn < 150, `${drawn} wires drawn`);
});

// else the browser draws all 300 wires again at each move of a drag of the canvas
test("a still canvas of many wires is a layer, which a zoom and a press on a part take away", options, async () => {
  await page.navigate(`${url}?open`);
  await page.until(`document.querySelectorAll(".react-flow__edge").length === 300`, 200);
  await page.settle();
  const layer = () => page.ev<string>(`getComputedStyle(document.querySelector(".react-flow__viewport")).willChange`);
  const still = () =>
    page.until(`getComputedStyle(document.querySelector(".react-flow__viewport")).willChange === "opacity"`, 100);
  const [x, y] = await page.ev<[number, number]>(`(() => {
    const r = document.querySelector(".react-flow__pane").getBoundingClientRect();
    for (let y = r.bottom - 20; y > r.y; y -= 10)
      for (let x = r.right - 20; x > r.x; x -= 10)
        if (document.elementFromPoint(x, y)?.classList.contains("react-flow__pane")) return [x, y];
  })()`);
  const mouse = async (type: string, [x, y]: [number, number], buttons: number) => {
    await page.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: type === "mouseMoved" && !buttons ? "none" : "left",
      buttons,
      clickCount: type === "mouseMoved" ? 0 : 1,
      pointerType: "mouse",
    });
  };
  assert.ok(await still(), "made once the canvas is still");

  await mouse("mouseMoved", [x, y], 0);
  await mouse("mousePressed", [x, y], 1);
  await mouse("mouseMoved", [x - 40, y], 1);
  await page.settle();
  assert.equal(await layer(), "opacity, transform");
  await mouse("mouseReleased", [x - 40, y], 0);
  await page.settle();
  assert.equal(await layer(), "opacity", "kept for the next drag");

  await page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: -40 });
  await page.until(`getComputedStyle(document.querySelector(".react-flow__viewport")).willChange === "auto"`, 20, 10);
  assert.equal(await layer(), "auto");
  assert.ok(await still(), "made again after a zoom");

  const part = await page.middle(`document.querySelector('.react-flow__node[data-id="p150"]')`);
  await mouse("mouseMoved", part, 0);
  await mouse("mousePressed", part, 1);
  await sleep(600);
  assert.equal(await layer(), "auto", "none for as long as a part is held");
  await mouse("mouseReleased", part, 0);
  assert.ok(await still(), "made again once the part is let go");
});

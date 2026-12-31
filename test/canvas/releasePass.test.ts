import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, CTRL, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// Let go on a canvas whose pass over every wire takes several frames (releasePass.page.tsx), the wires stay as the drag
// drew them while the pass goes on, a slice a task. The page holds those tasks back, so that the pass is under way for
// as long as the test likes. What reads a route then, a press on a wire's run or a branch pulled out of one, has the
// pass run to its end first, and the routes are those of a page that opens with the parts there.
// Skipped where no Chromium is installed (CHROME names one).

const WIRES = 282;
let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("canvas-release-pass", { width: 1600, height: 1000 });
  url = await page.bundle("test/canvas/releasePass.page.tsx");
});
after(() => page?.close());

async function open(query = "") {
  await page.navigate(`${url}${query}`);
  await page.until(`document.querySelectorAll(".react-flow__edge").length === ${WIRES}`, 200);
  await page.settle();
  await sleep(600); // ports measured, the view fitted, wires routed round the parts
}
const passes = () => page.ev<number>(`Number(document.querySelector("[data-wire-passes]").dataset.wirePasses)`);
const drawn = () =>
  page.ev<string[]>(
    `[...document.querySelectorAll(".react-flow__edge")].map((e) => e.dataset.id + " " + e.querySelector(".react-flow__edge-path").getAttribute("d")).sort()`,
  );
const mouse = (type: string, [x, y]: [number, number], buttons: number, modifiers = 0) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    modifiers,
    button: buttons || type !== "mouseMoved" ? "left" : "none",
    buttons,
    clickCount: 1,
    pointerType: "mouse",
  });
const middle = (selector: string) =>
  page.ev<[number, number]>(
    `(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  );
/** Drags part `id` a little and lets it go: the pass over every wire is then under way. */
async function letGo(id: string) {
  const [x, y] = await middle(`[data-id="${id}"]`);
  await mouse("mouseMoved", [x, y], 0);
  await mouse("mousePressed", [x, y], 1);
  for (let by = 4; by <= 24; by += 4) await mouse("mouseMoved", [x + by, y + by], 1);
  await mouse("mouseReleased", [x + 24, y + 24], 0);
  await page.settle();
}

test(
  "what reads a route while the pass after a release is under way has it run to its end first",
  options,
  async () => {
    await open();
    // the slices are the tasks of no delay: kept, so that none runs unless the test says so
    await page.ev(`(() => {
    const real = window.setTimeout;
    window.held = [];
    window.setTimeout = (run, ms, ...rest) => (ms ? real(run, ms, ...rest) : held.push(run));
  })()`);

    await letGo("p67");
    const meanwhile = await drawn();
    const released = await passes();
    assert.ok((await page.ev<number>("held.length")) > 0, "a slice waits");
    await sleep(600);
    assert.equal(await passes(), released, "no pass over every wire in the release, and none since");
    assert.deepEqual(await drawn(), meanwhile);

    // a press on a run of a chosen wire
    await page.ev(`window.pick("p66-p67")`);
    await page.until(`!!document.querySelector(".wire-bend")`, 100);
    const run = await middle(".wire-bend");
    await mouse("mousePressed", run, 1);
    await page.settle();
    assert.equal(await passes(), released + 1, "the press ran the pass to its end");
    await mouse("mouseReleased", run, 0);
    assert.deepEqual(await page.ev("window.bent"), []);
    await page.ev(`window.pick("")`);

    // and a branch pulled out of a wire, after another part is let go
    await letGo("p82");
    const again = await passes();
    const on = await page.ev<[number, number]>(`(() => {
    for (const path of document.querySelectorAll(".wire-hit")) {
      const at = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
      if (document.elementFromPoint(at.x, at.y) === path) return [at.x, at.y];
    }
  })()`);
    await mouse("mousePressed", on, 1, CTRL);
    await mouse("mouseMoved", [on[0] + 12, on[1] + 12], 1, CTRL);
    await page.settle();
    assert.equal(await passes(), again + 1, "the pull ran the pass to its end");
    await mouse("mouseReleased", [on[0] + 12, on[1] + 12], 0, CTRL);
    await page.ev("held.splice(0).forEach((run) => run())");
    await page.settle();
    assert.equal(await passes(), again + 1, "the slices left have nothing to do");

    const at = await page.ev<{ x: number; y: number }[]>("window.places()");
    const routed = await drawn();
    await open(`?at=67,${at[67]!.x},${at[67]!.y}&at=82,${at[82]!.x},${at[82]!.y}`);
    assert.deepEqual(routed, await drawn(), "as a page that opens with the parts there draws them");
  },
);

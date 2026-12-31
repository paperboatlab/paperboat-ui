// A finger over a plot in a page that scrolls, in Chromium with real touches (finger.page.tsx): up or down is the
// page's and leaves the plot as it was, also where the finger moved the plot before the browser took it; across moves x
// alone; two fingers zoom and move the plot and not the page. The mouse and the drawing pen still move x and y, and so
// does one finger on a Scope's screen. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type Point = [number, number];

/** A finger or two going along `ways` (each a list of places, one a step), as a touch screen tells the page. */
async function touch(c: Chromium, ...ways: Point[][]) {
  const at = (step: number) => ways.map((w, id) => ({ x: w[step][0], y: w[step][1], id }));
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let step = 1; step < ways[0].length; step++) {
    await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(step) });
    await sleep(16);
  }
  await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(350);
}
/** The places from `from` to `to`, `steps` of them after the first. */
const way = (from: Point, to: Point, steps = 12): Point[] =>
  Array.from({ length: steps + 1 }, (_, i) => [
    from[0] + ((to[0] - from[0]) * i) / steps,
    from[1] + ((to[1] - from[1]) * i) / steps,
  ]);

test("a finger over a plot in a page that scrolls", { skip: NO_CHROMIUM, timeout: 120_000 }, async () => {
  const c = await openChromium("finger", { width: 420, height: 760, args: ["--allow-file-access-from-files"] });
  try {
    await c.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 700, deviceScaleFactor: 1, mobile: true });
    await c.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
    await c.navigate(
      await c.bundle("test/plot/finger.page.tsx", {
        head: '<meta name="viewport" content="width=device-width, initial-scale=1">',
      }),
    );
    assert.ok(await c.until(`document.querySelectorAll(".u-over").length === 3`), "the plots");
    await sleep(500);
    const scrolled = () => c.ev<number>("scrollY");
    const scale = () => c.ev<number>("visualViewport.scale");
    const picture = (which: string) => c.ev<string>(`picture("${which}")`);
    /** The middle of a plot's area, scrolled to the top of the page first. */
    const middle = async (which: string): Promise<Point> => {
      await c.ev(`(document.querySelector("${which}").scrollIntoView({ block: "center" }), 0)`);
      await sleep(200);
      return c.ev<Point>(
        `(() => { const r = document.querySelector("${which} .u-over").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
      );
    };
    const home = async (which: string) => {
      const [x, y] = await middle(which);
      for (const clickCount of [1, 2])
        for (const type of ["mousePressed", "mouseReleased"])
          await c.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount });
      // the pointer out of the plot, whose readout would be in its picture
      await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
      await sleep(250);
    };

    for (const which of ["#figure", "#results"]) {
      const [x, y] = await middle(which);
      const drawn = await picture(which);
      const span = which === "#results" ? await c.ev<string>("span()") : "";

      // three swipes up from the plot, small steps: the browser tells the page some before it takes the finger
      for (let i = 0; i < 3; i++) {
        const [px, py] = await middle(which);
        const before = await scrolled();
        await touch(c, way([px, py], [px, py - 120], 40));
        assert.ok((await scrolled()) > before + 40, `${which}: the page scrolled on swipe ${i + 1}`);
      }
      await middle(which);
      assert.equal(await picture(which), drawn, `${which}: as it was after three swipes up`);
      // down and a little aside, too
      await touch(c, way([x, y - 60], [x + 30, y + 60], 30));
      await middle(which);
      assert.equal(await picture(which), drawn, `${which}: as it was after a swipe down`);

      // across first, then up before the browser has decided: it takes the finger, and the plot goes back
      const turn: Point[] = [...way([x, y], [x + 11, y], 2), ...way([x + 11, y - 14], [x + 11, y - 120], 6)];
      await middle(which);
      await touch(c, turn);
      await middle(which);
      assert.equal(await picture(which), drawn, `${which}: as it was after a finger that turned up`);
      if (span) assert.equal(await c.ev("span()"), span, `${which}: the same times`);

      // across: the plot moves in time, the page stays
      const [ax, ay] = await middle(which);
      const at = await scrolled();
      await touch(c, way([ax, ay], [ax + 90, ay + 20]));
      assert.equal(await scrolled(), at, `${which}: the page didn't scroll`);
      assert.notEqual(await picture(which), drawn, `${which}: a finger across moved the plot`);
      if (span) assert.ok(Number((await c.ev<string>("span()")).split(" ")[0]) < Number(span.split(" ")[0]) - 0.5);
      await home(which);
      assert.equal(await picture(which), drawn, `${which}: Home`);

      // two fingers apart: closer times, the page neither scrolled nor zoomed
      const [zx, zy] = await middle(which);
      const here = await scrolled();
      await touch(c, way([zx - 25, zy], [zx - 90, zy]), way([zx + 25, zy], [zx + 90, zy]));
      assert.equal(await scrolled(), here, `${which}: two fingers didn't scroll the page`);
      assert.equal(await scale(), 1, `${which}: nor zoom it`);
      assert.notEqual(await picture(which), drawn, `${which}: two fingers zoomed the plot`);
      if (span) {
        const [a, b] = (await c.ev<string>("span()")).split(" ").map(Number);
        const [a0, b0] = span.split(" ").map(Number);
        assert.ok(b - a < (b0 - a0) / 2, `${which}: ${a}..${b} is closer than ${span}`);
      }
      await home(which);
      // two fingers up: they move the plot, not the page
      const [mx, my] = await middle(which);
      const still = await scrolled();
      await touch(c, way([mx - 40, my + 30], [mx - 40, my - 60]), way([mx + 40, my + 30], [mx + 40, my - 60]));
      assert.equal(await scrolled(), still, `${which}: two fingers up didn't scroll`);
      assert.notEqual(await picture(which), drawn, `${which}: two fingers up moved the plot`);
      await home(which);
    }

    // one finger across leaves the values where they are: the y range is the mouse's sideways drag's
    const drag = async (from: Point, to: Point, pointerType = "mouse") => {
      const send = (type: string, [x, y]: Point, buttons: number) =>
        c.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1, pointerType });
      await send("mousePressed", from, 1);
      for (const p of way(from, to, 4)) await send("mouseMoved", p, 1);
      await send("mouseReleased", to, 0);
      await sleep(250);
    };
    const limits = () => c.ev<number[]>("limits");
    let [x, y] = await middle("#figure");
    await drag([x, y], [x + 60, y]);
    const [, , low, high] = await limits();
    await home("#figure");
    [x, y] = await middle("#figure");
    await touch(c, way([x, y], [x + 60, y + 25]));
    assert.deepEqual((await limits()).slice(2), [low, high], "a finger across moves x alone");
    await home("#figure");
    // the mouse and the drawing pen move both, as before
    for (const pointer of ["mouse", "pen"]) {
      [x, y] = await middle("#figure");
      await drag([x, y], [x + 30, y + 40], pointer);
      assert.ok((await limits())[2] > low + 0.1, `the ${pointer} moves y`);
      await home("#figure");
    }
    // a Scope's screen takes no scroll: one finger moves it every way, as before
    [x, y] = await middle("#scope");
    const at = await scrolled();
    const scope = await picture("#scope");
    await touch(c, way([x, y], [x, y - 60]));
    assert.equal(await scrolled(), at, "the page didn't scroll from the screen");
    assert.notEqual(await picture("#scope"), scope, "a finger up moved the screen");
    assert.deepEqual(await c.ev("errors"), []);
  } finally {
    await c.close();
  }
});

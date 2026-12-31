// A curve without a unit on the others' axis, in Chromium (unitAxis.page.tsx): the Scope writes their unit and the
// curve's key none, and gives it an axis of its own while a second unit is there; a range set by hand stays with its
// unit as curves come and go. UNIT_SHOTS=<dir> saves pictures, light and dark. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, SHIFT, sleep } from "../browser.ts";

test("a curve without a unit shares the others' axis, and a range set by hand stays with its unit", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const c = await openChromium("unit-axis", { width: 800, height: 640 });
  try {
    await c.resize(744, 600, 2);
    await c.navigate(await c.bundle("test/plot/unitAxis.page.tsx"));
    assert.ok(await c.until("document.querySelectorAll('.u-over').length === 2"), "the plots");
    await c.settle();
    for (const theme of ["light", "dark"]) {
      await c.ev(`(document.documentElement.dataset.theme = "${theme}", true)`);
      await sleep(400);
      c.save("UNIT_SHOTS", theme, await c.shot());
    }

    // ---- The Scope: one lane, in the speed's unit; the set point's key says none ----
    const corner = () => c.ev<string | null>("document.querySelector('#scope .scope-unit.y')?.textContent ?? null");
    const keyUnit = (name: string) =>
      c.ev<string | null>(
        `document.querySelector('#scope .pb-plot-signal[aria-label="${name}"] .pb-plot-unit')?.textContent ?? null`,
      );
    assert.equal(await corner(), "rad/s");
    assert.equal(await keyUnit("Set point"), null);
    assert.equal(await keyUnit("Speed"), "rad/s");
    // a current comes: two units, lanes, and no one unit in the corner; it goes: one again
    await c.ev("(window.current(true), true)");
    assert.ok(await c.until("!document.querySelector('#scope .scope-unit.y')"), "lanes");
    await c.ev("(window.current(false), true)");
    assert.ok(await c.until("document.querySelector('#scope .scope-unit.y')?.textContent === 'rad/s'"), "one lane");

    // ---- A range set by hand on the shared axis is rad/s's ----
    const [x, y] = await c.ev<[number, number]>(
      `(() => { const r = document.querySelector('#plot .u-over').getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
    );
    await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await c.send("Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x,
      y,
      deltaX: 0,
      deltaY: -300,
      modifiers: SHIFT,
    });
    await sleep(200);
    const saved = async () => {
      const n = await c.ev<number>("window.unitViews.length");
      await c.ev("(document.querySelector('#plot .pb-plot-morekey').click(), true)");
      await c.ev(
        `([...document.querySelectorAll('.pb-plot-pop .menu-item')].find((b) =>
          b.textContent.startsWith("Save view")).click(), true)`,
      );
      assert.ok(await c.until(`window.unitViews.length > ${n}`), "saved");
      return c.ev<Record<string, number[]>>(`window.unitViews[${n}].y ?? {}`);
    };
    const signal = async (name: string) => {
      await c.ev(`(document.querySelector('#plot .pb-plothead button[aria-label="${name}"]').click(), true)`);
      await sleep(200);
    };
    const zoomed = await saved();
    assert.deepEqual(Object.keys(zoomed), ["rad/s"]);
    // the current comes: the set point gets its own axis, first, and the range is still the speed's
    await signal("Current");
    assert.deepEqual(await saved(), zoomed);
    await signal("Current");
    assert.deepEqual(await saved(), zoomed);
    // the speed goes: the set point alone, on an axis nobody set; the speed comes back with its range
    await signal("Speed");
    assert.deepEqual(await saved(), {});
    await signal("Speed");
    assert.deepEqual(await saved(), zoomed);
  } finally {
    await c.close();
  }
});

// A plot whose x range has no width draws, and draws again after (simplicial#594), in Chromium (zeroSpan.page.tsx): a
// run's first sample alone, a replay's playhead at the start and back, a run of zero length, in time, x–y and fft, on
// the Scope and on ResultsPlot; a Plot2D of a vertical line and back to Home; and one whose limits are a point.
// uPlot refuses an x range under 1e-16 wide, and a redraw sets the range the scale has: once drawn with none, a plot
// stayed as it was for good. ZERO_SHOTS=<dir> saves the Scope at 0, light and dark. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a plot of zero width draws, and draws as usual after it", { skip: NO_CHROMIUM, timeout: 120_000 }, async () => {
  const c = await openChromium("zero-span", { width: 700, height: 1100, args: ["--allow-file-access-from-files"] });
  try {
    const url = await c.bundle("test/plot/zeroSpan.page.tsx");
    const open = async (theme: string) => {
      await c.navigate(`${url}?theme=${theme}`);
      assert.ok(await c.until(`document.querySelectorAll("canvas").length === 4`), "the plots");
      await sleep(300);
    };
    const show = async (next: object) => {
      await c.ev(`show(${JSON.stringify(next)})`);
      await sleep(300);
    };
    const span = async (which: string) =>
      (await c.ev<string>(`document.querySelector("${which} .pb-results").dataset.span`)).split(" ").map(Number);
    const both = async () => [await c.ev<string>(`pixels("#scope")`), await c.ev<string>(`pixels("#results")`)];
    const noErrors = async () => assert.deepEqual(await c.ev("errors"), []);
    await open("light");

    // a live run that has sent one sample: room after it, and the run grows from there
    for (const which of ["#scope", "#results"]) assert.deepEqual(await span(which), [0, 1], `${which}: one sample`);
    await show({ n: 201 });
    for (const which of ["#scope", "#results"]) assert.deepEqual(await span(which), [0, 5], `${which}: the run grows`);

    // a replay, in each mode: 5 s, the start, 5 s again, and the whole run after it, each as it was drawn before
    for (const mode of ["time", "xy", "fft"]) {
      await show({ n: 401, live: false, replay: false, settings: { mode } });
      const whole = await both();
      await show({ n: 201, replay: true });
      const at5 = await both();
      await show({ n: 1 });
      const at0 = await both();
      assert.notDeepEqual(at0, at5, `${mode}: the start`);
      if (mode === "time") assert.deepEqual(await span("#scope"), [0, 1], "a second on from the start");
      await show({ n: 201 });
      assert.deepEqual(await both(), at5, `${mode}: 5 s after the start`);
      await show({ n: 401, replay: false });
      assert.deepEqual(await both(), whole, `${mode}: the whole run after the replay`);
      await noErrors();
    }

    // a finished run of zero length, then one of 5 s
    await show({ n: 1, settings: {} });
    assert.deepEqual(await span("#scope"), [0, 1], "a run of zero length");
    await show({ n: 201 });
    assert.deepEqual(await span("#scope"), [0, 5], "the next run");

    // Plot2D: a vertical line zoomed, and Home: where it was
    const vertical = await c.ev<string>(`pixels("#vertical")`);
    const over = await c.ev<{ x: number; y: number }>(
      `(() => { const r = document.querySelector("#vertical .u-over").getBoundingClientRect(); return { x: r.x + r.width / 3, y: r.y + r.height / 3 }; })()`,
    );
    await c.send("Input.dispatchMouseEvent", { type: "mouseWheel", ...over, deltaX: 0, deltaY: -300 });
    await sleep(200);
    assert.notEqual(await c.ev(`pixels("#vertical")`), vertical, "zoomed");
    await c.ev(`document.querySelector('#vertical button[aria-label^="Home"]').click()`);
    await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
    await sleep(200);
    assert.equal(await c.ev(`pixels("#vertical")`), vertical, "Home");

    // Plot2D: limits that are a point, then the whole plot
    const point = await c.ev<string>(`pixels("#point")`);
    await c.ev("limits([0, 10])");
    await sleep(200);
    assert.notEqual(await c.ev(`pixels("#point")`), point, "the limits moved");
    await noErrors();

    for (const theme of ["light", "dark"]) {
      await open(theme);
      await show({ n: 401, live: false });
      await show({ n: 1, replay: true });
      c.save("ZERO_SHOTS", `scope-at-0-${theme}`, await c.shot());
    }
  } finally {
    await c.close();
  }
});

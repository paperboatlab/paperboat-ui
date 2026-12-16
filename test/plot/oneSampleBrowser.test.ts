// A curve of one sample, or of several in one place, is a dot with room around it (#445), in Chromium (oneSample.page.tsx): a Plot2D's series and its
// lines layer, and a Board's Graph, which have no line to draw. ONE_SHOTS=<dir> saves the page, light and dark. Skipped
// where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a curve of one sample is a dot with room around it", { skip: NO_CHROMIUM, timeout: 120_000 }, async () => {
  const c = await openChromium("one-sample", { width: 500, height: 1750, args: ["--allow-file-access-from-files"] });
  try {
    const url = await c.bundle("test/plot/oneSample.page.tsx");
    for (const theme of ["light", "dark"]) {
      await c.navigate(`${url}?theme=${theme}`);
      assert.ok(await c.until(`document.querySelectorAll("canvas").length === 5`), "the plots");
      await sleep(300);
      c.save("ONE_SHOTS", `one-sample-${theme}`, await c.shot());
    }
    for (const which of ["#start", "#later", "#same", "#layer"])
      assert.ok(await c.ev(`inked("${which}")`), `${which}: the dot`);
    // two columns in one place each: their dots on the frame's head and foot, looked for just inside it
    for (const down of [0.01, 0.99]) assert.ok(await c.ev(`inked("#columns", ${down})`), `#columns ${down}`);
    // 1 to each side of its x, as Home finds it again
    for (const [id, x] of [
      ["start", 0],
      ["later", 20],
      ["same", -3],
    ] as const) {
      await c.ev(`document.querySelector('#${id} button[aria-label^="Home"]').click()`);
      await sleep(100);
      assert.deepEqual((await c.ev<number[]>(`views.${id}`)).slice(0, 2), [x - 1, x + 1], id);
    }
    // the Graph: in the middle of its screen, a line of no length with round caps
    const trace = await c.ev<{ points: string; cap: string }>(
      `(() => { const p = document.querySelector(".instrument.graph polyline"); return { points: p.getAttribute("points").trim(), cap: getComputedStyle(p).strokeLinecap }; })()`,
    );
    assert.deepEqual(trace, { points: "150.0,50.0 150.0,50.0", cap: "round" });
  } finally {
    await c.close();
  }
});

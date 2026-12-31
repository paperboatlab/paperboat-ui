// A value that is not there is a gap in every drawing of a line, and a value alone between two gaps is a point, in
// Chromium (gaps.page.tsx). GAPS_SHOTS=<dir> saves the page, light and dark. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a NaN breaks a line, and a value between two gaps is a point", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const c = await openChromium("gaps", { width: 500, height: 1150, args: ["--allow-file-access-from-files"] });
  try {
    const url = await c.bundle("test/plot/gaps.page.tsx");
    const inked = (which: string, x: number, y: number) => c.ev<boolean>(`inked("${which}", ${x}, ${y})`);
    const gapped = async (which: string) => {
      for (const x of [0.5, 4, 7.5]) assert.ok(await inked(which, x, 1), `${which}: ink at ${x}`);
      for (const x of [1.5, 2.5, 3.5, 4.5, 5.5, 6.5]) assert.ok(!(await inked(which, x, 1)), `${which}: gap at ${x}`);
    };
    for (const theme of ["light", "dark"]) {
      await c.navigate(`${url}?theme=${theme}`);
      assert.ok(await c.until(`document.querySelectorAll("canvas").length === 4`), "the plots");
      await sleep(300);
      c.save("GAPS_SHOTS", `gaps-${theme}`, await c.shot());
    }
    await gapped("#series");
    await gapped("#layer");

    // a curve that turns back keeps both its lines, over the same x
    for (const x of [0.5, 4, 7.5]) for (const y of [0.5, 1.5]) assert.ok(await inked("#back", x, y), `back ${x},${y}`);
    assert.ok(!(await inked("#back", 7.99, 1)), "back: nothing across the gap");

    // numbers that arrive with gaps, into the plot that is there
    assert.ok(await inked("#later", 2.5, 1), "a line before");
    await c.ev("arrive()");
    await sleep(300);
    await gapped("#later");

    // a cursor in a gap reads no value (A and B stand at 2.7 and 5.3)
    await c.ev(`document.querySelector('#series .pb-plotbar [data-tip^=Measure]').click()`);
    assert.ok(await c.until(`!!document.querySelector("#series .pb-plot2d-readout.cursors")`));
    const chips = await c.ev<string[]>(
      `[...document.querySelectorAll("#series .pb-plot2d-readout .chip")].map((e) => e.textContent)`,
    );
    assert.deepEqual(chips, ["series: –"], "no change between them to say");

    // the Graph and the Sparkline: a line for each run, the value between the gaps named twice for its round caps
    for (const which of ["#graph", "#spark"]) {
      const lines = await c.ev<string[]>(
        `[...document.querySelectorAll("${which} polyline")].map((p) => p.getAttribute("points").trim())`,
      );
      assert.equal(lines.length, 3, which);
      assert.ok(!lines.join(" ").includes("NaN"), which);
      const [first, alone, last] = lines.map((l) => l.split(" "));
      assert.deepEqual([first.length, alone.length, last.length], [2, 2, 2], which);
      assert.equal(alone[0], alone[1], which);
    }
  } finally {
    await c.close();
  }
});

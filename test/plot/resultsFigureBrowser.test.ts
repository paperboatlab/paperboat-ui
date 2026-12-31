// More › Export under a figure of several plots (ResultsPlot's `partOf`), in Chromium (resultsFigure.page.tsx): the CSV
// and the picture have every plot of the figure, from whichever of them they are asked for. Skipped where no Chromium
// is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a figure's plots export together: CSV and picture", { skip: NO_CHROMIUM, timeout: 120_000 }, async () => {
  const c = await openChromium("results-figure", { width: 900, height: 700 });
  try {
    await c.navigate(await c.bundle("test/plot/resultsFigure.page.tsx"));
    assert.ok(await c.until("window.figure?.ready && document.querySelectorAll('.pb-results canvas').length >= 2"));
    await sleep(300);
    const clickOn = async (sel: string, text?: string) => {
      const at = await c.ev<[number, number] | null>(`(() => {
        const el = [...document.querySelectorAll(${JSON.stringify(sel)})]
          .findLast((e) => ${text ? `e.textContent.trim() === ${JSON.stringify(text)}` : "true"});
        if (!el) return null;
        el.scrollIntoView({ block: "nearest" });
        const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];
      })()`);
      assert.ok(at, `${sel} ${text ?? ""}`);
      await c.click(...at);
      await sleep(150);
    };
    const exported = async (plot: number, item: string) => {
      const n = await c.ev<number>("window.figure.exported.length");
      await clickOn(`#plots > div:nth-child(${plot}) .pb-plot-morekey`);
      await clickOn(".pb-plot-pop .menu-item > span:first-child", item);
      assert.ok(await c.until(`window.figure.exported.length > ${n}`), `${item} saved`);
      return c.ev<string>(`window.figure.exported[${n}].text`);
    };
    // the plots in their order, each file's time and then its columns: from the last plot and from the first alike
    for (const plot of [2, 1]) {
      const [head, ...rows] = (await exported(plot, "CSV, all")).trimEnd().split("\n");
      const of = (run: string) => `time (${run}) (s),Motor speed (${run}) (rad/s),Current (${run}) (A)`;
      assert.equal(head, `${of("Run 1")},${of("Run 2 · gain=1.2")}`);
      assert.ok(rows.length > 10);
    }
    const svg = await exported(2, "Picture, SVG");
    for (const words of ["motor.w", "motor.i", "Run 1", "Run 2 · gain=1.2"])
      assert.ok(svg.includes(`>${words}</text>`), `the picture names ${words}`);
    assert.equal(svg.match(/<clipPath id="lane\d/g)?.length, 2, "a lane a plot");
    // four lines: two runs in each lane
    assert.equal(svg.match(/<path [^>]*clip-path="url\(#lane0\)"/g)?.length, 2);
    assert.equal(svg.match(/<path [^>]*clip-path="url\(#lane1\)"/g)?.length, 2);
    // its height is both plots', not one plot's
    const high = await c.ev<number>(
      "[...document.querySelectorAll('.pb-results-plot')].reduce((h, e) => h + e.getBoundingClientRect().height, 0)",
    );
    assert.ok(Number(svg.match(/<svg [^>]*height="(\d+)"/)?.[1]) >= high, `${high}: ${svg.slice(0, 200)}`);
  } finally {
    await c.close();
  }
});

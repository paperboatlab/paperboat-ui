// ResultsPlot over a run that is over, held as columns (still.page.tsx): drawn as a file is, the whole run with no live
// controls, and no .pbr to take a part of. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a run that is over is drawn as a file is", { skip: NO_CHROMIUM, timeout: 90_000 }, async () => {
  const c = await openChromium("still", { width: 900, height: 600 });
  try {
    await c.navigate(await c.bundle("test/plot/still.page.tsx"));
    assert.ok(
      await c.until(`!!document.querySelector(".pb-results canvas") && !document.querySelector(".pb-results-note")`),
    );
    await sleep(200);
    const plot = `document.querySelector(".pb-results")`;
    assert.equal(await c.ev(`${plot}.dataset.status ?? null`), null);
    assert.equal(await c.ev(`!!document.querySelector(".pb-results .pb-plot-state")`), false);
    // the whole run, not a live window's last seconds
    assert.equal(await c.ev(`${plot}.dataset.span`), "0 50");
    await c.ev(`document.querySelector('.pb-results-bar .pb-plot-morekey').click(), true`);
    await sleep(200);
    assert.match(
      await c.ev<string>(
        `[...document.querySelectorAll(".pb-plot-pop .menu-item")].map((e) => e.textContent).join("|")`,
      ),
      /Results \(\.pbr\), visible range…[^|]*needs a results file/,
    );
  } finally {
    await c.close();
  }
});

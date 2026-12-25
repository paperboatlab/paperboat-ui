// The foot of a 3D plot in Chromium (test/plot/foot.page.tsx): in a narrow plot the camera's angles and the "?" stay
// whole, on one line under the tools. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

test("a narrow plot's foot keeps the angles and the ? whole, beside each other", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const page = await openChromium("plot-foot", { width: 640, height: 320 });
  try {
    await page.navigate(await page.bundle("test/plot/foot.page.tsx"));
    assert.ok(await page.until('document.querySelectorAll(".pb-plot2d-foot").length === 2'), "the page");
    const feet = await page.ev<{ cut: boolean; apart: boolean; under: boolean }[]>(
      `[...document.querySelectorAll(".pb-plot2d-foot")].map((f) => {
        const box = (e) => e.getBoundingClientRect(), r = f.querySelector(".pb-plot2d-readout");
        const all = box(r), angles = box(r.firstElementChild), help = box(r.lastElementChild), tools = box(f.firstElementChild);
        return { cut: angles.left < all.left - 0.5 || help.right > all.right + 0.5,
          apart: Math.abs(angles.top + angles.height / 2 - (help.top + help.height / 2)) > 4,
          under: all.top >= tools.bottom - 0.5 };
      })`,
    );
    assert.deepEqual(feet, [
      { cut: false, apart: false, under: true },
      { cut: false, apart: false, under: false },
    ]);
  } finally {
    await page.close();
  }
});

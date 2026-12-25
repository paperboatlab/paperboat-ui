// A small matrix on a small Display keeps its rows where all of it fits, and stays inside the screen (smallMatrix.page.tsx),
// in Chromium. MATRIX_SHOTS=<dir> saves the page, light and dark. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

test("a small matrix keeps its rows on a small Display", { skip: NO_CHROMIUM, timeout: 60_000 }, async () => {
  const c = await openChromium("small-matrix", { width: 440, height: 420 });
  try {
    const url = await c.bundle("test/plot/smallMatrix.page.tsx", { head: `<meta charset="utf-8">` });
    for (const theme of ["light", "dark"]) {
      await c.navigate(`${url}?theme=${theme}`);
      assert.ok(await c.until(`document.querySelectorAll(".matrix-grid").length === 4`), "four matrices in rows");
      await c.ev(`document.fonts.ready.then(() => 0)`);
      c.save("MATRIX_SHOTS", `small-matrix-${theme}`, await c.shot());
    }
    const seen = await c.ev<Record<string, { rows: string[]; out: number; list?: string }>>(
      `Object.fromEntries(["K", "A", "narrow", "gains", "wider", "large"].map((id) => {
        const [screen, grid] = [".screen", ".matrix-grid"].map((s) => document.querySelector("#" + id + " " + s));
        const [s, g] = [screen, grid ?? screen].map((e) => e.getBoundingClientRect());
        return [id, {
          rows: [...(grid?.rows ?? [])].map((r) => [...r.cells].map((c) => c.textContent).join(" ")),
          out: Math.max(s.left - g.left, g.right - s.right, s.top - g.top, g.bottom - s.bottom),
          list: screen.querySelector(".list")?.textContent,
        }];
      }))`,
    );
    assert.deepEqual(seen.K.rows, ["1 0", "0.5 1"]);
    assert.deepEqual(seen.A.rows, ["1 0 0 0", "0 1 0 0", "0 0 1 0", "0 0 0 1"]);
    assert.deepEqual(seen.wider.rows, ["-31.6228 -37.1549 -100.4567 -20.5"]);
    assert.equal(
      seen.gains.list,
      "-31.6228, -37.1549, -100.4567, -20.5",
      "too wide for its card: on a line, as before",
    );
    assert.equal(seen.large.list, "1, 2, 3, 4, 5, 6, …", "more than four rows");
    for (const [id, { out }] of Object.entries(seen)) assert.ok(out <= 0, `${id} leaves the screen by ${out} px`);
  } finally {
    await c.close();
  }
});

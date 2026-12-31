// Make a package (makeRoom.page.tsx) in Chromium: no path is cut, the table's columns share its room by what they hold,
// and a short name stays whole beside a long source file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("Make a package cuts no path and breaks no short word", { skip: NO_CHROMIUM, timeout: 60_000 }, async () => {
  const c = await openChromium("makeRoom", { width: 1440, height: 900 });
  try {
    // an app's body font, and a window low enough that the form scrolls: its scroll bar takes some of the room
    const url = await c.bundle("test/makeRoom.page.tsx", {
      body: "margin:0; font: var(--size-sm)/1.45 var(--font-sans)",
    });
    await c.resize(1440, 640);
    // each file's name (wider than its box: cut), and how many lines each cell of the first row takes
    const read = async (search: string) => {
      await c.navigate(url + search);
      assert.ok(await c.until(`!!document.querySelector(".make-becomes td")`));
      await c.ev("document.fonts.ready.then(() => true)");
      return c.ev<{ cut: number; lines: number[] }>(`(() => {
        const heads = [...document.querySelectorAll(".make-files .choice-head")];
        const lines = (cell) => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
        };
        return {
          cut: heads.filter((h) => h.scrollWidth > h.clientWidth).length,
          lines: [...document.querySelector(".make-becomes tbody tr").cells].map(lines),
        };
      })()`);
    };
    assert.deepEqual(await read(""), { cut: 0, lines: [1, 1, 1] });
    const long = await read("?long");
    assert.equal(long.cut, 0, "a long path wraps");
    assert.equal(long.lines[1], 1, "the name stays whole");
  } finally {
    await c.close();
  }
});

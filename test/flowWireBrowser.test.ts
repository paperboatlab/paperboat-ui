// A flow's wire back goes round under the blocks, never through a name or a type (FlowPreview's static SVG).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("a flow's feedback wire runs through no block name", { skip: NO_CHROMIUM }, async () => {
  const page = await openChromium("flow-wire", { width: 700, height: 500 });
  try {
    await page.navigate(await page.bundle("test/flowWire.page.ts"));
    await page.until(`document.querySelector("svg.fp-svg") !== null`);
    const crossed = await page.ev<string[]>(`(() => {
      const names = [...document.querySelectorAll(".fp-svg-cap, .fp-svg-type")].map((t) => [t.textContent, t.getBBox()]);
      const wires = [...document.querySelectorAll(".fp-svg-wire path:not(.fp-arrow)")];
      const out = new Set();
      for (const w of wires)
        for (let at = 0, end = w.getTotalLength(); at <= end; at += 1) {
          const p = w.getPointAtLength(at);
          for (const [name, b] of names)
            if (p.x > b.x && p.x < b.x + b.width && p.y > b.y + 1 && p.y < b.y + b.height - 1) out.add(name);
        }
      return [...out];
    })()`);
    assert.deepEqual(crossed, []);
  } finally {
    await page.close();
  }
});

// A part as large as its drawing asks (largePart.page.tsx): the board's plate holds its drawing, and a wire starts at
// the port on the pin's pad. `LARGE_PART_SHOTS=<folder>` keeps a picture, light and dark. Skipped where no Chromium is
// installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

test("a board is a part as large as its drawing, with a wire from a pin's port", { skip: NO_CHROMIUM }, async () => {
  const chrome = await openChromium("large-part", { width: 620, height: 380 });
  try {
    const page = await chrome.bundle("test/canvas/largePart.page.tsx", {
      head: "<style>*, *::before, *::after { box-sizing: border-box }</style>",
      body: "margin:0;background:var(--surface-panel)",
      root: "width:100vw;height:100vh",
    });
    await chrome.resize(640, 400);
    await chrome.navigate(page);
    await chrome.until(`document.querySelectorAll(".react-flow__edge-path").length === 2`);
    await chrome.settle();

    const seen = await chrome.ev<{ plate: number[]; inside: boolean; ends: number[] }>(`(() => {
      const plate = document.querySelector('[data-id="board"] .plate').getBoundingClientRect();
      const drawing = document.querySelector('[data-id="board"] .pb-pinout').getBoundingClientRect();
      const pins = [...document.querySelectorAll('[data-id="board"] .pb-pinout-pin')];
      const pad = (name) => pins.find((p) => p.textContent === name).querySelector("rect").getBoundingClientRect();
      // a wire leaves its port's outer edge: half the port's 8px out from the pad's middle
      const ends = [["D9", 0, -4], ["GND", 4, 0]].map(([name, dx, dy], i) => {
        const path = document.querySelectorAll(".react-flow__edge-path")[i];
        const at = path.getPointAtLength(0).matrixTransform(path.getScreenCTM()), r = pad(name);
        return Math.hypot(at.x - (r.x + r.width / 2 + dx), at.y - (r.y + r.height / 2 + dy));
      });
      return {
        plate: [plate.width, plate.height],
        inside: drawing.left > plate.left && drawing.right < plate.right && drawing.top > plate.top && drawing.bottom < plate.bottom,
        ends,
      };
    })()`);
    assert.deepEqual(seen.plate, [384, 224]);
    assert.ok(seen.inside, "the drawing lies inside the plate's border");
    assert.ok(Math.max(...seen.ends) < 1, `${seen.ends}`);

    for (const theme of ["light", "dark"]) {
      await chrome.navigate(theme === "light" ? page : `${page}?dark`);
      await chrome.until(`document.querySelectorAll(".react-flow__edge-path").length === 2`);
      await chrome.settle();
      chrome.save("LARGE_PART_SHOTS", `part-${theme}`, await chrome.shot());
    }
  } finally {
    await chrome.close();
  }
});

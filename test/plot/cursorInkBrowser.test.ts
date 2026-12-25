import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep, type Chromium } from "../browser.ts";

// A Plot2D's cursors A and B in Chromium (cursorInk.page.tsx): a dragged one stands where it was let go, and their ink
// is that of the paper they are drawn on. Skipped where no Chromium is installed.

/** The flags of a plot's cursors as its canvas has them: each one's middle on the page, and its colour. A flag is the
 *  only run of one colour 12 pixels wide in the plot's top row. */
const flags = (c: Chromium, plot: number) =>
  c.ev<{ x: number; y: number; ink: string }[]>(`(() => {
    const canvas = document.querySelector("#plot${plot} canvas"), box = canvas.getBoundingClientRect();
    const over = document.querySelector("#plot${plot} .u-over").getBoundingClientRect();
    const top = Math.round(over.top - box.top) + 1, left = Math.round(over.left - box.left);
    const row = canvas.getContext("2d").getImageData(left + 2, top, Math.round(over.width) - 4, 1).data;
    const colour = (i) => [row[4 * i], row[4 * i + 1], row[4 * i + 2], row[4 * i + 3]].join();
    const found = [];
    for (let i = 0, from = 0; i <= row.length / 4; i++) {
      if (i < row.length / 4 && colour(i) === colour(from)) continue;
      const wide = i - from, [r, g, b, a] = colour(from).split(",").map(Number);
      if (wide >= 10 && wide <= 13 && a === 255) found.push({ x: box.left + left + 2 + from + wide / 2, y: over.top + 3, ink: [r, g, b].join() });
      from = i;
    }
    return found;
  })()`);

const mouse = (c: Chromium, type: string, x: number, y: number) =>
  c.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: type === "mouseMoved" ? "none" : "left",
    buttons: type === "mouseReleased" ? 0 : 1,
    clickCount: 1,
    pointerType: "mouse",
  });

test("cursors A and B: where they are dragged to, in the ink of their paper", { skip: NO_CHROMIUM }, async () => {
  const c = await openChromium("cursor-ink", { width: 620, height: 640 });
  try {
    const url = await c.bundle("test/plot/cursorInk.page.tsx");
    for (const [theme, ink] of [
      ["light", "22,22,22"],
      ["dark", "233,233,228"],
    ]) {
      await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] });
      await c.navigate(url);
      for (const plot of [0, 1]) {
        assert.ok(await c.until(`!!document.querySelector("#plot${plot} .pb-plot2d-btn[title*='cursors']")`));
        await c.ev(`document.querySelector("#plot${plot} .pb-plot2d-btn[title*='cursors']").click()`);
        await sleep(200);
        const [a, b] = await flags(c, plot);
        // a figure with a white paper of its own has the dark ink, in either theme
        assert.equal(a.ink, plot ? "38,38,38" : ink, `${theme}, plot ${plot}`);

        // B dragged in one movement and let go: the flag is there, with no other redraw
        const to = b.x + 90;
        await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: b.x, y: b.y + 40, pointerType: "mouse" });
        await mouse(c, "mousePressed", b.x, b.y + 40);
        await c.send("Input.dispatchMouseEvent", {
          type: "mouseMoved",
          x: to,
          y: b.y + 40,
          button: "left",
          buttons: 1,
          pointerType: "mouse",
        });
        await mouse(c, "mouseReleased", to, b.y + 40);
        await sleep(300);
        const after = await flags(c, plot);
        assert.ok(Math.abs(after[1].x - to) <= 2, `${theme}, plot ${plot}: B at ${after[1].x}, let go at ${to}`);
      }
    }
  } finally {
    await c.close();
  }
});

// Pinout as a page draws it (pinout.page.tsx): names that don't touch and are buttons, and a point on the middle of
// every pin's pad at the drawing's own size. `PINOUT_SHOTS=<folder>` keeps a picture, light and dark. Skipped where no
// Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

const NAMES = `[...document.querySelectorAll("#names .pb-pinout-name")]`;

test("names at pins, and a point at each pin", { skip: NO_CHROMIUM }, async () => {
  const chrome = await openChromium("pinout", { width: 560, height: 760 });
  try {
    const page = await chrome.bundle("test/pinout.page.tsx");
    await chrome.navigate(page);
    await chrome.until(`${NAMES}.length > 0`);

    // every name is inside the drawing, and no two lie on each other
    const lies = await chrome.ev<string[]>(`(() => {
      const box = document.querySelector("#names svg").getBoundingClientRect();
      const texts = ${NAMES}.map((n) => [n.textContent, n.querySelector("text").getBoundingClientRect()]);
      const out = texts.filter(([, r]) => r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5).map(([t]) => t + " outside");
      const meet = (x, y) => x.left < y.right - 0.5 && y.left < x.right - 0.5 && x.top < y.bottom - 0.5 && y.top < x.bottom - 0.5;
      for (const [i, [a, r]] of texts.entries()) for (const [b, s] of texts.slice(i + 1)) if (meet(r, s)) out.push(a + " on " + b);
      return out;
    })()`);
    assert.deepEqual(lies, []);
    const said = await chrome.ev<string>(`document.querySelector("#names svg").getAttribute("aria-label")`);
    assert.match(said, /^Rover Mk2\. Pin D2: Wheel D2\./);
    // the long one is cut where it is written turned, and said whole
    const long = await chrome.ev<[string, string]>(
      `(() => { const n = ${NAMES}.find((n) => n.getAttribute("aria-label")); return [n.querySelector("text").textContent, n.getAttribute("aria-label")]; })()`,
    );
    assert.equal(long[1], "The arm's lower joint, left side");
    assert.match(long[0], /…$/);

    // a press on a name, Enter on it and a press on its pin each say whose it is, and mark it
    const [x, y] = await chrome.middle(
      `${NAMES}.find((n) => n.textContent === "Distance sensor").querySelector("text")`,
    );
    await chrome.click(x, y);
    await chrome.ev(`${NAMES}.find((n) => n.textContent === "Encoder").focus()`);
    await chrome.key("Enter");
    const [px, py] = await chrome.middle(`document.querySelectorAll("#names .pb-pinout-pin.used rect")[0]`);
    await chrome.click(px, py);
    assert.deepEqual(await chrome.ev(`window.pressed`), ["distance", "both", "D2"]);
    assert.deepEqual(
      await chrome.ev(`[...document.querySelectorAll("#names .picked")].map((e) => e.getAttribute("class"))`),
      ["pb-pinout-pin used picked", "pb-pinout-name picked"],
    );
    // without onPick they are words, not buttons
    assert.equal(await chrome.ev(`document.querySelectorAll("#quiet [role=button], #quiet [tabindex]").length`), 0);

    // a point on the middle of every pad, at the drawing's own size
    const points = await chrome.ev<{ size: number[]; off: number[]; names: string[] }>(`(() => {
      const svg = document.querySelector("#points svg"), r = svg.getBoundingClientRect();
      const pads = [...svg.querySelectorAll(".pb-pinout-pin rect")].map((e) => e.getBoundingClientRect());
      const dots = [...document.querySelectorAll("#points [data-point]")];
      return {
        size: [r.width, r.height],
        off: dots.map((d, i) => { const at = d.parentElement.getBoundingClientRect(), p = pads[i];
          return Math.hypot(at.x - (p.x + p.width / 2), at.y - (p.y + p.height / 2)); }),
        names: dots.map((d) => d.dataset.point),
      };
    })()`);
    assert.deepEqual(points.size, [322, 202]);
    assert.equal(points.off.length, 17);
    assert.ok(Math.max(...points.off) < 0.1, `${Math.max(...points.off)}`);
    assert.deepEqual(points.names.slice(0, 2), ["D1 top 0", "D2 top 0"]);
    assert.deepEqual(points.names.slice(-2), ["5V right 0", "GND right 0"]);

    for (const theme of ["light", "dark"]) {
      await chrome.navigate(theme === "light" ? page : `${page}?dark`);
      await chrome.until(`${NAMES}.length > 0`);
      chrome.save("PINOUT_SHOTS", `drawing-${theme}`, await chrome.shot());
    }
  } finally {
    await chrome.close();
  }
});

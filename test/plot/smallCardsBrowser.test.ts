// A Board's small card (smallCards.page.tsx), in Chromium: its caption gives its room to the name first, and what a
// control says before a run can be read in both themes. CARD_SHOTS=<dir> saves the page. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

/** The contrast of each control's words with what is under them. */
const CONTRAST = `(() => {
  const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const over = (colour, under) => {
    for (const c of [under, colour]) { pen.fillStyle = c; pen.fillRect(0, 0, 1, 1); }
    return "rgb(" + [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3).join() + ")";
  };
  const light = (rgb) => rgb.match(/\\d+/g).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  return Object.fromEntries([...document.querySelectorAll(".speaker-face button, .hold, .choice-options button")].map((e) => {
    let under = "rgb(255,255,255)";
    const up = [];
    for (let at = e; at; at = at.parentElement) up.unshift(getComputedStyle(at).backgroundColor);
    for (const c of up) under = over(c, under);
    const [a, b] = [light(over(getComputedStyle(e).color, under)), light(under)].sort((x, y) => y - x);
    return [e.textContent.trim(), (a + 0.05) / (b + 0.05)];
  }));
})()`;
/** Each caption: which of its parts are there, and which are cut. */
const CAPTIONS = `Object.fromEntries([...document.querySelectorAll("[id] > .instrument > figcaption")].map((c) => {
  const part = (s) => {
    const e = c.querySelector(s);
    if (!e || getComputedStyle(e).visibility === "hidden") return "none";
    const words = document.createRange();
    words.selectNodeContents(e);
    return words.getBoundingClientRect().right > e.getBoundingClientRect().right + 0.01 ? "cut" : "whole";
  };
  return [c.closest("[id]").id, [part("b"), part(".detail > span"), part("output")].join(" ")];
}))`;

test("a small card's caption names it first, and a control before a run can be read", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const c = await openChromium("small-cards", { width: 640, height: 640 });
  try {
    const url = await c.bundle("test/plot/smallCards.page.tsx", { head: `<meta charset="utf-8">` });
    for (const theme of ["light", "dark"]) {
      await c.navigate(`${url}?theme=${theme}`);
      assert.ok(await c.until(`document.querySelectorAll(".instrument").length === 9`), "nine cards");
      await c.ev(`document.fonts.ready.then(() => 0)`);
      await c.settle();
      c.save("CARD_SHOTS", `small-cards-${theme}`, await c.shot());
      const seen = await c.ev<Record<string, number>>(CONTRAST);
      assert.deepEqual(Object.keys(seen).length, 4, Object.keys(seen).join(", "));
      for (const [words, contrast] of Object.entries(seen))
        assert.ok(contrast >= 4.5, `${theme}: "${words}" has a contrast of ${contrast.toFixed(1)}`);
    }
    const captions = await c.ev<Record<string, string>>(CAPTIONS);
    assert.equal(captions.whole, "whole whole none");
    assert.equal(captions["part of its source"], "whole cut none");
    assert.equal(captions["no source"], "whole none none", "no source of a letter or two");
    assert.equal(captions["too long"], "cut none none");
    assert.equal(captions.matrix, "whole none cut", "a Display's value is on its screen");
    assert.equal(captions.graph, "cut none whole", "a Graph's value is said nowhere else");
  } finally {
    await c.close();
  }
});

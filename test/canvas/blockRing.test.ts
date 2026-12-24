// A block reached with Tab has one focus ring, in Chromium (blockRing.page.tsx), with either of React Flow's stylesheets:
// style.css (Articula) takes the browser's ring off the box about a block, base.css (Simplicial) leaves it.
// Skipped where no Chromium is installed (CHROME names one).
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

const css = (name: string) =>
  fs.readFileSync(createRequire(import.meta.url).resolve(`@xyflow/react/dist/${name}.css`), "utf8");

test("a block reached with Tab has one ring, round its face, with React Flow's style.css and its base.css", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("block-ring", { width: 700, height: 500 });
  try {
    const url = await chrome.bundle("test/canvas/blockRing.page.tsx");
    for (const name of ["style", "base"]) {
      await chrome.navigate(url);
      await chrome.ev(
        `document.head.prepend(Object.assign(document.createElement("style"), { textContent: ${JSON.stringify(css(name))} }))`,
      );
      assert.ok(await chrome.until(`!!document.querySelector(".react-flow__node .plate")`), "waited for the block");
      const NODE = `document.querySelector(".react-flow__node")`;
      for (let i = 0; i < 5 && !(await chrome.ev(`document.activeElement === ${NODE}`)); i++) await chrome.key("Tab");
      const rings = await chrome.ev(`(() => {
        const node = ${NODE}, ring = (e) => { const s = getComputedStyle(e); return s.outlineStyle === "none" ? "none" : s.outlineStyle + " " + s.outlineWidth; };
        return { focused: document.activeElement === node && node.matches(":focus-visible"), box: ring(node), face: ring(node.firstElementChild) };
      })()`);
      assert.deepEqual(rings, { focused: true, box: "none", face: "solid 2px" }, `with ${name}.css`);
    }
  } finally {
    await chrome.close();
  }
});

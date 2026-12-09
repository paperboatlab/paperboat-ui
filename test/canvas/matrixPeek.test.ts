// A matrix caption's values float over the canvas on hover (matrixPeek.page.tsx): over the blocks after it in React
// Flow's order and the wires, though each node is its own stacking context. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a matrix caption's hover is drawn over the blocks and wires after it", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("matrix-peek", { width: 1000, height: 700 });
  const { send, ev } = chrome;
  try {
    const url = await chrome.bundle("test/canvas/matrixPeek.page.tsx");
    await chrome.navigate(url);
    const val = `document.querySelector('.react-flow__node[data-id="a"] .plate-val')`;
    for (let i = 0; i < 50 && !(await ev<boolean>(`!!${val}`)); i++) await sleep(100);
    assert.equal(await ev<string>(`${val}.firstChild.textContent`), "[20×30]");
    const [x, y] = await ev<[number, number]>(
      `(() => { const r = ${val}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
    );
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await sleep(200);
    // what is on top across the hover: it takes no pointer, so ask with it taking one, at points over what follows it
    const top = await ev<{ cells: number; over: string[]; covers: string[] }>(`(() => {
      const p = document.querySelector('.react-flow__node[data-id="a"] .plate-peek'), r = p.getBoundingClientRect();
      p.style.pointerEvents = "auto";
      const under = (sel) => [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((b) => b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom);
      const hidden = [];
      for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
        const x = r.left + (r.width * i) / 12, y = r.top + (r.height * j) / 12;
        if (!document.elementFromPoint(x, y)?.closest(".plate-peek")) hidden.push(document.elementFromPoint(x, y)?.className?.baseVal ?? document.elementFromPoint(x, y)?.className);
      }
      p.style.pointerEvents = "";
      return { cells: p.children.length, over: hidden, covers: [under('.react-flow__node:not([data-id="a"])').length + " blocks", under(".react-flow__edge").length + " wires"] };
    })()`);
    assert.equal(top.cells, 64, "8×8: 7 rows and columns of values, then ⋮ and …");
    assert.deepEqual(top.covers, ["3 blocks", "1 wires"], "the hover lies over blocks after it and a wire");
    assert.deepEqual(top.over, [], "nothing after it is drawn over it");
  } finally {
    await chrome.close();
  }
});

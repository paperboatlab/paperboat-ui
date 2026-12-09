import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "./browser.ts";
import { keySize, maxSize, resolveSize, SPLIT_SNAP, SPLIT_STEP, SPLIT_STEP_BIG } from "../src/layout/splitModel.ts";

const L = { min: 200, otherMin: 240, total: 1000 }; // Julix: plots at least 200, the editor at least 240

test("a drag is kept between the pane's minimum and the other pane's room", () => {
  assert.deepEqual(resolveSize(420, L), { size: 420, hidden: false });
  assert.deepEqual(resolveSize(900, L), { size: 760, hidden: false }); // the editor keeps its 240
  assert.deepEqual(resolveSize(190, L), { size: 200, hidden: false }); // just under: it stops at its minimum
  assert.equal(maxSize({ ...L, max: 600 }), 600);
});

test("dragged well past its minimum, the pane hides (its slim bar); without a hide it stops", () => {
  assert.deepEqual(resolveSize(200 - SPLIT_SNAP - 1, L), { size: 200, hidden: true });
  assert.deepEqual(resolveSize(10, L, false), { size: 200, hidden: false });
});

test("keys step (Shift further), Home and End go to the limits, the arrow toward the pane grows it", () => {
  assert.equal(keySize("ArrowLeft", false, 400, L, "ArrowLeft"), 400 + SPLIT_STEP); // the end pane of a row grows leftwards
  assert.equal(keySize("ArrowRight", true, 400, L, "ArrowLeft"), 400 - SPLIT_STEP_BIG);
  assert.equal(keySize("Home", false, 400, L, "ArrowLeft"), 200);
  assert.equal(keySize("End", false, 400, L, "ArrowLeft"), 760);
  assert.equal(keySize("a", false, 400, L, "ArrowLeft"), undefined);
});

// In Chromium (split.page.tsx): a right Panel in a Split's sized pane hides and shows on one slide with its pane, every
// frame inside it: not a pane that snaps to 38 px (the editor jumping wide) while the panel slides out past it over
// whatever is beside, nor one that snaps open, the panel growing into a gap (Julix's Figure panel). Skipped where no
// Chromium is installed (CHROME names one).
test("a side Panel in a Split slides with its pane as it hides and shows", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("split", { width: 1200, height: 600 });
  const { ev } = chrome;
  try {
    const url = await chrome.bundle("test/split.page.tsx", {
      head: "<style>*, *::before, *::after { box-sizing: border-box; }</style>",
    });
    await chrome.navigate(url);
    for (let i = 0; i < 50 && !(await ev<number>('document.querySelectorAll(".figp").length')); i++) await sleep(100);
    await sleep(300);
    // press the key, then every frame for 700 ms (the slide is 560): the pane's and the panel's widths and right edges
    const slide = (key: string) =>
      ev<{ pane: number; panel: number; paneRight: number; panelRight: number }[]>(`new Promise((done) => {
      const pane = document.querySelector(".split > .split-pane:last-child"), panel = document.querySelector(".figp"), frames = [], t0 = performance.now();
      document.querySelector("${key}").click();
      const tick = () => {
        const a = pane.getBoundingClientRect(), b = panel.getBoundingClientRect();
        frames.push({ pane: a.width, panel: b.width, paneRight: a.right, panelRight: b.right });
        if (performance.now() - t0 < 700) requestAnimationFrame(tick); else done(frames);
      };
      requestAnimationFrame(tick);
    })`);
    for (const [what, key, from, to] of [
      ["hide", ".figp .hide-key", 400, 38],
      ["show", ".figp .panel-slim", 38, 400],
    ] as const) {
      const frames = await slide(key);
      const at = `${what}: ${JSON.stringify(frames.map((f) => [Math.round(f.pane), Math.round(f.panel)]))}`;
      for (const f of frames) {
        assert.ok(Math.abs(f.pane - f.panel) <= 1, `the pane as wide as its panel, every frame: ${at}`);
        assert.ok(f.panelRight <= f.paneRight + 1, `the panel inside its pane: ${at}`);
      }
      assert.ok(
        frames.some((f) => f.pane > 38 + 10 && f.pane < 400 - 10),
        `it slides, not snaps: ${at}`,
      );
      assert.ok(
        Math.abs(frames.at(-1)!.pane - to) <= 1 && Math.abs(frames[0].pane - from) <= 40,
        `${from} to ${to}: ${at}`,
      );
      await sleep(300);
    }
  } finally {
    await chrome.close();
  }
});

// Many blocks measured together, in Chromium (manyBlocks.page.tsx): a change of all of them is a few updates of React
// Flow's store, not some for each block (200 blocks took 15 s to open, simplicial#758), and every frame painted has
// each wire on its ports. The updates are counted, never timed, so it holds on a busy computer.
// Skipped where no Chromium is installed (CHROME names one).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

const BLOCKS = 40;
const WIRES = 39 + 30; // each block fed by the one before it and the one ten before it
/** The most updates one change of every block may take. With each block asking alone it is over 40. */
const FEW = 15;

test("40 wired blocks changed at once: a few updates of the store, and no frame with a wire off its port", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("many-blocks", { width: 2000, height: 1150 });
  const { ev } = chrome;
  type Seen = { updates: number; frames: { blocks: number; wires: number; off: number }[] };
  /** Does it, and gives what was seen from then until the store has been still for ten frames. */
  const change = async (what: string) => {
    await ev(`(seen.updates = 0, seen.frames = [], void window.flow.${what})`);
    return ev<Seen>(`new Promise((done) => {
      let last = -1, still = 0;
      const next = () => {
        still = seen.updates === last ? still + 1 : 0;
        last = seen.updates;
        if (still >= 10 && last > 0) done({ updates: seen.updates, frames: seen.frames });
        else requestAnimationFrame(next);
      };
      requestAnimationFrame(next);
    })`);
  };
  try {
    await chrome.navigate(await chrome.bundle("test/canvas/manyBlocks.page.tsx"));
    assert.ok(await chrome.until("!!window.flow"), "waited for the page");
    for (const kind of ["plates", "cards"]) {
      await ev("window.flow.close()");
      for (const what of [
        `open(${BLOCKS}, ${kind === "cards"})`,
        "keep()",
        "turn()",
        "flip()",
        "grow()",
        "sides()",
        "undo()",
        "unfold()",
        "unfold()",
        "rename()",
        "undo()",
      ]) {
        const seen = await change(what);
        assert.ok(seen.updates <= FEW, `${kind}, ${what}: ${seen.updates} updates of the store for ${BLOCKS} blocks`);
        const shown = seen.frames.filter((f) => f.blocks > 0);
        assert.ok(shown.length > 0, `${kind}, ${what}: no frame was seen`);
        for (const [i, f] of shown.entries())
          assert.deepEqual(
            { ...f, off: f.off <= 1 },
            { blocks: BLOCKS, wires: WIRES, off: true },
            `${kind}, ${what}: frame ${i} of ${shown.length} has a wire's end ${f.off} px from its port`,
          );
      }
    }
  } finally {
    await chrome.close();
  }
});

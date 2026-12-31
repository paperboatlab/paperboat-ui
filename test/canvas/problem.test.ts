// A block that can't run as it is says why (problem.page.tsx): the sentence under a plate's name and under a card's
// head, in the block's width, and the outline red. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type Seen = { id: string; said: string | null; width: number; sentence: number; red: boolean; described: string };
const LOOK = `[...document.querySelectorAll(".react-flow__node")].map((n) => {
  const block = n.querySelector(".plate, .block"), said = n.querySelector(".plate-problem, .block-problem");
  const probe = document.createElement("i");
  probe.style.color = "var(--danger)";
  n.append(probe);
  const red = getComputedStyle(block).borderTopColor === getComputedStyle(probe).color;
  probe.remove();
  const described = block.getAttribute("aria-describedby");
  return {
    id: n.dataset.id,
    said: said?.textContent ?? null,
    width: Math.round(block.getBoundingClientRect().width),
    sentence: Math.round(said?.getBoundingClientRect().width ?? 0),
    red,
    described: described ? document.getElementById(described)?.textContent ?? "" : "",
  };
})`;

test("a block with a problem says it, is outlined red and is no wider for it", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("problem", { width: 700, height: 460 });
  try {
    await chrome.navigate(await chrome.bundle("test/canvas/problem.page.tsx"));
    for (let i = 0; i < 50 && !(await chrome.ev<boolean>(`!!document.querySelector(".block-problem")`)); i++)
      await sleep(100);
    await chrome.ev(`document.fonts.ready.then(() => 0)`);
    const seen = await chrome.ev<Seen[]>(LOOK);
    const of = (id: string) => seen.find((s) => s.id === id)!;
    const said = "D9 is already used by a motor with a rather long name";
    for (const [bad, fine] of [
      ["bad-plate", "plate"],
      ["bad-card", "card"],
    ]) {
      assert.equal(of(bad).said, said);
      assert.equal(of(fine).said, null);
      assert.deepEqual([of(bad).red, of(fine).red], [true, false], `${bad}: outlined red, and ${fine} not`);
      assert.equal(of(bad).width, of(fine).width, `${bad}: the sentence doesn't widen it`);
      assert.ok(of(bad).sentence <= 176, `${bad}: it wraps, ${of(bad).sentence} px wide`);
    }
    assert.equal(of("bad-plate").described, said, "a reader hears it on the plate");
  } finally {
    await chrome.close();
  }
});

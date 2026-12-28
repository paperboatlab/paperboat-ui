// NotchWell in the open notch (notchWell.page.tsx): one line with the run's keys, no taller than the notch without it,
// its dot and its line by state, and its name's key.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

type Box = { left: number; top: number; width: number; height: number };
type Look = {
  content: Box;
  well: Box;
  run: Box;
  chip: Box;
  thing: Box;
  key: Box;
  dot: { background: string; border: string; animation: string; shadow: string };
  line: Box | null;
  name: string;
};

test("a board's well is one line with the run's keys, and says how the board stands", {
  skip: NO_CHROMIUM,
}, async () => {
  const page = await openChromium("notch-well", { width: 900, height: 320 });
  try {
    await page.resize(900, 320);
    const url = await page.bundle("test/notchWell.page.tsx");
    const open = async (query: string) => {
      await page.navigate(`${url}?${query}`);
      await page.until(`document.querySelector(".notch[data-open] .notch-chip") !== null`);
      await page.settle();
    };
    const look = () =>
      page.ev<Look>(`(() => {
        const box = (e) => e && e.getBoundingClientRect().toJSON();
        const at = (s) => document.querySelector(".notch-content " + s);
        const dot = getComputedStyle(at(".pb-notch-well-dot"));
        return {
          content: box(document.querySelector(".notch-content")),
          well: box(at(".pb-notch-well")),
          run: box(at(".key.primary")),
          chip: box(at(".notch-chip")),
          thing: box(at(".pb-notch-well-thing")),
          key: box(at(".pb-notch-well > .key")),
          dot: { background: dot.backgroundColor, border: dot.borderTopWidth, animation: dot.animationName, shadow: dot.boxShadow },
          line: box(at(".pb-notch-well-line > i")),
          name: getComputedStyle(at(".pb-notch-well-name")).display,
        };
      })()`);
    const mid = (b: Box) => b.top + b.height / 2;

    await open("");
    const plain = await page.ev<number>(`document.querySelector(".notch-content").offsetHeight`);
    for (const theme of ["light", "dark"]) {
      const seen: Partial<Record<string, Look>> = {};
      for (const state of ["ready", "away", "busy", "holds"]) {
        await open(`well=${state}&theme=${theme}`);
        const l = (seen[state] = await look());
        page.save("NOTCH_WELL_SHOTS", `${theme}-${state}`, await page.shot());
        assert.equal(await page.ev(`document.querySelector(".notch-content").offsetHeight`), plain, "no taller");
        assert.equal(l.well.height, 30);
        for (const b of [l.run, l.chip, l.thing, l.key]) assert.ok(Math.abs(mid(b) - mid(l.well)) < 1, "one line");
        assert.ok(l.key.left + l.key.width <= l.well.left + l.well.width, "the key is in the well");
      }
      assert.equal(seen.ready!.dot.animation, "none");
      assert.equal(seen.away!.dot.background, "rgba(0, 0, 0, 0)", "hollow");
      assert.notEqual(seen.away!.dot.border, "0px");
      assert.equal(seen.busy!.dot.animation, "pb-notch-well-beat");
      assert.notEqual(seen.busy!.dot.background, seen.ready!.dot.background);
      assert.notEqual(seen.holds!.dot.shadow, "none");
      // the line: half of its way, inside the well's foot
      const { line, well } = seen.busy!;
      assert.ok(Math.abs(line!.width - (well.width - 28) / 2) < 2, `${line!.width} of ${well.width}`);
      assert.ok(line!.top + line!.height <= well.top + well.height);
      assert.equal(seen.ready!.line, null);
    }

    // the name opens what it names
    await open("well=ready");
    const { thing } = await look();
    await page.click(thing.left + thing.width / 2, thing.top + thing.height / 2);
    await page.until(`document.querySelector("#opened").textContent === "1"`);

    // a narrow room: the app's drop takes the name away, the drawing stays
    await open("well=ready&width=380");
    assert.equal((await look()).name, "none");
    page.save("NOTCH_WELL_SHOTS", "narrow", await page.shot());
  } finally {
    await page.close();
  }
});

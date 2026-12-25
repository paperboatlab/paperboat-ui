import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, type Chromium } from "../browser.ts";

// The marks beside the lines in Chromium (lintMarks.page.tsx): a square for a note, a triangle for a warning and a
// dot for a mistake, in light and dark, each read out by a screen reader. Skipped where no Chromium is installed.

type Mark = { kind: string; content: string; size: string; fill: string; shape: string; fromRow: number };

/** Each mark of the linted editor as it is drawn; `fromRow` is how far its middle is from its line's first row's. */
const marks = (c: Chromium) =>
  c.ev<Mark[]>(`Array.from(document.querySelectorAll("#linted .cm-gutter-lint .cm-lint-marker"), (m) => {
    const s = getComputedStyle(m), box = m.getBoundingClientRect(), row = parseFloat(getComputedStyle(m.parentElement).lineHeight);
    const lines = Array.from(document.querySelectorAll("#linted .cm-line"), (l) => l.getBoundingClientRect().top);
    const middle = box.top + box.height / 2;
    return { kind: m.className.split("cm-lint-marker-")[1], content: s.content, size: box.width + "x" + box.height,
      fill: s.backgroundColor, shape: s.clipPath !== "none" ? "triangle" : s.borderRadius === "50%" ? "dot" : "square",
      fromRow: Math.min(...lines.map((top) => Math.abs(top + row / 2 - middle))) };
  })`);

/** What a screen reader is given as images, and every name it is given. */
async function read(c: Chromium) {
  const { nodes } = await c.send("Accessibility.getFullAXTree");
  const shown = (nodes as { ignored: boolean; role?: { value: string }; name?: { value: string } }[]).filter(
    (n) => !n.ignored,
  );
  return {
    images: shown.filter((n) => n.role?.value === "image").map((n) => n.name?.value),
    names: shown.map((n) => n.name?.value),
  };
}

const WORDS = [
  "note: gain is read once (line 1)",
  "warning: spare is not used (line 2)",
  "error: u is not defined (line 3)",
];

test("the marks beside the lines: their shapes, their colours and their words", { skip: NO_CHROMIUM }, async () => {
  const c = await openChromium("lint-marks", { width: 460, height: 520 });
  try {
    const url = await c.bundle("test/editor/lintMarks.page.tsx", { body: "margin:0;background:var(--surface-panel)" });
    for (const [theme, ink, grey, danger] of [
      ["light", "rgb(38, 38, 38)", "rgb(110, 110, 110)", "rgb(217, 45, 32)"],
      ["dark", "rgb(209, 209, 209)", "rgb(137, 137, 137)", "rgb(255, 92, 77)"],
    ]) {
      await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: theme }] });
      await c.navigate(url);
      assert.ok(await c.until(`document.querySelectorAll("#linted .cm-lint-marker[aria-label]").length === 3`));

      const drawn = await marks(c);
      assert.deepEqual(
        drawn.map(({ fromRow, ...m }) => m),
        [
          { kind: "info", content: "normal", size: "8x8", fill: grey, shape: "square" },
          { kind: "warning", content: "normal", size: "8x8", fill: ink, shape: "triangle" },
          { kind: "error", content: "normal", size: "8x8", fill: danger, shape: "dot" },
        ],
        theme,
      );
      // beside the first row of its line, the wrapped one's too
      for (const m of drawn) assert.ok(m.fromRow <= 1, `${theme} ${m.kind}: ${m.fromRow} px off its row`);

      const heard = await read(c);
      assert.deepEqual(heard.images, WORDS, theme);
      assert.ok(!heard.names.includes("4"), "the line numbers stay hidden");
    }

    // nothing to mark in a language without lint, and no column for it
    assert.equal(await c.ev(`document.querySelectorAll("#plain .cm-gutter-lint").length`), 0);
    assert.equal(await c.ev(`document.querySelector("#plain .cm-gutters").getAttribute("aria-hidden")`), "true");

    // the lint turned off: the column goes and the gutters are hidden again
    await c.ev("window.settings(false)");
    assert.ok(await c.until(`!document.querySelector("#linted .cm-gutter-lint")`));
    assert.equal(await c.ev(`document.querySelector("#linted .cm-gutters").getAttribute("aria-hidden")`), "true");
    assert.deepEqual((await read(c)).images, []);
    await c.ev("window.settings(true)");
    assert.ok(await c.until(`document.querySelectorAll("#linted .cm-lint-marker[aria-label]").length === 3`));
    assert.deepEqual((await read(c)).images, WORDS);
  } finally {
    await c.close();
  }
});

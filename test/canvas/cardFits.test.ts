// A card shows whole what it says (cardFits.page.tsx): its lists are as wide as what is picked, and its faint sign
// stands between its port names, not under them; a matrix's or a text's field has all its row beside its name,
// and a matrix that a variable gives is said by its shape. Measured in a browser; skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

type Seen = {
  id: string;
  under: string[];
  cut: string[];
  card: number;
  dots: number[];
  faint: string;
  tall: number;
  fields: Field[];
};
type Field = { name: string; gap: number; end: number; whole: boolean; cut: string };
const LOOK = `[...document.querySelectorAll(".block")].map((b) => {
  const box = (e) => e.getBoundingClientRect(), c = box(b);
  const words = (e) => { const r = document.createRange(); r.selectNodeContents(e); return box(r); };
  const sign = b.querySelector(".port-rows > .glyph text, .port-rows > .card-drawing svg");
  const meet = (x, y) => x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
  return {
    id: b.closest(".react-flow__node").dataset.id,
    under: sign ? [...b.querySelectorAll(".port")].filter((p) => [...p.childNodes].some((n) => n.nodeType === 3 && meet(words(n), box(sign)))).map((p) => p.dataset.port) : [],
    cut: [...b.querySelectorAll(".select-value")].filter((v) => v.scrollWidth > v.clientWidth).map((v) => v.textContent),
    card: Math.round(c.width),
    fields: [...b.querySelectorAll(".param-row")].map((r) => {
      const [name, well] = [r.querySelector("label"), r.querySelector("input, button")];
      return {
        name: name.textContent, gap: Math.round(box(well).left - box(name).right), end: Math.round(c.right - box(well).right),
        whole: well.scrollWidth <= well.clientWidth, cut: getComputedStyle(well).textOverflow,
      };
    }),
    faint: getComputedStyle(b.querySelector(".port-rows > :is(.glyph, .card-drawing)") ?? b).opacity,
    tall: Math.round(b.querySelector(".card-drawing svg")?.getBoundingClientRect().height ?? 0),
    dots: [...new Set([...b.querySelectorAll(".react-flow__handle")].map((h) => box(h)).map((h) => Math.round(Math.min(Math.abs(h.left + h.width / 2 - c.left), Math.abs(h.left + h.width / 2 - c.right)))))],
  };
})`;

test("a card's list shows the picked choice whole, and its sign stands clear of its port names", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("card-fits", { width: 860, height: 700 });
  try {
    await chrome.navigate(await chrome.bundle("test/canvas/cardFits.page.tsx"));
    assert.ok(await chrome.until(`document.querySelectorAll(".block").length === 9`));
    await chrome.ev(`document.fonts.ready.then(() => 0)`);
    const seen = await chrome.ev<Seen[]>(LOOK);
    const of = (id: string) => seen.find((s) => s.id === id)!;
    for (const s of seen) {
      assert.deepEqual(s.under, [], `${s.id}: port names over its sign`);
      assert.deepEqual(s.dots, seen[0].dots, `${s.id}: its dots stay on its edges`);
      assert.ok(s.dots.length === 1 && s.dots[0] < 6, `${s.id}: dots ${s.dots} px from an edge`);
      if (s.id !== "A long list") assert.deepEqual(s.cut, [], `${s.id}: choices cut`);
    }
    assert.equal(of("Delay").card, 176, "a card with room keeps its width");
    assert.deepEqual(
      [of("Signal → Step").faint, of("Delay").faint],
      ["0.3", "0.3"],
      "a drawing is as faint as letters",
    );
    assert.equal(of("Signal → Step").tall, 38);
    const fields = of("LQR").fields;
    assert.deepEqual(
      fields.map((f) => f.name),
      ["A", "Q", "R", "long"],
    );
    for (const f of fields) {
      assert.deepEqual([f.gap, f.end], [8, 9], `${f.name}: its field runs from its name to the card's edge`);
      assert.deepEqual([f.whole, f.cut], [f.name !== "long", "ellipsis"], `${f.name}: whole, or cut with …`);
    }
    assert.deepEqual(
      await chrome.ev(
        `[...document.querySelectorAll('[data-id="Bound"] .param-field > em')].map((e) => [e.textContent, e.title.split("\\n")[0]])`,
      ),
      [
        ["[4×4]", "1  0.009995  0  0"],
        ["0.1", ""],
        ["1 2", ""],
      ],
      "a matrix that a variable gives: its shape, its values on hover",
    );
    assert.equal(of("Bound").card, 176, "however large the matrix, the card keeps its width");
    assert.ok(of("A long list").card < 300, "a very long choice is still cut");
  } finally {
    await chrome.close();
  }
});

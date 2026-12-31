// A plate holds what it shows (plateFits.page.tsx): signs, an icon's words, a key's name and the ports' names stay
// inside it and apart, and a long value doesn't lie over the blocks beside it. The widths are worked out from the
// letters (fit.ts), so a browser measures them here. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fitText, keyCap, portName } from "../../src/canvas/fit.ts";
import { rotateIcon } from "../../src/canvas/geometry.ts";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a text takes a smaller size before it is cut", () => {
  assert.deepEqual(fitText("now", 50, 17), { text: "now", size: 17 });
  assert.deepEqual(fitText("deadband", 50, 17), { text: "deadband", size: 10 });
  assert.deepEqual(fitText("a very long sign", 50, 17), { text: "a very…", size: 10 });
  assert.deepEqual(fitText("s² + 2s + 1", 112, 13), { text: "s² + 2s + 1", size: 13 });
  assert.deepEqual(fitText("s⁴ + 2s³ + 3s² + 4s + 5", 118, 13), { text: "s⁴+2s³+3s²+4s+5", size: 13 });
});

test("a key's code reads as its cap, a port's name whole up to eight letters", () => {
  assert.deepEqual(["KeyW", "Digit4", "Numpad4", "ArrowUp", "ShiftRight", "Space", "F5", "w"].map(keyCap), [
    "W",
    "4",
    "Num4",
    "↑",
    "RShift",
    "Space",
    "F5",
    "w",
  ]);
  assert.deepEqual(["in_min", "velocity", "a_very_long_name"].map(portName), ["in_min", "velocity", "a_very_…"]);
});

type Seen = {
  id: string;
  out: string[];
  over: string[];
  words: string[];
  cap: number;
  width: number;
  value: string | null;
};
const LOOK = `[...document.querySelectorAll(".compact-block")].map((b) => {
  const box = (e) => e.getBoundingClientRect(), plate = b.querySelector(".plate"), p = box(plate);
  const texts = [...plate.querySelectorAll("text, .plate-sign")].filter((t) => t.textContent);
  const art = [...plate.querySelectorAll("svg :is(polyline, rect), svg text")];
  const names = [...plate.querySelectorAll(".plate-sign")].filter((n) => n.textContent.length > 1);
  const meet = (x, y) => x.left < y.right - 0.5 && y.left < x.right - 0.5 && x.top < y.bottom - 0.5 && y.top < x.bottom - 0.5;
  return {
    id: b.closest(".react-flow__node").dataset.id,
    out: texts.filter((t) => [plate, t.closest("svg") ?? plate].some((e) => box(t).left < box(e).left || box(t).right > box(e).right)).map((t) => t.textContent),
    over: names.flatMap((n) => art.filter((a) => meet(box(n), box(a))).map((a) => n.textContent + " over " + a.tagName)),
    words: texts.map((t) => t.textContent),
    cap: Math.round(box(b.querySelector(".plate-cap")).width),
    width: Math.round(p.width),
    value: b.querySelector(".plate-val")?.title ?? null,
  };
})`;

test("a turned part still says its names", () => {
  const ports = [{ id: "D9", class: "In", side: "left" as const, at: 50 }];
  assert.equal(rotateIcon({ g: [], names: true, ports }, { rotation: 180 }).names, true);
  assert.equal(rotateIcon({ g: [], ports }, { rotation: 180 }).names, undefined);
});

test("nothing a plate shows leaves it, and its caption is never wider than a card", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("plate-fits", { width: 1100, height: 600 });
  try {
    await chrome.navigate(await chrome.bundle("test/canvas/plateFits.page.tsx"));
    for (let i = 0; i < 50 && !(await chrome.ev<boolean>(`document.querySelectorAll(".plate").length > 15`)); i++)
      await sleep(100);
    await chrome.ev(`document.fonts.ready.then(() => 0)`);
    const seen = await chrome.ev<Seen[]>(LOOK);
    assert.equal(seen.length, 16);
    for (const s of seen) {
      assert.deepEqual(s.out, [], `${s.id}: texts that leave the plate`);
      assert.deepEqual(s.over, [], `${s.id}: names over its drawing`);
      assert.ok(s.cap <= 176, `${s.id}: its caption is ${s.cap} px wide`);
    }
    const of = (id: string) => seen.find((s) => s.id === id)!;
    assert.deepEqual(of("Key").words, ["←"]);
    assert.deepEqual(of("Map").words, ["u", "in_min", "in_max", "out_min", "out_max"], "names whole, told apart");
    assert.equal(of("Map").width - of("Now").width, 56, "wider by its names alone");
    assert.equal(of("Sum").width, of("Now").width, "signs need no room");
    assert.deepEqual(of("Sum").words, ["+", "+", "−", "+", "−"]);
    assert.equal(of("Replace").value, "a long text to find→another", "the value whole on hover");
    assert.equal(of("Replace none").value, null, "nothing to say, nothing said");
    const names = ["D9", "D10", "angle", "load", "A0", "A1", "current", "speed"];
    assert.deepEqual(of("Part").words, names, "a part's ports say their names");
    assert.equal(of("Part").width, 194, "three cells hold them");
    assert.ok(of("Narrow part").width > 66, "a plate too narrow for its names grows");
  } finally {
    await chrome.close();
  }
});

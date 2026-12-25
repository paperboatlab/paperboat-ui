// A constant's value on its plate (plateValue.ts): what is drawn, what its caption still says, and in a browser that
// it stays inside the plate (plateValue.page.tsx). The browser part is skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { plateReading, plateValue, shortNumber } from "../../src/canvas/plateValue.ts";
import { inForm, type Side } from "../../src/canvas/ports.ts";
import type { BlockDef, ParamDef, ParamValue } from "../../src/canvas/types.ts";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

const param = (type: string, value: unknown = "") => ({ id: "value", type, default: value }) as ParamDef;
/** What the plate draws, then what the caption adds. */
const drawn = (type: string, value: ParamValue | undefined, unset?: unknown) => {
  const v = plateValue(param(type, unset), value);
  const plate =
    v.kind === "text" ? v.lines : v.kind === "matrix" ? v.cells : v.kind === "shape" ? v.shape : v.on ? "●" : "○";
  return [plate, v.short ? v.text : null];
};

test("a block's latest value is a word of six characters, a list or a matrix by its size", () => {
  const said = (v: unknown) => plateReading(v);
  assert.deepEqual([undefined, null, 0.42, -12345.678, true, "hello"].map(said), [
    "–",
    "–",
    "0.42",
    "−12346",
    "on",
    "hello",
  ]);
  assert.deepEqual([[1, 2, 3], Array(1000).fill(0), Array(10_000).fill(0)].map(said), ["3×1", "1000×1", "vector"]);
  assert.deepEqual(["2 × 2 matrix: 1, 0; 0, 1", "120 × 340 matrix: 1, …; …"].map(said), ["2×2", "matrix"]);
  assert.deepEqual(["12 points: (0, 1), …", "4000 points: (0, 1), …"].map(said), ["12 pts", "points"]);
  assert.equal(said("data:image/png;base64,AAAA"), "image");
});

test("a number takes at most six characters, its value never reads as another one's", () => {
  const all = [5, 0, -9.81, 12345.6789, -12345.6789, 1.23456e-7, 1e21, -1e-300, 0.1 + 0.2, Infinity, -Infinity, NaN];
  assert.deepEqual(all.map(shortNumber), [
    "5",
    "0",
    "−9.81",
    "12346",
    "−12346",
    "1.2e−7",
    "1e21",
    "−1e−300",
    "0.3",
    "∞",
    "−∞",
    "NaN",
  ]);
  assert.deepEqual(drawn("number", 9.81), [["9.81"], null]);
  assert.deepEqual(drawn("number", 123456.7), [["123457"], "123456.7"], "shortened: the caption has it whole");
  assert.deepEqual(drawn("number", undefined, 1), [["1"], null], "unset: the default");
  assert.deepEqual(drawn("number", { var: "kp" }), [["kp"], null]);
  assert.deepEqual(drawn("number", { expr: "2 * pi * f" })[1], "ƒ 2 * pi * f");
});

test("a matrix shows its cells while they can be read, then its shape", () => {
  assert.deepEqual(drawn("matrix", "0 1; -9.8 0"), [
    [
      ["0", "1"],
      ["−9.8", "0"],
    ],
    null,
  ]);
  assert.deepEqual(drawn("matrix", "1 0 0 0; 0 1 0 0; 0 0 1 0; 0 0 0 1"), ["4×4", null]);
  assert.deepEqual(drawn("matrix", "1.23456 9.87654"), ["1×2", null], "two long numbers don't fit either");
});

test("a text is quoted, in up to three lines; a boolean is a switch and a word", () => {
  assert.deepEqual(drawn("text", "hello"), [["“hello”"], null]);
  const long = "pendulum angular velocity, filtered at 50 Hz";
  assert.deepEqual(drawn("text", long), [["“pendulum", "angular", "velocity…"], long]);
  assert.deepEqual(drawn("text", ""), [["“”"], null]);
  assert.deepEqual(drawn("boolean", true), ["●", "on"]);
  assert.deepEqual(drawn("boolean", undefined, false), ["○", "off"]);
});

test("a drawing moves away from a side with a port before it gets smaller", () => {
  const row = param("matrix", "1 2 3 4 5");
  const x = (...sides: Side[]) => {
    const v = plateValue(row, undefined, sides);
    return [v.kind, v.x];
  };
  assert.deepEqual(x(), ["matrix", 32]);
  assert.deepEqual(x("right"), ["matrix", 29]);
  assert.deepEqual(x("left"), ["matrix", 35]);
  assert.deepEqual(x("left", "right"), ["shape", 32], "no room between two ports");
  assert.equal(plateValue(param("number", 5), undefined, ["right"]).x, 32, "a short value stays in the middle");
});

test("a form brings its own settings and look; a block without forms stays the same object", () => {
  const y = [{ id: "y", type: "signal" }];
  const def: BlockDef = {
    type: "constant",
    label: "Constant",
    kind: "source",
    inputs: [],
    outputs: y,
    params: [param("enum")],
    forms: [
      { name: "number", inputs: [], outputs: y, params: [param("number", 1)], view: { shows: "value" } },
      { name: "text", inputs: [], outputs: [{ id: "y", type: "text" }], params: [param("text")] },
    ],
  } as BlockDef;
  const types = (params: Record<string, ParamValue>) => {
    const out = inForm(def, params);
    return [out.outputs[0].type, ...out.params.map((p) => p.type), out.view?.shows];
  };
  assert.deepEqual(types({}), ["signal", "enum", "number", "value"], "none picked: the first");
  assert.deepEqual(types({ form: "number" }), ["signal", "enum", "number", "value"]);
  assert.deepEqual(types({ form: "text" }), ["text", "enum", "text", undefined]);
  const plain = { ...def, forms: undefined };
  assert.equal(inForm(plain, {}), plain);
});

type Seen = {
  id: string;
  out: string[];
  dot: number;
  edge: number;
  line: number;
  caption: string;
  name: string;
  words: string;
};
const LOOK = `[...document.querySelectorAll(".compact-block")].map((b) => {
  const box = (e) => e.getBoundingClientRect(), plate = b.querySelector(".plate"), p = box(plate);
  const art = [...plate.querySelectorAll(".icon-art :is(text, polyline, rect)")];
  const dot = box(b.querySelector(".react-flow__handle"));
  const words = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; };
  return {
    id: b.closest(".react-flow__node").dataset.id,
    out: art.filter((t) => box(t).left < p.left || box(t).right > p.right || box(t).top < p.top || box(t).bottom > p.bottom).map((t) => t.textContent || t.tagName),
    dot: Math.round((dot.left - Math.max(...art.map((t) => box(t).right))) * 10) / 10,
    edge: Math.round((Math.min(...art.map((t) => box(t).left)) - p.left) * 10) / 10,
    line: Math.round((box(b.querySelector(".plate-val") ?? b.querySelector(".plate-cap > :first-child")).width - words(b.querySelector(".plate-val-text") ?? b.querySelector(".plate-cap > :first-child"))) * 10) / 10,
    caption: b.querySelector(".plate-val")?.title ?? "",
    name: plate.getAttribute("aria-label"),
    words: art.map((t) => t.textContent).filter(Boolean).join(" "),
  };
})`;

test("in a browser every value stays in its plate, clear of the port, and its settings write it", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("plate-value", { width: 1100, height: 600 });
  try {
    await chrome.navigate(await chrome.bundle("test/canvas/plateValue.page.tsx"));
    for (let i = 0; i < 50 && !(await chrome.ev<boolean>(`document.querySelectorAll(".plate").length > 17`)); i++)
      await sleep(100);
    await chrome.ev(`document.fonts.ready.then(() => 0)`);
    const seen = await chrome.ev<Seen[]>(LOOK);
    assert.equal(seen.length, 18);
    for (const s of seen) {
      assert.deepEqual(s.out, [], `${s.id}: drawn outside its plate`);
      assert.ok(s.dot >= 4, `${s.id}: ${s.dot} px from its port's dot`);
      assert.ok(s.edge >= 3, `${s.id}: ${s.edge} px from the plate's other side`);
    }
    const of = (id: string) => seen.find((s) => s.id === id)!;
    assert.equal(of("five").caption, "", "the plate says it, the caption doesn't again");
    assert.equal(of("long").caption, "−12345.6789");
    assert.ok(of("on").line < 1, `the line under "on" is ${of("on").line} px longer than the word`);
    assert.equal(of("sentence").name, "Constant pendulum angular velocity, filtered at 50 Hz", "read out whole");
    assert.equal(of("2x2 real").words, "0 1 −9.8 0");

    const at = (q: string) => chrome.middle(`document.querySelector(${JSON.stringify(q)})`);
    // a matrix too large for its plate opens over it
    const peek = (id: string) =>
      chrome.ev(`getComputedStyle(document.querySelector('[data-id="${id}"] .plate-peek')).display`);
    const hover = async (id: string) => {
      const [x, y] = await at(`[data-id="${id}"] .plate`);
      await chrome.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, pointerType: "mouse" });
    };
    await hover("five");
    assert.equal(await peek("4x4"), "none");
    await hover("4x4");
    assert.equal(await peek("4x4"), "grid");

    // a cell writes the rows
    await chrome.click(...(await at(`[aria-label="value, row 1, column 2"]`)));
    await chrome.ev(`document.activeElement.select()`);
    for (const text of "2.5") await chrome.send("Input.insertText", { text });
    await chrome.key("Enter");
    assert.equal(await chrome.ev(`document.querySelector("#matrix").dataset.value`), "1 2.5; 0 -1.5");

    // a text's field grows with it
    const height = `document.querySelector("#text textarea").getBoundingClientRect().height`;
    const one = await chrome.ev<number>(height);
    await chrome.click(...(await at("#text textarea")));
    for (const k of " pendulum angular velocity filtered") await chrome.key(k);
    assert.ok((await chrome.ev<number>(height)) > one * 1.7, "two lines");

    // read-only it shows the same text, and typing changes nothing
    const fixed = `document.querySelector("#read-only textarea")`;
    const text = await chrome.ev<string>(`${fixed}.value`);
    assert.match(text, /angular/);
    await chrome.click(...(await at("#read-only textarea")));
    await chrome.key("x");
    assert.equal(await chrome.ev(`${fixed}.value`), text);
    assert.equal(await chrome.ev(`${fixed}.matches(".read-only")`), true);
  } finally {
    await chrome.close();
  }
});

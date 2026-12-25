// A compact block's caption: a matrix param by its shape ([4×4]), on every block that shows it; its hover the values.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../../node_modules/.cache/caption-test.mjs");
await build({
  stdin: {
    contents: 'export { captionMatrix, captionValue, plateCaption } from "./src/canvas/Compact.tsx";',
    resolveDir: path.join(import.meta.dirname, "../.."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});
const { captionMatrix, captionValue, plateCaption } = await import(pathToFileURL(out).href);

test("a matrix param shows its shape, not its numbers; others as before", () => {
  const eye4 = "[1 0 0 0; 0 1 0 0; 0 0 1 0; 0 0 0 1]";
  assert.equal(captionValue("{k}", { k: eye4 }), "[4×4]");
  assert.equal(captionValue("{value}", { value: [[1, 2, 3]] as never }), "[1×3]");
  assert.equal(captionValue("{k}", { k: 2.5 }), "2.5");
  assert.equal(captionValue("{k}", { k: 0.00001 }), "0.00001", "a small one isn't 0");
  assert.equal(captionValue("{k}", { k: { var: "K" } }), "K", "a bound one by its variable's name");
  assert.equal(captionValue("{min}…{max}", { min: -1, max: 1 }), "−1…1");
  assert.equal(
    captionValue("{den:poly}", { den: "1 2 1" }),
    captionValue("{den:poly}", { den: "1 2 1" }).replace("[1×3]", ""),
    "a polynomial stays one",
  );
  assert.ok(!captionValue("{den:poly}", { den: "1 2 1" }).includes("×"));
  assert.deepEqual(captionMatrix("{k}", { k: eye4 })?.length, 4, "its hover has the values");
  assert.equal(captionMatrix("{k}", { k: 3 }), undefined);
  assert.equal(captionMatrix("{den:poly}", { den: "1 2 1" }), undefined);
});

test("a caption doesn't say again what the sign says whole", () => {
  const of = (view: object, params: object) =>
    plateCaption({ type: "b", label: "B", kind: "function", inputs: [], outputs: [], params: [], view }, params);
  assert.equal(of({ glyph: "{op}", value: "{op}" }, { op: "-" }), "");
  assert.equal(of({ glyph: "∫", value: "x₀ {initial}" }, { initial: 2 }), "x₀ 2");
  const named = { icon: { g: [{ t: "text", x: 50, y: 45, s: "{name}", size: 13, font: "mono" }] }, value: "{name}" };
  assert.equal(of(named, { name: "gain" }), "");
  assert.equal(of(named, { name: "" }), "");
  assert.equal(of(named, { name: "pendulum_angle" }), "pendulum_angle", "cut on the plate, so the caption has it");
});

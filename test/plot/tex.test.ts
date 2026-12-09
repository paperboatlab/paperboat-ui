import assert from "node:assert/strict";
import { test } from "node:test";
import { loadMath } from "../../src/values/math.ts";
import { texParts } from "../../src/plot/tex.ts";

test("a figure's math shows as written until KaTeX has loaded, then as KaTeX", async () => {
  assert.deepEqual(texParts("x_1 (m)"), [{ text: "x_1 (m)", math: true }]);
  assert.deepEqual(texParts("plain"), [{ text: "plain" }]);
  assert.deepEqual(texParts("$a$ and b", "latex"), [{ text: "a", math: true }, { text: " and b" }]);
  await loadMath();
  const [p] = texParts("x_1 (m)");
  assert.equal(p.math, true);
  assert.match(p.html!, /katex/);
});

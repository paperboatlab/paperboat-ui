import assert from "node:assert/strict";
import { test } from "node:test";
import { INLINE_MATH, loadMath, mathHtml, mathLoaded } from "../src/values/math.ts";

const found = (s: string) => [...s.matchAll(INLINE_MATH)].map((m) => m[1]);

test("inline math is $…$, not a price, not \\$, not $$", () => {
  assert.deepEqual(found("the gain $k_p = 40$ and $\\tau$."), ["k_p = 40", "\\tau"]);
  assert.deepEqual(found("costs $5 and $6 today"), []);
  assert.deepEqual(found("a \\$ sign and $$x$$"), []);
  assert.deepEqual(found("$ x $ is not math"), []);
  assert.deepEqual(found("escaped $a\\$b$ inside"), ["a\\$b"]);
});

test("KaTeX loads the first time math is drawn: the TeX as written until then", async () => {
  assert.equal(mathLoaded(), false);
  assert.equal(mathHtml("a<b"), '<code class="pb-math-pending">a&lt;b</code>');
  const render = await loadMath();
  assert.equal(mathLoaded(), true);
  assert.equal(await loadMath(), render); // once
  assert.match(render("x^2"), /katex/);
});

test("math renders, and a mistake shows instead of throwing", async () => {
  await loadMath();
  assert.match(mathHtml("x^2"), /katex/);
  assert.match(mathHtml("\\frac{1}{2}", true), /katex-display/);
  assert.match(mathHtml("\\notacommand{x}"), /#cc0000|katex-error/);
});

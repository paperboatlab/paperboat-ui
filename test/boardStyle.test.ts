// The Board's motion is the kit's tokens only (julix#224 stage 1; the owner, 2026-12-14: smooth, on the kit's motion
// tokens, respecting reduced motion): every transition and animation in board.css takes its time and curve from
// --motion or --glide (which are --ease's curve, and 0 ms under reduced motion), never a time or curve of its own, and
// moves only opacity and transform, so nothing is laid out again while it moves. Board.tsx and motion.ts set no time
// of their own either. boardBrowser.test.ts checks the same in Chromium, and that reduced motion makes it all 0 ms.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";

const read = (f: string) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const css = read("board/board.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** Each declaration of `prop` in the stylesheet (outside @keyframes), its value. */
const values = (prop: string) =>
  [
    ...css
      .replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, "")
      .matchAll(new RegExp(`(?:^|[\\s;{])${prop}:\\s*([^;}]+)`, "g")),
  ].map((m) => m[1].trim());

test("board.css: transitions take their time from --motion or --glide, and move only opacity and transform", () => {
  const transitions = values("transition");
  assert.ok(transitions.length >= 3, `the Board's transitions (${transitions.length})`);
  for (const t of transitions)
    for (const part of t.split(",")) {
      const m = /^\s*(\S+)\s+var\(--(motion|glide)\)\s*$/.exec(part);
      assert.ok(m, `"${part.trim()}": a property on --motion or --glide, nothing else`);
      assert.ok(["opacity", "transform"].includes(m[1]), `"${part.trim()}": only opacity and transform move`);
    }
  for (const p of [
    "transition-duration",
    "transition-timing-function",
    "animation-duration",
    "animation-timing-function",
  ])
    assert.deepEqual(values(p), [], `no ${p} of its own`);
});

test("board.css: animations run on --glide, and their keyframes move only opacity and transform", () => {
  const animations = values("animation");
  assert.ok(animations.length >= 2, "the landing's");
  for (const a of animations) assert.match(a, /^[\w-]+ var\(--glide\)$/, `"${a}": a keyframes name on --glide`);
  const frames = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^}]*\})*)[^}]*\}/g)];
  assert.ok(frames.length >= 2);
  for (const [, name, body] of frames)
    for (const [, decls] of body.matchAll(/\{([^}]*)\}/g))
      for (const d of decls
        .split(";")
        .map((x) => x.trim())
        .filter(Boolean))
        assert.match(d, /^(opacity|transform):/, `@keyframes ${name}: "${d}" moves only opacity and transform`);
  // the landing settles from 96%
  assert.match(css, /@keyframes board-land \{ from \{ transform: scale\(0\.96\); \}/);
  // the switch: the leaving view to 98.5%
  assert.match(css, /transform: scale\(0\.985\)/);
});

test("no raw time or curve in the stylesheet, nor in the code that moves the cards", () => {
  assert.doesNotMatch(css, /\d+(\.\d+)?m?s\b|cubic-bezier|\bease(-in|-out|-in-out)?\b|\blinear\b(?!-)/, "board.css");
  for (const f of ["board/Board.tsx", "board/motion.ts", "board/BoardTabs.tsx"]) {
    const code = read(f);
    assert.doesNotMatch(code, /transition\s*=\s*["'`][^"'`]*\d/, `${f}: no transition of its own`);
    assert.doesNotMatch(code, /\.animate\(/, `${f}: no Web Animation with a time of its own`);
    assert.doesNotMatch(code, /cubic-bezier/, f);
  }
});

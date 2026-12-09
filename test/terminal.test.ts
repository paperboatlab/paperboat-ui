// What a terminal takes from the kit (paperboat-ui#170): the spinner's glyphs and the tokens as hex, from subpaths
// that import nothing (no React), each colour held to tokens.css, the one source.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { GLYPH_FALLBACK, GLYPH_FRAMES, glyphFrame } from "../src/glyphs.ts";
import { APPS } from "../src/icons/fold.ts";
import { TERMINAL, TERMINAL_ACCENTS, TERMINAL_TOKENS } from "../src/palette.ts";

const css = fs.readFileSync(new URL("../src/tokens.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
// every innermost block's declarations, by each of its selectors
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({
  sels: sel
    .trim()
    .split(",")
    .map((s) => s.trim()),
  decls: Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()])),
}));
/** A token's value where these selectors apply, the later ones over the earlier, its var()s resolved. */
function token(name: string, where: string[]): string {
  let v: string | undefined;
  for (const w of where)
    for (const b of blocks) if (b.sels.includes(w) && b.decls[name] !== undefined) v = b.decls[name];
  assert.ok(v, `${name} is in tokens.css`);
  const m = /^var\((--[\w-]+)\)$/.exec(v);
  return m ? token(m[1], where) : v.toLowerCase();
}
const DARK = [":root", ':root[data-theme="dark"]'];

test("the terminal palette is tokens.css's dark theme, token by token", () => {
  for (const [k, name] of Object.entries(TERMINAL_TOKENS))
    assert.equal(TERMINAL[k as keyof typeof TERMINAL], token(name, DARK), `${k} is ${name}`);
  assert.deepEqual(Object.keys(TERMINAL_ACCENTS).sort(), [...APPS].sort(), "an accent for every app, a new one too");
  assert.equal(TERMINAL_ACCENTS.paperboat, token("--accent", DARK));
  for (const app of ["simplicial", "articula", "julix", "malachite"] as const)
    assert.equal(
      TERMINAL_ACCENTS[app],
      token("--accent", [...DARK, `:root[data-app="${app}"]`, `:root[data-theme="dark"][data-app="${app}"]`]),
      app,
    );
});

test("the spinner as glyphs, or the fallback a third as fast", () => {
  assert.deepEqual(
    [0, 1, 8, 9].map((f) => glyphFrame(f, true)),
    [GLYPH_FRAMES[0], GLYPH_FRAMES[1], GLYPH_FRAMES[8], GLYPH_FRAMES[0]],
  );
  assert.deepEqual(
    [0, 2, 3, 14, 15].map((f) => glyphFrame(f, false)),
    ["■", "■", "◩", "◈", "■"],
  );
  assert.equal(GLYPH_FALLBACK.length, 5);
});

test("./glyphs and ./palette import nothing, so a terminal app takes them without React", () => {
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  for (const [sub, file] of [
    ["./glyphs", "glyphs.ts"],
    ["./palette", "palette.ts"],
  ]) {
    assert.equal(pkg.exports[sub].default, `./src/${file}`);
    assert.doesNotMatch(fs.readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"), /^\s*import\s/m, file);
  }
});

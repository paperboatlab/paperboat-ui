// The Image face (InstrumentFaces.tsx): a picture an app's monitor receives as an image's data URL, drawn on the screen.
// Simplicial's opencv toolkit sends its view blocks' frames that way; a Board that has no adapter for the block (its
// station runs from its module, the toolkit's web part not installed) still shows them as pictures, not as text.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { isPicture } from "../../src/plot/readout.ts";

const out = path.join(import.meta.dirname, "../../node_modules/.cache/image-instrument-test.mjs");
await build({
  stdin: {
    contents:
      'export { ImageInstrument } from "./src/plot/index.ts"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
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
const { h, html, ImageInstrument } = await import(pathToFileURL(out).href);

const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

test("a picture is an image's data URL; any other text, or a value that isn't text, is not", () => {
  assert.equal(isPicture(JPEG), true);
  assert.equal(isPicture("data:image/png;base64,iVBORw0KGgo="), true);
  assert.equal(isPicture("data:image/svg+xml,%3Csvg%3E"), true);
  assert.equal(isPicture("data:text/plain;base64,aGk="), false);
  assert.equal(isPicture("image.png"), false);
  assert.equal(isPicture("https://example.org/a.jpg"), false, "only what the run sent, never a fetch");
  assert.equal(isPicture(""), false);
  assert.equal(isPicture(3), false);
  assert.equal(isPicture(undefined), false);
});

test("an Image draws its picture to fit the screen, named, and says it is an image", () => {
  const shown: string = html(h(ImageInstrument, { name: "view-raw", src: JPEG }));
  assert.match(shown, /^<figure class="instrument image">/);
  assert.match(shown, new RegExp(`<img src="${JPEG.replace(/[+/]/g, "\\$&")}" alt="view-raw" draggable="false"/>`));
  assert.match(
    shown,
    /<figcaption [^>]*><b>view-raw<\/b><span class="detail"><span>image<\/span><\/span><\/figcaption>/,
  );
  assert.match(shown, /<figcaption title="view-raw · image">/, "whole on hover, where the card is too narrow for it");
  assert.doesNotMatch(shown, /base64,[^"]*<\/output>/, "the data URL is never text on the screen");
  assert.match(
    html(h(ImageInstrument, { name: "v", detail: "close-1.image", src: JPEG })),
    /<span class="detail"><span>close-1.image<\/span><\/span>/,
  );
});

test("before the first frame it is idle (the dashed frame); a value that isn't a picture says so, without its text", () => {
  const idle: string = html(h(ImageInstrument, { name: "v", src: undefined, idle: true, hint: "No run yet" }));
  assert.match(idle, /^<figure class="instrument image idle">/);
  assert.doesNotMatch(idle, /<img/);
  assert.match(idle, /No run yet/);
  const other: string = html(h(ImageInstrument, { name: "v", src: "a very long text that is not a picture" }));
  assert.doesNotMatch(other, /<img/);
  assert.match(other, /<output>no image<\/output>/);
  assert.doesNotMatch(other, /a very long text/);
});

test("any data: URL is safe: only an image's renders, in an <img> (an SVG's scripts never run there), never as markup", () => {
  for (const bad of [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "data:text/html;base64,PHNjcmlwdD4=",
    "data:application/xhtml+xml,<x/>",
    "DATA:image/png;base64,iVBO",
    " data:image/png;base64,iVBO",
    "data:image/,x",
    "data:image/png",
    "data:,<svg onload=alert(1)>",
    "blob:https://example.org/1",
    "//example.org/a.png",
  ]) {
    assert.equal(isPicture(bad), false, bad);
    const shown: string = html(h(ImageInstrument, { name: "v", src: bad }));
    assert.doesNotMatch(shown, /<img|<script|<svg/, bad);
  }
  // an SVG's markup or a quote in the URL stays inside the src attribute, escaped: no element of its own, no attribute
  const svg =
    'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script></svg>';
  const quoted = 'data:image/png;base64,x" onerror="alert(1)"><script>alert(3)</script>';
  for (const src of [svg, quoted]) {
    assert.equal(isPicture(src), true);
    const shown: string = html(h(ImageInstrument, { name: "v", src }));
    assert.equal((shown.match(/<img /g) ?? []).length, 1);
    assert.doesNotMatch(shown, /<script|<svg/);
    assert.match(shown, /<img src="data:image\/[^"]*" alt="v" draggable="false"\/>/);
    assert.doesNotMatch(shown.replace(/ src="[^"]*"/, ""), /\son\w+=/, "no event handler outside the src");
  }
});

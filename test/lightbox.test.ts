// The lightbox's pure half: which pictures open, the words under one, the size it takes in the window.
import assert from "node:assert/strict";
import { test } from "node:test";
import { captionOf, fitSize, MIN_ZOOMABLE, zoomable } from "../src/reader/lightboxModel.ts";

const IMG = { inControl: false, optOut: false, icon: false, naturalWidth: 800, width: 400 };

test("a picture opens; one in a link or a button, an icon, a marked one and a badge do not", () => {
  assert.equal(zoomable(IMG), true);
  assert.equal(zoomable({ ...IMG, inControl: true }), false, "a link's own click");
  assert.equal(zoomable({ ...IMG, optOut: true }), false);
  assert.equal(zoomable({ ...IMG, icon: true }), false);
  assert.equal(zoomable({ ...IMG, naturalWidth: 20, width: 20 }), false, "a badge");
  assert.equal(zoomable({ ...IMG, naturalWidth: 0, width: 300 }), true, "not loaded yet, but shown large");
  assert.equal(zoomable({ ...IMG, naturalWidth: 2000, width: MIN_ZOOMABLE - 1 }), true, "a thumbnail of a large one");
  assert.equal(zoomable({ ...IMG, naturalWidth: 0, width: 0 }), false);
});

test("the words under a picture: its caption, else its title, else its alt, spaces tidied", () => {
  assert.equal(captionOf("  The rig \n running ", "t", "a"), "The rig running");
  assert.equal(captionOf("", null, "Alt text"), "Alt text");
  assert.equal(captionOf(undefined, " Title ", "Alt"), "Title");
  assert.equal(captionOf("", "", undefined), "");
});

test("a picture fills the window with a margin, never more than three times its size, and keeps its shape", () => {
  const view = { width: 1000, height: 700 };
  // wide: the window's width decides
  assert.deepEqual(fitSize({ width: 2000, height: 500 }, view), { width: 952, height: 238 });
  // tall: its height decides
  assert.deepEqual(fitSize({ width: 500, height: 2000 }, view), { width: 163, height: 652 });
  // small: three times, not the whole window
  assert.deepEqual(fitSize({ width: 100, height: 50 }, view), { width: 300, height: 150 });
  // nothing to draw
  assert.deepEqual(fitSize({ width: 0, height: 0 }, view), { width: 0, height: 0 });
  // a window smaller than the margin still gives a size
  assert.ok(fitSize({ width: 400, height: 300 }, { width: 30, height: 30 }).width > 0);
});

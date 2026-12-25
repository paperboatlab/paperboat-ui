// A file's type from its path (paperboat-ui#167): the extension, and whether it is a picture, a video or a sound,
// from the same lists the file icons use, so an app's "show it as media" and its icon never disagree.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AUDIO_EXTS, extOf, fileIconFor, IMAGE_EXTS, mediaOf, MESH_EXTS, VIDEO_EXTS } from "../src/icons/fileTypes.ts";

test("a path's extension: the last name's, lower case; none for a folder's dot or a dotfile", () => {
  assert.equal(extOf("notes/Plot.PNG"), "png");
  assert.equal(extOf("a/b.tar.gz"), "gz");
  assert.equal(extOf("v1.2/README"), "", "a dot in a folder's name is not the file's");
  assert.equal(extOf("C:\\data\\run.CSV"), "csv");
  assert.equal(extOf(".gitignore"), "");
  assert.equal(extOf("x."), "");
});

test("pictures, videos and sounds, by extension", () => {
  assert.equal(mediaOf("a/b.jpeg"), "image");
  assert.equal(mediaOf("clip.WEBM"), "video");
  assert.equal(mediaOf("tone.flac"), "audio");
  assert.equal(mediaOf("notes.md"), null);
  assert.equal(mediaOf("v1.png/x"), null);
});

test("every picture, video and sound has the media icon", () => {
  for (const e of [...IMAGE_EXTS, ...VIDEO_EXTS, ...AUDIO_EXTS])
    assert.equal(fileIconFor(`x.${e}`, "file").icon, "file-media", e);
  assert.equal(fileIconFor(".png", "file").icon, "file", "a dotfile has no type");
});

test("a 3D mesh file has the mesh icon, whatever its kind", () => {
  for (const e of MESH_EXTS)
    assert.deepEqual(fileIconFor(`meshes/arm.${e}`, "file"), { icon: "file-mesh", tone: "steel" });
  assert.equal(fileIconFor("arm.step", "file").icon, "file", "a CAD file is not a mesh");
});

test("a .pbr's icon comes from its manifest's kind: results by default, a kind not known is a Paperboat file", () => {
  assert.deepEqual(fileIconFor("runs/motor-step.pbr", "file"), { icon: "file-results", tone: "steel" });
  assert.deepEqual(fileIconFor("runs/MOTOR.PBR", "file", false, "results"), { icon: "file-results", tone: "steel" });
  assert.deepEqual(fileIconFor("lab.pbr", "file", false, "hub"), { icon: "mark-paperboat", tone: "slate" });
  assert.equal(fileIconFor("data.csv", "file").icon, "table", "table stays the plain CSV's");
  assert.equal(fileIconFor("data.csv", "file", false, "results").icon, "table", "a kind is only a .pbr's");
});

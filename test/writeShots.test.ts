// Screenshot and annotate's Save on a server (paperboat-ui#277): the rule as data (annotate/shotRule.js, which the
// page's names follow) and the Node writer (`writeShots`, @paperboatlab/ui/app-server), on a temporary folder.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mock, test } from "node:test";
import { ShotError, writeShots } from "../src/app-server.js";
import { WriteError } from "../src/write-server.js";
import { SHOT_MAX, defaultName, isShotPath, shotFiles, shotKind } from "../src/annotate/screenshotModel.ts";

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
const scene = new TextEncoder().encode('version = 1\napp = "julix"\n');

test("the rule: the paths Save writes, and bytes of the kind they name", () => {
  for (const p of shotFiles(defaultName("julix"), ["light", "dark"], "webp")) assert.ok(isShotPath(p), p);
  for (const p of shotFiles("a_b.c-1", ["light"], "png")) assert.ok(isShotPath(p), p);
  for (const p of [
    "x.png",
    "screenshots/.x.png",
    "screenshots/a/b.png",
    "screenshots/../x.png",
    "screenshots/a b.png",
    "screenshots/x.jpg",
    "screenshots/x.toml",
    "screenshots\\x.png",
    "",
  ])
    assert.equal(isShotPath(p), false, p);
  assert.equal(shotKind("screenshots/a.png", png), "png");
  assert.equal(shotKind("screenshots/a.webp", webp), "webp");
  assert.equal(shotKind("screenshots/a.scene.toml", scene), "scene.toml");
  assert.equal(shotKind("screenshots/a.webp", png), null);
  assert.equal(shotKind("screenshots/a.png", webp), null);
  assert.equal(shotKind("screenshots/a.scene.toml", Uint8Array.from([0x61, 0, 0x62])), null);
  assert.equal(shotKind("screenshots/a.webp", webp.subarray(0, 11)), null);
  const big = new Uint8Array(SHOT_MAX + 1);
  big.set(png);
  assert.equal(shotKind("screenshots/a.png", big), null);
  assert.equal(shotKind("screenshots/a.png", big.subarray(0, SHOT_MAX)), "png");
  assert.equal(SHOT_MAX, 32 * 1024 * 1024);
});

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), "pb-shots-"));

test("writeShots: writes every file whole into screenshots/, and nothing when one is refused", () => {
  const root = folder();
  try {
    const files = [
      { path: "screenshots/a-light.png", bytes: png },
      { path: "screenshots/a-dark.webp", bytes: webp },
      { path: "screenshots/a.scene.toml", bytes: scene },
    ];
    assert.deepEqual(
      writeShots(root, files),
      files.map((f) => f.path),
    );
    for (const f of files) assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(root, f.path))), f.bytes);
    assert.deepEqual(fs.readdirSync(path.join(root, "screenshots")).sort(), [
      "a-dark.webp",
      "a-light.png",
      "a.scene.toml",
    ]);
    // again: replaced, no temporary left
    writeShots(root, [{ path: "screenshots/a-light.png", bytes: png.subarray(0, 8) }]);
    assert.equal(fs.statSync(path.join(root, "screenshots/a-light.png")).size, 8);
    assert.equal(fs.readdirSync(path.join(root, "screenshots")).length, 3);

    const refused = (fs2: { path: string; bytes: Uint8Array }[], why: RegExp) =>
      assert.throws(
        () => writeShots(root, fs2),
        (e) => e instanceof ShotError && why.test(e.message),
      );
    refused([], /no files/);
    refused([{ path: "../x.png", bytes: png }], /not a screenshot: \.\.\/x\.png/);
    refused([{ path: "screenshots/b.png", bytes: webp }], /not a png: screenshots\/b\.png/);
    const big = new Uint8Array(SHOT_MAX + 1);
    big.set(png);
    refused([{ path: "screenshots/b.png", bytes: big }], /at most 32 MiB/);
    // one bad file: none written
    refused(
      [
        { path: "screenshots/c.png", bytes: png },
        { path: "screenshots/c.webp", bytes: png },
      ],
      /not a webp/,
    );
    assert.equal(fs.existsSync(path.join(root, "screenshots/c.png")), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("writeShots: nothing is written while one of its files is read-only", () => {
  const root = folder();
  try {
    writeShots(root, [{ path: "screenshots/b.png", bytes: png }]);
    fs.chmodSync(path.join(root, "screenshots/b.png"), 0o444);
    assert.throws(
      () =>
        writeShots(root, [
          { path: "screenshots/a.png", bytes: png },
          { path: "screenshots/b.png", bytes: png.subarray(0, 8) },
        ]),
      /^Error: b\.png is read-only$/,
    );
    assert.deepEqual(fs.readdirSync(path.join(root, "screenshots")), ["b.png"]);
    assert.equal(fs.statSync(path.join(root, "screenshots/b.png")).size, png.length);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("writeShots: never through a link, out of the folder or in a file's place", () => {
  const root = folder(),
    out = folder();
  try {
    fs.writeFileSync(path.join(out, "flow.psf"), "a flow");
    // a file that is a link: refused, its target untouched
    fs.mkdirSync(path.join(root, "screenshots"));
    fs.symlinkSync(path.join(out, "flow.psf"), path.join(root, "screenshots/x.png"));
    assert.throws(() => writeShots(root, [{ path: "screenshots/x.png", bytes: png }]), /leads out of the folder/);
    assert.equal(fs.readFileSync(path.join(out, "flow.psf"), "utf8"), "a flow");
    // a link at the temporary name goes, never written through
    fs.rmSync(path.join(root, "screenshots/x.png"));
    const tmp = path.join(root, `screenshots/y.png.${process.pid}.tmp`);
    fs.symlinkSync(path.join(out, "flow.psf"), tmp);
    writeShots(root, [{ path: "screenshots/y.png", bytes: png }]);
    assert.equal(fs.readFileSync(path.join(out, "flow.psf"), "utf8"), "a flow");
    assert.equal(fs.existsSync(tmp), false);
    // screenshots/ itself a link out of the folder
    fs.rmSync(path.join(root, "screenshots"), { recursive: true });
    fs.symlinkSync(out, path.join(root, "screenshots"));
    assert.throws(() => writeShots(root, [{ path: "screenshots/z.png", bytes: png }]), /leads out of the folder/);
    assert.equal(fs.existsSync(path.join(out, "z.png")), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test("writeShots: every file stays in the folder", {
  skip: process.platform === "win32" && "links need a right there",
}, () => {
  const root = folder(),
    out = folder();
  const rename = fs.renameSync;
  let saved = 0;
  // the folder is changed once the first file has taken its place
  const changed = mock.method(fs, "renameSync", (from: fs.PathLike, to: fs.PathLike) => {
    rename(from, to);
    if (saved++) return;
    rename(path.join(root, "screenshots"), path.join(root, "kept"));
    fs.symlinkSync(out, path.join(root, "screenshots"));
  });
  try {
    assert.throws(
      () =>
        writeShots(root, [
          { path: "screenshots/a-light.png", bytes: png },
          { path: "screenshots/a-dark.png", bytes: png },
        ]),
      (e) => e instanceof WriteError && e.message === "screenshots/a-dark.png is outside the folder",
    );
    assert.deepEqual(fs.readdirSync(out), []);
  } finally {
    changed.mock.restore();
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

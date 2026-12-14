import assert from "node:assert/strict";
import { test } from "node:test";
import { compareVersions, newerRelease } from "../src/offers/versions.ts";

test("versions compare by number, a prerelease before its release", () => {
  assert.ok(compareVersions("0.1.1", "0.1.0") > 0);
  assert.ok(compareVersions("0.10.0", "0.9.9") > 0);
  assert.ok(compareVersions("v0.1.0", "0.1.0-alpha.8") > 0);
  assert.ok(compareVersions("0.1.0-alpha.10", "0.1.0-alpha.9") > 0);
  assert.equal(compareVersions("0.1.0", "0.1.0"), 0);
  assert.ok(Number.isNaN(compareVersions("dev", "0.1.0")));
});

test("versions in SemVer's order, as the CLI's: each night above the last, all below the next release", () => {
  assert.ok(compareVersions("0.6.1-nightly.202612130215.g0000000", "0.6.1-nightly.202612120215.gfffffff") > 0);
  assert.ok(compareVersions("0.6.1-nightly.202612130215.g1", "0.6.0") > 0);
  assert.ok(compareVersions("0.6.1-nightly.202612130215.g1", "0.6.1") < 0);
  // a nightly of main is above every beta and rc of its version
  assert.ok(compareVersions("0.7.0-nightly.202612130215.g1", "0.7.0-beta.9") > 0);
  assert.ok(compareVersions("0.7.0-nightly.202612130215.g1", "0.7.0-rc1") > 0);
  assert.ok(compareVersions("0.7.0-rc1", "0.7.0-nightly.202612130215.g1") < 0);
  assert.ok(compareVersions("0.7.0-nightly.202612130215.g1", "0.7.0") < 0);
  assert.ok(compareVersions("0.7.0-nightly.202612130215.g1", "0.8.0-rc1") < 0);
  assert.ok(compareVersions("0.5.1", "0.5.1-beta.2") > 0);
  assert.ok(compareVersions("0.5.1-beta.10", "0.5.1-beta.2") > 0);
  assert.ok(compareVersions("0.5.1-beta", "0.5.1-beta.1") < 0);
  assert.ok(compareVersions("0.5.1-beta.1", "0.5.1-beta.x") < 0, "a number before a word");
  assert.equal(compareVersions("v1.0.0", "1.0.0"), 0);
  assert.ok(Number.isNaN(compareVersions("main 0123456", "1.0.0")));
});

test("a build part is ignored, and a number past 2^53 still compares", () => {
  assert.equal(compareVersions("1.0.0+build.5", "1.0.0"), 0);
  assert.ok(compareVersions("1.0.1+a", "1.0.0+z") > 0);
  assert.ok(compareVersions("1.0.0-rc.9007199254740993", "1.0.0-rc.9007199254740992") > 0);
});

test("the update is the newest release newer than the installed one", () => {
  assert.equal(newerRelease("0.1.0", ["0.1.1", "0.1.0"]), "0.1.1");
  assert.equal(newerRelease("0.1.1", ["0.1.1", "0.1.0"]), undefined);
  assert.equal(newerRelease("0.1.0", ["0.1.0", "0.2.0", "0.1.5"]), "0.2.0");
  // A branch install (dev) or one with no version: the newest release, since nothing says how old it is.
  assert.equal(newerRelease("dev", ["0.1.0", "0.1.1", "dev"]), "0.1.1");
  assert.equal(newerRelease(undefined, ["0.1.1"]), "0.1.1");
  assert.equal(newerRelease("0.1.0", []), undefined);
});

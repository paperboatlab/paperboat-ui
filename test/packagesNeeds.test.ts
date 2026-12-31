// paperboat#259 (P7): NeedsNotice's words (a file's needs, from `paperboat package check`), Make a package's licence
// and groups, and the From your hubs group.
import assert from "node:assert/strict";
import { test } from "node:test";
import { installable, needKey, needMet, needShown, needWhat, needWords, type NeedRow } from "../src/packages/needs.ts";
import { defaultLicence, makeTitle, packageNameWhy } from "../src/packages/make.ts";
import { packageGroups, rowEnd } from "../src/packages/pageModel.ts";

const row = (more: Partial<NeedRow>): NeedRow => ({
  kind: "toolkit",
  name: "control",
  range: "^0.3.1",
  state: "missing",
  have: null,
  from: null,
  install: null,
  ...more,
});
const control = { package: "control", version: "0.3.1", update: false };

test("what a need is: its name and range; a hub's own package at its exact version", () => {
  assert.equal(needWhat(row({})), "control ^0.3.1");
  assert.equal(needWhat(row({ range: "" })), "control");
});

test("a need in words, by state: the install known to fit, or why none is offered", () => {
  assert.equal(needWords(row({ install: control })), "isn't installed: package control 0.3.1 fits");
  // a shared hub's guest may not install: the row says who has to
  assert.equal(needWords(row({ install: control }), true), "isn't installed. The host has to install it.");
  assert.equal(
    needWords(row({ state: "old", have: "0.2.0", install: control }), true),
    "you have 0.2.0, older. The host has to update it.",
  );
  assert.equal(
    needWords(
      row({
        kind: "modelica-library",
        name: "Buildings",
        range: "10.0.0",
        install: { package: "buildings", version: "10.0.0", update: false },
      }),
    ),
    "isn't installed: package buildings 10.0.0 has it",
  );
  assert.equal(
    needWords(
      row({
        state: "old",
        have: "2.1.0",
        install: { package: "ibpsa", version: "3.0.1", update: true },
        name: "IBPSA",
      }),
    ),
    "you have 2.1.0, older: package ibpsa 3.0.1 fits",
  );
  assert.equal(needWords(row({ state: "missing" })), "isn't installed, and no version known fits");
  assert.equal(needWords(row({ state: "old", have: "0.2.0" })), "you have 0.2.0, older, and no version known fits");
  assert.equal(
    needWords(row({ state: "newer", have: "1.0.0" })),
    "you have 1.0.0, a newer major version: it may not open as made",
  );
  assert.equal(
    needWords(row({ kind: "modelica-library", name: "Buildings", range: "10.0.0", state: "newer", have: "10.1.0" })),
    "you have 10.1.0, newer than the 10.0.0 it was made with",
    "within a compatible version: said, no warning",
  );
  assert.equal(
    needWords(row({ kind: "package", name: "mytools", range: "0.2.0", state: "newer", have: "0.3.0" })),
    "you have 0.3.0, a newer major version: it may not open as made",
    "before 1.0 a newer minor may break",
  );
  assert.equal(
    needWords(row({ range: "=0.2.0", state: "newer", have: "0.2.1" })),
    "you have 0.2.1, newer than the 0.2.0 it was made with",
  );
  assert.equal(
    needWords(row({ range: ">=1.2.0 <2.0.0", state: "newer", have: "2.0.0" })),
    "you have 2.0.0, a newer major version: it may not open as made",
  );
  assert.equal(
    needWords(row({ range: "^ 1.0.0", state: "newer", have: "1.4.0" })),
    "you have 1.4.0, newer than the 1.0.0 it was made with",
  );
  assert.equal(
    needWords(row({ range: "<2.0.0", state: "newer", have: "2.0.0" })),
    "you have 2.0.0, a newer major version: it may not open as made",
    "no version it was made with: the warning",
  );
  assert.equal(
    needWords(row({ state: "unknown", name: "vision" })),
    "isn't in any index you have, so nothing is offered",
  );
  assert.equal(needWords(row({ state: "unlicensed" })), "isn't available to you");
  assert.equal(needWords(row({ state: "ok", have: "0.3.1" })), "you have 0.3.1");
  // a range the CLI can't read (paperboat#363): that row says so, the others are checked; never "in no index"
  const unreadable = row({
    name: "meshop",
    range: "^0.1",
    state: "unreadable",
    why: "'^0.1' isn't a range Paperboat reads",
  });
  assert.equal(needWords(unreadable), "its range isn't one Paperboat reads, so it can't be checked");
  assert.equal(needKey(unreadable), null);
  assert.equal(needMet(unreadable), false, "said: the notice shows");
  assert.deepEqual(needShown([row({ state: "ok", have: "0.3.1" }), unreadable]).length, 2);
});

test("a need's key: Install or Update with the version; none when nothing is known to fit", () => {
  assert.equal(needKey(row({ install: control })), "Install control 0.3.1");
  assert.equal(
    needKey(row({ state: "old", install: { package: "ibpsa", version: "3.0.1", update: true } })),
    "Update ibpsa to 3.0.1",
  );
  assert.equal(needKey(row({ state: "unknown" })), null);
  assert.equal(needKey(row({ state: "newer", have: "1.0.0" })), null);
});

test("a package that has a label is called by it: what the need is, its words and its key", () => {
  const labelled = { ...control, label: "Control toolbox" };
  const own = row({ kind: "package", label: "Control toolbox", install: labelled });
  assert.equal(needWhat(own), "Control toolbox ^0.3.1");
  assert.equal(needWords(own), "isn't installed: package Control toolbox 0.3.1 fits");
  assert.equal(needKey(own), "Install Control toolbox 0.3.1");
  assert.equal(needKey(row({ install: { ...labelled, update: true } })), "Update Control toolbox to 0.3.1");
  // whether another package brings it is still told by the names
  const brought = row({ name: "kalman", install: labelled });
  assert.equal(needWords(brought), "isn't installed: package Control toolbox 0.3.1 has it");
  assert.equal(needWhat(brought), "kalman ^0.3.1");
});

test("the notice shows while a need is unmet or at work; a met one only beside them", () => {
  const ok = row({ state: "ok", have: "4.0.0", name: "Modelica" });
  assert.deepEqual(needShown([ok]), []);
  assert.deepEqual(
    needShown([ok, row({ install: control })]).map((r) => r.name),
    ["Modelica", "control"],
  );
  const compatible = row({
    kind: "modelica-library",
    name: "Buildings",
    range: "10.0.0",
    state: "newer",
    have: "10.1.0",
  });
  assert.equal(needMet(compatible), true, "newer within a compatible version: met, no warning");
  assert.equal(needMet(row({ state: "newer", have: "1.0.0" })), false, "a newer major: warned");
  assert.deepEqual(needShown([ok, compatible]), [], "nothing to say: no notice");
  assert.deepEqual(needShown([compatible, row({ install: control })]).length, 2);
  assert.deepEqual(
    needShown([row({ state: "ok", work: { state: "done", text: "installed 0.3.1" } })]).length,
    1,
    "a done row stays until the app lets it go",
  );
  assert.equal(installable([row({ install: control }), row({ state: "unknown" }), row({ state: "ok" })]).length, 1);
  assert.equal(installable([row({ install: control, work: { state: "working", text: "…" } })]).length, 0, "not twice");
});

test("Make's licence: models and subsystems CC-BY-4.0, code MIT, both for a mix", () => {
  assert.equal(defaultLicence(["subsystem-library"]), "CC-BY-4.0");
  assert.equal(defaultLicence(["julia-package"]), "MIT");
  assert.equal(defaultLicence(["subsystem-library", "julia-package", "modelica-library"]), "CC-BY-4.0 AND MIT");
  assert.equal(defaultLicence([]), "CC-BY-4.0");
});

test("Make's name: exactly what the CLI takes (a-z, 0-9 and -, at most 64), else why not", () => {
  for (const ok of ["mytools", "my-tools", "3d-tools", "a", "x".repeat(64)]) assert.equal(packageNameWhy(ok), null, ok);
  assert.equal(packageNameWhy("My_Tools"), "My_Tools isn't a package name: a-z, 0-9 and -");
  for (const no of ["MyTools", "my_tools", "my tools", "my.tools", "-tools", "x".repeat(65)])
    assert.ok(packageNameWhy(no), no);
  assert.equal(packageNameWhy(""), "", "none yet: nothing to say, and nothing to make");
});

test("Make's title: from the Launcher, or from the files an app passes", () => {
  assert.equal(makeTitle(0), "Make a package");
  assert.equal(makeTitle(1), "Make a package from 1 file");
  assert.equal(makeTitle(2), "Make a package from 2 files");
});

test("packages from a hub are their own group, between yours and the apps'; the row names the hub, with no app of its own", () => {
  const p = (name: string, more: object = {}) => ({ name, version: "0.1.0", addons: [], ...more });
  const groups = packageGroups([
    p("optimization"),
    p("julixplot", { pinnedBy: { app: "julix", label: "Julix" } }),
    p("mytools", { fromHub: { id: "h1", name: "Pump study" } }),
  ]);
  assert.deepEqual(
    groups.map((g) => [g.label, g.packages.map((x) => x.name)]),
    [
      ["Installed by you", ["optimization"]],
      ["From your hubs", ["mytools"]],
      ["Comes with your apps", ["julixplot"]],
    ],
  );
  assert.deepEqual(rowEnd(p("mytools", { fromHub: { id: "h1", name: "Pump study" } })), {
    kind: "hub",
    text: "Pump study",
  });
});

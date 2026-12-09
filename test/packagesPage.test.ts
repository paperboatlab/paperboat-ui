import assert from "node:assert/strict";
import { test } from "node:test";
import {
  goesTo,
  kindLabel,
  licenceWords,
  packageGroups,
  packageSummary,
  packageTabs,
  rowEnd,
  searchPackages,
  searchRegistry,
} from "../src/packages/pageModel.ts";

const pkg = (name: string, more: object = {}) => ({ name, version: "0.1.0", addons: [], ...more });

test("a kind in words: the first word capitalised, the dashes spaces", () => {
  assert.equal(kindLabel("julia-package"), "Julia package");
  assert.equal(kindLabel("modelica-library"), "Modelica library");
  assert.equal(kindLabel("toolkit"), "Toolkit");
});

test("where an add-on goes: its kind and who takes it, by the declarer's label; waiting when none does", () => {
  assert.equal(
    goesTo({ kind: "julia-package", goesTo: { by: "runtime julia", label: "julia 1.11 runtime" } }),
    "Julia package · julia",
  );
  assert.equal(
    goesTo({ kind: "toolkit", goesTo: { by: "app simplicial", label: "Simplicial" } }),
    "Toolkit · Simplicial",
  );
  assert.equal(goesTo({ kind: "example", goesTo: { by: "paperboat", label: "Paperboat" } }), "Example · Paperboat");
  assert.equal(goesTo({ kind: "ros2-node" }), "Ros2 node · waiting");
});

test("the list's groups: yours first, then those that come with your apps; an empty group isn't shown", () => {
  const groups = packageGroups([
    pkg("control"),
    pkg("julixplot", { pinnedBy: { app: "julix", label: "Julix" } }),
    pkg("optimization"),
  ]);
  assert.deepEqual(
    groups.map((g) => [g.label, g.packages.map((p) => p.name)]),
    [
      ["Installed by you", ["control", "optimization"]],
      ["Comes with your apps", ["julixplot"]],
    ],
  );
  assert.deepEqual(
    packageGroups([pkg("a")]).map((g) => g.label),
    ["Installed by you"],
  );
});

test("an app's package (it brings an app, P9): first, under Your apps; the others as before", () => {
  const app = (name: string, more: object = {}) => pkg(name, { addons: [{ kind: "app", name }], ...more });
  const groups = packageGroups([
    pkg("control"),
    app("julix"),
    pkg("julixplot", { pinnedBy: { app: "julix", label: "Julix" } }),
    app("patio"),
  ]);
  assert.deepEqual(
    groups.map((g) => [g.label, g.packages.map((p) => p.name)]),
    [
      ["Your apps", ["julix", "patio"]],
      ["Installed by you", ["control"]],
      ["Comes with your apps", ["julixplot"]],
    ],
  );
});

test("an app package's second line: the app, then its examples, or its add-ons when it brings more than examples", () => {
  const app = (name: string, more: object = {}) => pkg(name, { addons: [{ kind: "app", name }], ...more });
  assert.equal(
    packageSummary(
      app("julix", {
        version: "0.4.0",
        examples: 3,
        addons: [
          { kind: "app", name: "julix" },
          { kind: "example", name: "e" },
        ],
      }),
    ),
    "0.4.0 · the app · 3 examples",
  );
  const seven = [
    { kind: "app", name: "patio" },
    ...Array.from({ length: 6 }, (_, i) => ({ kind: "toolkit", name: `t${i}` })),
  ];
  assert.equal(packageSummary(app("patio", { addons: seven })), "0.1.0 · the app · 7 add-ons");
  assert.equal(packageSummary(app("tidepool", { version: "0.2.0" })), "0.2.0 · the app");
});

test("a row's second line: version, add-ons, examples; waiting ones say so", () => {
  const addons = (n: number, state = "installed") =>
    Array.from({ length: n }, (_, i) => ({ kind: "toolkit", name: `t${i}`, state }));
  assert.equal(
    packageSummary(pkg("control", { version: "0.3.0", addons: addons(4), examples: 3 })),
    "0.3.0 · 4 add-ons · 3 examples",
  );
  assert.equal(packageSummary(pkg("julixplot", { version: "0.4.1", addons: addons(1) })), "0.4.1 · 1 add-on");
  assert.equal(packageSummary(pkg("patio", { addons: [...addons(1, "pending")] })), "0.1.0 · 1 add-on waiting");
  assert.equal(packageSummary(pkg("x", { examples: 1 })), "0.1.0 · 1 example");
});

test("a row's end: the step it is on, else with its app, else the newer version, else waiting", () => {
  assert.deepEqual(rowEnd(pkg("a", { step: "checking it fits…", update: "0.2.0" })), {
    kind: "step",
    text: "checking it fits…",
  });
  assert.deepEqual(rowEnd(pkg("a", { pinnedBy: { app: "julix", label: "Julix" }, update: "0.2.0" })), {
    kind: "app",
    text: "with Julix",
    app: "julix",
  });
  assert.deepEqual(rowEnd(pkg("a", { update: "0.2.0" })), { kind: "update", text: "→ 0.2.0" });
  assert.deepEqual(rowEnd(pkg("a", { addons: [{ kind: "k", name: "n", state: "pending" }] })), {
    kind: "waiting",
    text: "waiting",
  });
  assert.equal(rowEnd(pkg("a")), null);
});

test("the tabs and their counts: updates skip what comes with an app; Available and Developer have none", () => {
  const tabs = packageTabs({
    installed: [
      pkg("a", { update: "0.2.0" }),
      pkg("b", { pinnedBy: { app: "julix", label: "Julix" }, update: "0.5.0" }),
      pkg("c"),
    ],
    waiting: 2,
  });
  assert.deepEqual(
    tabs.map((t) => [t.id, t.label, t.count]),
    [
      ["installed", "Installed", 3],
      ["available", "Available", undefined],
      ["updates", "Updates", 1],
      ["waiting", "Waiting", 2],
      ["developer", "Developer", undefined],
    ],
  );
});

test("search: by name, description, or an example's name; a name match first", () => {
  const index = [
    pkg("robotics-lab", { description: "Kinematics and an LQR balance demo" }),
    pkg("control", { description: "Control design", exampleNames: ["lqr-cart"] }),
    pkg("lqr", { description: "Linear quadratic" }),
    pkg("mpc", { description: "Model predictive control" }),
  ];
  assert.deepEqual(
    searchPackages(index, "lqr").map((p) => p.name),
    ["lqr", "robotics-lab", "control"],
  );
  assert.deepEqual(
    searchPackages(index, "  ").map((p) => p.name),
    ["robotics-lab", "control", "lqr", "mpc"],
    "nothing typed: all",
  );
});

test("a licence in words: free and its licence; a paid one's edition", () => {
  assert.equal(licenceWords({ license: "GPL-3.0-only" }), "Free · GPL-3.0");
  assert.equal(licenceWords({ license: "MIT" }), "Free · MIT");
  assert.equal(licenceWords({}), "Free");
  assert.equal(licenceWords({ license: "LicenseRef-Paperboat-Commercial", entitlement: "paperboatlab/x" }), "Pro");
});

test("a registry searched: the name exactly first, then a name starting with it, holding it, then the words (QA 0.3.1)", () => {
  const items = [
    { name: "AixLib", description: "Modelica library for building simulation" },
    { name: "ModelicaTest", note: "tests" },
    { name: "ExternalMedia", description: "for Modelica" },
    { name: "Modelica", description: "The Modelica Standard Library" },
    { name: "BuildingsModelica" },
    { name: "Other" },
  ];
  assert.deepEqual(
    searchRegistry(items, " modelica ").map((i) => i.name),
    ["Modelica", "ModelicaTest", "BuildingsModelica", "AixLib", "ExternalMedia"],
  );
  assert.equal(searchRegistry(items, "").length, 6);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  byMenu,
  searchCommand,
  EXAMPLES_TO_INSTALL,
  exampleCommands,
  exampleFromUrl,
  exampleLine,
  examplePackage,
  installOffer,
  offeredAddons,
} from "../src/commands/commands.ts";
import { rank } from "../src/commands/rank.ts";

test("examples: Open example: <name> in the command search only, each opening its id", () => {
  const opened: string[] = [];
  const ex = { app: "simplicial", kind: "simplicial", description: "d", path: "/p" };
  const cmds = exampleCommands(
    [
      { ...ex, id: "simplicial/09-modular-synth-cpp", name: "09 Modular Synth" },
      { ...ex, id: "simplicial/10-train", name: "10 Train" },
    ],
    (id) => opened.push(id),
  );
  assert.deepEqual(
    cmds.map((c) => c.label),
    ["Open example: 09 Modular Synth", "Open example: 10 Train"],
  );
  assert.deepEqual(byMenu(cmds, [{ id: "file", label: "File" }]), []);
  rank(cmds, "example synth", (c) => [c.label])[0].run();
  assert.deepEqual(opened, ["simplicial/09-modular-synth-cpp"]);
});

test("a package's examples (paperboat#296): the package as meta; one you don't have after the rest, offered", () => {
  const opened: string[] = [],
    offered: string[] = [];
  const ex = { app: "simplicial", kind: "simplicial", description: "d", path: "/p" };
  const cmds = exampleCommands(
    [
      {
        ...ex,
        id: "optimization/beam",
        name: "Beam sizing",
        source: "package",
        package: "optimization",
        version: "0.2.0",
      },
      {
        ...ex,
        id: "simplicial/01-thermostat",
        name: "Smart thermostat",
        source: "examples",
        package: null,
        version: null,
      },
      { ...ex, id: "local/tank", name: "Water tank", source: "local", package: null },
      {
        ...ex,
        id: "control/lqr-cart",
        name: "LQR cart",
        path: null,
        source: "index",
        package: "control",
        version: "0.4.0",
        index: "paperboatlab",
      },
      {
        ...ex,
        id: "optimization/beam",
        name: "Beam sizing",
        path: null,
        source: "index",
        package: "optimization",
        version: "0.3.0",
      }, // installed already
    ],
    (id) => opened.push(id),
    (e) => offered.push(e.id),
  );
  assert.deepEqual(
    cmds.map((c) => [c.label, c.meta, c.group]),
    [
      ["Open example: Beam sizing", "optimization", "examples"],
      ["Open example: Smart thermostat", undefined, "examples"],
      ["Open example: Water tank", "local", "examples"],
      ["Open example: LQR cart", "installs control 0.4.0", EXAMPLES_TO_INSTALL],
    ],
  );
  cmds[3].run();
  cmds[0].run();
  assert.deepEqual([opened, offered], [["optimization/beam"], ["control/lqr-cart"]]);
  // without an offer, one you don't have isn't listed: nothing could open it
  assert.equal(
    exampleCommands(
      [{ ...ex, id: "control/lqr-cart", name: "LQR cart", source: "index", package: "control" }],
      () => {},
    ).length,
    0,
  );
  assert.equal(
    exampleLine({ source: "index", package: "control" }),
    "Installs the package control, then opens the example",
  );
  assert.equal(exampleLine({ source: "package", package: "control" }), undefined);
  assert.equal(examplePackage({ package: "optimization", version: "0.2.0" }), "optimization 0.2.0");
  assert.equal(examplePackage({ package: null, version: null }), undefined);
});

test("installOffer: example open --json's install, when the example's package isn't installed", () => {
  assert.deepEqual(
    installOffer({ install: { package: "control", version: "0.4.0", command: "paperboat package install control" } }),
    { package: "control", version: "0.4.0", command: "paperboat package install control" },
  );
  for (const no of [undefined, null, {}, { install: "x" }, { install: { package: 1, command: "c" } }])
    assert.equal(installOffer(no), undefined);
});

test("offeredAddons: what a package adds, from its install's dry run; examples in one line, what wouldn't come left out", () => {
  const plan = {
    dry_run: true,
    addons: [
      {
        kind: "toolkit",
        name: "optimization",
        state: "install",
        handler: { by: "app simplicial", label: "Simplicial toolkit" },
      },
      {
        kind: "julia-package",
        name: "JulixOptim",
        state: "install",
        handler: { by: "runtime julia", label: "Julia package" },
      },
      { kind: "example", name: "optimization/beam", state: "install" },
      { kind: "example", name: "optimization/plan", state: "pending" },
      { kind: "nobody", name: "x", state: "skipped" },
      { kind: "later", name: "y", state: "pending" },
    ],
  };
  assert.deepEqual(offeredAddons(plan), [
    { what: "Simplicial toolkit", name: "optimization" },
    { what: "Julia package", name: "JulixOptim" },
    { what: "later", name: "y" },
    { what: "Examples", name: "2" },
  ]);
  assert.deepEqual(offeredAddons(null), []);
  assert.deepEqual(offeredAddons({ addons: "no" }), []);
});

test("exampleFromUrl: what paperboat example open put in the URL (paperboat#75)", () => {
  assert.equal(exampleFromUrl(""), null);
  assert.equal(exampleFromUrl("?open=a.jl"), null);
  assert.deepEqual(exampleFromUrl("?example=julix/01-numerics&name=01%20Numerics&to=/home/me/my%20work"), {
    id: "julix/01-numerics",
    name: "01 Numerics",
    to: "/home/me/my work",
  });
  assert.deepEqual(exampleFromUrl("?example=hubs/lab"), { id: "hubs/lab", name: "hubs/lab" });
});

test("Search… is in Help, and first there wherever the registry has it", () => {
  const own = (id: string, menu: string) => ({ id, label: id, menu, group: "docs", run: () => {} });
  const [help] = byMenu(
    [own("help.docs", "help"), own("help.about", "help"), searchCommand(() => {})],
    [{ id: "help", label: "Help" }],
  );
  assert.deepEqual(
    help.items.map((c) => c.id),
    ["view.search", "help.docs", "help.about"],
  );
});

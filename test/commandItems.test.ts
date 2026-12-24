// Ctrl K's rows from an app's commands: what every app shares, and what each says for itself (paperboat-ui#670).

import assert from "node:assert/strict";
import { test } from "node:test";
import { commandItems, exampleFooter, firstSteps } from "../src/commands/commandItems.ts";
import { oneRowPerId } from "../src/commands/commandWords.ts";
import { exampleCommands, searchCommand, type Command, type Example } from "../src/commands/commands.ts";

const none = () => {};
const menus = [
  { id: "file", label: "File" },
  { id: "view", label: "View" },
  { id: "help", label: "Help" },
];
const command = (id: string, label: string, menu: string, more: Partial<Command> = {}): Command => ({
  id,
  label,
  menu,
  group: "x",
  run: none,
  ...more,
});
const example: Example = { id: "opt/beam", app: "solid", kind: "flow", name: "Beam", description: "", path: null };
const missing: Example = { ...example, source: "index", package: "opt", version: "0.2.0" };

test("a command is a row with its words, its menu, its key and why it can't run", () => {
  const save = command("file.save", "Save", "file", {
    alias: ["write"],
    description: "Writes the open part.",
    shortcut: "Ctrl S",
    enabled: () => false,
    why: "open a part first",
    first: "file.new",
    on: ["part"],
    meta: "3 files",
    icon: "a-settings",
  });
  assert.deepEqual(commandItems([save], menus), [
    {
      id: "file.save",
      label: "Save",
      alias: ["write"],
      description: "Writes the open part.",
      group: "Commands",
      icon: "a-settings",
      menu: "File",
      detail: "3 files",
      shortcut: "Ctrl S",
      disabled: true,
      why: "open a part first",
      first: "file.new",
      on: ["part"],
      run: none,
    },
  ]);
});

test("Help's commands and the examples to install have their headings; a quiet command is no row", () => {
  const rows = commandItems(
    [
      command("a", "A", "file"),
      command("help.docs", "Docs", "help"),
      searchCommand(none),
      ...exampleCommands([missing], none, none),
    ],
    menus,
  );
  assert.deepEqual(
    rows.map((r) => [r.id, r.group, r.icon]),
    [
      ["a", "Commands", "command"],
      ["help.docs", "Help", "command"],
      ["example:opt/beam", "Examples in packages to install", "command"],
    ],
  );
});

test("an app says its own words, heading and icon, and nothing where the usual ones are right", () => {
  const rows = commandItems(
    [
      command("view.dark", "Dark", "view", { group: "theme" }),
      command("cell.jl", "Insert Julia cell", "file"),
      command("b", "B", "help"),
    ],
    menus,
    {
      label: (c) => (c.group === "theme" ? `Theme: ${c.label}` : undefined),
      group: (c) => (c.label.startsWith("Insert ") ? "Insert" : undefined),
      icon: (c) => (c.menu === "view" ? "go" : undefined),
    },
  );
  assert.deepEqual(
    rows.map((r) => [r.label, r.group, r.icon]),
    [
      ["Theme: Dark", "Commands", "go"],
      ["Insert Julia cell", "Insert", "command"],
      ["B", "Help", "command"],
    ],
  );
});

test("a submenu's entries are rows of their own, with the app's words for each", () => {
  const ran: string[] = [];
  const entry = (id: string, label: string, why?: string) => ({
    id,
    label,
    disabled: !!why,
    why,
    run: () => ran.push(id),
  });
  const theme = command("view.theme", "Theme", "view", {
    sub: [
      { note: "every app" },
      entry("theme.dark", "Dark"),
      "-",
      entry("theme.high", "High contrast", "not on this screen"),
    ],
  });
  const words = { "theme.dark": { alias: ["night"], description: "Light words on a dark ground." } };
  const rows = commandItems(oneRowPerId([theme], words), menus);
  assert.deepEqual(
    rows.map((r) => [r.id, r.label, r.menu, r.alias, r.description, !!r.disabled, r.why]),
    [
      ["theme.dark", "Theme Dark", "View", ["night"], "Light words on a dark ground.", false, undefined],
      ["theme.high", "Theme High contrast", "View", undefined, undefined, true, "not on this screen"],
    ],
  );
  rows[0].run();
  assert.deepEqual(ran, ["theme.dark"]);
  // the menu that can't be opened now: none of its entries can run, each says why
  const shut = commandItems([{ ...theme, enabled: false, why: "no window" }], menus, {
    label: (c, of) => of && `${of.label}: ${c.label}`,
  });
  assert.deepEqual(
    shut.map((r) => [r.label, r.disabled, r.why]),
    [
      ["Theme: Dark", true, "no window"],
      ["Theme: High contrast", true, "no window"],
    ],
  );
});

test("the first steps are those of the app's list that can run now, in its order", () => {
  const items = commandItems(
    [command("a", "A", "file"), command("b", "B", "file", { enabled: false }), command("c", "C", "file")],
    menus,
  );
  assert.deepEqual(firstSteps(["c", "gone", "b", "a"], items), ["c", "a"]);
});

test("the line of help says what Enter does with an example of a package you don't have, and nothing of another row", () => {
  const [row] = commandItems(exampleCommands([missing], none, none), menus);
  assert.equal(exampleFooter([missing], row), "Installs the package opt, then opens the example");
  assert.equal(exampleFooter([missing], { ...row, group: "Commands" }), undefined);
  assert.equal(exampleFooter([{ ...missing, source: "local" }], row), undefined);
  assert.equal(exampleFooter([missing], undefined), undefined);
});

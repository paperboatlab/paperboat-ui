// The kit's commands' other words and sentences, what an app adds to them, and what the guide's list carries.

import assert from "node:assert/strict";
import { test } from "node:test";
import { screenshotCommands } from "../src/annotate/screenshotModel.ts";
import { oneRowPerId, withKitWords } from "../src/commands/commandWords.ts";
import { exampleCommands, type Command } from "../src/commands/commands.ts";
import { indexRows, searchRows } from "../src/commands/searchEngine.ts";
import { editorKeyCommands } from "../src/editor/settings.ts";
import { keepCommand } from "../src/editor/tabs.ts";
import { commandsExport, docsExport } from "../src/export/docs.ts";
import { helpCommand } from "../src/help/helpModel.ts";
import { focusCommand } from "../src/layout/focusMode.ts";
import { hubCommands } from "../src/workspace/switch.ts";
import { fileMenu } from "../src/workspace/workspaceModel.ts";

const none = () => {};
const files = (noun: string) =>
  fileMenu({
    noun,
    workspace: null,
    file: true,
    hubs: true,
    recent: [],
    onNew: none,
    onOpenFile: none,
    onOpenFolder: none,
    onConnect: none,
    onSave: none,
    onSaveAs: none,
    onCloseFile: none,
    onCloseWorkspace: none,
    onSettings: none,
  });
// every command the kit makes that the search lists
const kit: Command[] = [
  ...files("flow"),
  ...editorKeyCommands({ keymap: "standard" } as Parameters<typeof editorKeyCommands>[0], none),
  ...hubCommands({ onFiles: none, onSwitch: none }),
  focusCommand({ on: false, onToggle: none }),
  ...screenshotCommands({ onAnnotate: none, onCopy: none, onRetake: none }),
  helpCommand(none),
  keepCommand({ current: null, preview: null }, none),
].filter((c) => !c.quiet);

test("every command the kit makes says what it does and has other words for it", () => {
  for (const c of kit) {
    assert.ok(c.description && c.description.length <= 80, `${c.id}: ${c.description}`);
    const alias = c.alias ?? [];
    assert.ok(alias.length >= 4 && alias.length <= 8, `${c.id}: ${alias.length} words`);
    assert.equal(new Set(alias).size, alias.length, c.id);
    for (const a of alias) assert.ok(a.length <= 24, `${c.id}: ${a}`);
  }
  assert.equal(kit.find((c) => c.id === "file.new")!.description, "Starts a new, empty flow.");
});

test("the kit's commands are found by their other words", () => {
  const ix = indexRows(kit.map((c) => ({ ...c, name: c.label })));
  for (const [typed, id] of [
    ["preferences", "file.settings"],
    ["write", "file.save"],
    ["duplicate", "file.saveAs"],
    ["zen", "view.focus"],
    ["sidebar", "hub.files"],
    ["print screen", "screenshot.copy"],
    ["manual", "help"],
  ])
    assert.equal(searchRows(ix, typed)[0]?.row.id, id, typed);
});

test("an app adds words to a command and says its sentence its own way, by its id", () => {
  const commands = files("flow");
  const rows = oneRowPerId([
    ...commands,
    { id: "file.save", alias: ["write station", "write"], description: "Writes the open flow." },
    { id: "file.nowhere", alias: ["lost"] },
  ]);
  assert.deepEqual(
    rows.map((c) => c.id),
    commands.map((c) => c.id),
  );
  const save = rows.find((c) => c.id === "file.save")!;
  // the app's own first, so that they are among the 8 that count; each once
  assert.deepEqual(save.alias, ["write station", "write", "keep changes", "store", "save changes"]);
  assert.equal(save.description, "Writes the open flow.");
  assert.equal(save.label, "Save");
  assert.equal(rows[0], commands[0]); // a row nothing adds to is the command itself
});

test("a row whose id is no kit command's is left as it is, whatever the id", () => {
  for (const id of ["constructor", "toString", "__proto__", "f:help"]) {
    const row = { id, label: id, run: none };
    assert.equal(withKitWords(row), row, id);
  }
});

test("two commands of one id are one row: the first runs", () => {
  const ran: string[] = [];
  const command = (by: string, alias: string): Command => ({
    id: "x.go",
    label: `Go (${by})`,
    menu: "view",
    group: "x",
    alias: [alias],
    run: () => ran.push(by),
  });
  const rows = oneRowPerId([command("first", "one"), command("second", "two")]);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].alias, ["two", "one"]);
  rows[0].run();
  assert.deepEqual(ran, ["first"]);
});

test("the guide's list of commands carries their words, sentence, what they need picked and what comes first", () => {
  const menus = [{ id: "run", label: "Run" }];
  const save: Command = {
    id: "results.save",
    label: "Save results…",
    menu: "run",
    group: "run",
    alias: ["export data"],
    description: "Writes what the last run recorded.",
    on: ["block"],
    first: "run.start",
    run: none,
  };
  // a kit command an app lists by hand, with no words of its own
  const shot: Command = { id: "screenshot.copy", label: "Copy a picture", menu: "run", group: "run", run: none };
  const [a, b] = commandsExport("app", "1", [save, shot], menus).commands;
  assert.deepEqual(a, {
    id: "results.save",
    label: "Save results…",
    menu: ["Run"],
    keys: [],
    description: "Writes what the last run recorded.",
    alias: ["export data"],
    on: ["block"],
    first: "run.start",
  });
  assert.equal(b.description, "Copies a picture of the window to the clipboard.");
  assert.ok(b.alias?.includes("print screen"));
  // and the commands the kit adds to an app's export have theirs
  const all = JSON.parse(
    docsExport({ app: "app", version: "1", commands: [], menus, ids: [], messages: [] })["commands.json"],
  );
  assert.ok(all.commands.every((c: { description?: string; alias?: string[] }) => c.description && c.alias));
});

test("an example's command says its sentence", () => {
  const example = { id: "e", app: "a", kind: "flow", name: "Ball", path: null };
  const [c] = exampleCommands([{ ...example, description: "A ball that bounces." }], none);
  assert.equal(c.description, "A ball that bounces.");
  assert.equal(exampleCommands([{ ...example, description: "" }], none)[0].description, undefined);
});

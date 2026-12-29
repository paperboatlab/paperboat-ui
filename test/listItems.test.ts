// Ctrl K's rows from Paperboat's list (src/commands/listItems.ts): what other apps offer and what is not installed, what
// each says a click does, what a guest of a shared hub gets, and the order beside the app's own rows. The rows are of a
// made-up Paperboat with an app, a package and a runtime the kit has never heard of.
import assert from "node:assert/strict";
import { test } from "node:test";
import { listItems, listRowsOf, type ListItemsOptions, type ListRow, type Use } from "../src/commands/listItems.ts";
import { enterWord, helpText, NOT_INSTALLED, panelRows } from "../src/commands/panel.ts";
import type { SearchItem } from "../src/commands/Search.tsx";
import { findItems, indexItems } from "../src/commands/searchList.ts";

const row = (id: string, label: string, installed: boolean, more: Partial<ListRow> = {}): ListRow => ({
  id,
  kind: id.slice(0, id.indexOf(":")),
  label,
  description: "",
  alias: [],
  installed,
  ...more,
});
const ROWS: ListRow[] = [
  row("app:flow", "Flow", true, { description: "Block diagrams." }),
  row("app:cad", "Cad", true, { description: "Solids from sketches." }),
  row("app:notes", "Notes", false),
  row("runtime:lua", "Lua", true),
  row("runtime:rust", "Rust", false, { package: "rust", alias: ["rs", "cargo"] }),
  row("package:control", "control", false, { package: "control", description: "Filters and observers." }),
  row("block:control/kalman", "kalman", false, { package: "control", alias: ["state estimator"] }),
  row("package:solver", "solver", false, { package: "solver" }),
  row("toolkit:solver/solver", "Solver", false, { package: "solver" }),
  row("block:tank/level", "level", true, { package: "tank" }),
  row("example:flow/01-step", "01 Step", true, { app: "flow" }),
  row("example:cad/01-bracket", "01 Bracket", true, { app: "cad" }),
  row("example:solver/beam", "beam", false, { app: "cad", package: "solver" }),
  row("example:notes/01-hub", "01 Hub", true, { app: "notes" }),
];
const did: string[] = [];
const BLOCK: Use = {
  is: "a block",
  verb: "add",
  doing: "Adding…",
  does: "adds the block",
  icon: "a-flow",
  run: () => {},
};
const options = (more: Partial<ListItemsOptions> = {}): ListItemsOptions => ({
  app: "flow",
  openApp: (app) => did.push(`app ${app}`),
  showApps: (app) => did.push(`apps at ${app}`),
  openExample: (id) => did.push(`example ${id}`),
  offerExample: (o) => did.push(`offer ${o.id} of ${o.package}`),
  install: (o) => did.push(`install ${o.package} for ${o.row.id}${o.use ? ` then ${o.use.verb}` : ""}`),
  ...more,
});
const said = (it: SearchItem) => [it.group, it.label, it.detail, enterWord(it), it.note].join(" | ");

test("each row says what it is, where it is from and what Enter does", () => {
  const items = listItems(ROWS, options({ uses: { block: BLOCK } }));
  assert.deepEqual(items.map(said), [
    "Apps | Cad |  | open | ",
    "Not installed | Notes | app | open Paperboat | Opens Paperboat, where you install it",
    "Not installed | Rust | package rust | install | Installs the package rust",
    "Not installed | control | package | install | Installs the package control",
    "Not installed | kalman | package control | install and add | Installs the package control, then adds the block",
    "Not installed | solver | package | install | Installs the package solver",
    "Commands | Open example: 01 Bracket | Cad | open | Opens in Cad",
    "Not installed | Open example: beam | package solver | install and open | Installs the package solver, then opens the example in Cad",
  ]);
  assert.equal(
    said(listItems(ROWS, options({ launcher: true })).find((it) => it.id === "app:notes")!),
    "Not installed | Notes | app | show | Shows it in Apps, where you install it",
  );
  assert.equal(helpText(items[3]), "Filters and observers.");
  assert.equal(items.find((it) => it.id === "block:control/kalman")?.icon, "a-flow");
});

test("one that can't be installed on this computer yet says what is missing, and Enter shows it", () => {
  const why = "control is built on this computer, and CMake isn't here: sudo dnf install cmake";
  const rows = ROWS.map((r) => (r.package === "control" || r.id === "example:solver/beam" ? { ...r, why } : r));
  const items = listItems(rows, options({ uses: { block: BLOCK } }));
  for (const id of ["package:control", "block:control/kalman", "example:solver/beam"]) {
    const it = items.find((x) => x.id === id)!;
    assert.deepEqual([it.group, enterWord(it), it.note], [NOT_INSTALLED, "show", `Can't be installed yet: ${why}`], id);
  }
  assert.equal(enterWord(items.find((x) => x.id === "package:solver")!), "install", "the others as before");
});

test("this app, its own examples, what is installed and an example of an app that isn't are no rows", () => {
  const ids = listItems(ROWS, options()).map((it) => it.id);
  for (const id of ["app:flow", "example:flow/01-step", "runtime:lua", "block:tank/level", "example:notes/01-hub"])
    assert.ok(!ids.includes(id), id);
  assert.ok(!ids.includes("toolkit:solver/solver"), "the one thing in a package of its name is that package's row");
});

test("choosing one does its step; in an app that can't use the thing, its package alone is installed", () => {
  did.length = 0;
  for (const it of listItems(ROWS, options())) it.run();
  assert.deepEqual(did, [
    "app cad",
    "apps at notes",
    "install rust for runtime:rust",
    "install control for package:control",
    "install control for block:control/kalman",
    "install solver for package:solver",
    "example cad/01-bracket",
    "offer solver/beam of solver",
  ]);
  did.length = 0;
  const cell: Use = { ...BLOCK, is: "a cell", verb: "insert", label: (r) => `Insert ${r.label} cell` };
  const rust = listItems(ROWS, options({ uses: { runtime: cell } })).find((it) => it.id === "runtime:rust")!;
  assert.deepEqual([rust.label, enterWord(rust)], ["Insert Rust cell", "install and insert"]);
  rust.run();
  assert.deepEqual(did, ["install rust for runtime:rust then insert"]);
});

test("a guest gets the other apps shared in the hub and nothing else, whatever the list says", () => {
  const guest = (apps: string[], rows = ROWS) =>
    listItems(rows, options({ uses: { block: BLOCK }, guest: { apps } })).map((it) => it.id);
  assert.deepEqual(guest([]), []);
  assert.deepEqual(guest(["cad", "flow"]), ["app:cad"]);
  assert.deepEqual(guest(["notes"]), ["app:notes"], "shared by the host: it opens there, installed or not");
  assert.deepEqual(
    guest(
      ["cad"],
      ROWS.filter((r) => r.kind !== "app"),
    ),
    [],
  );
});

test("the app's own row goes first where both fit as well, and three rows of what isn't installed are the last", () => {
  const own: SearchItem[] = [
    { id: "b:level", label: "control", group: "Blocks", run: () => {} },
    { id: "f:notes.md", label: "Notes", group: "Files", run: () => {} },
  ];
  const many = Array.from({ length: 6 }, (_, i) =>
    row(`block:control/notes_${i}`, `notes ${i}`, false, { package: "control" }),
  );
  const items = [...listItems([...ROWS, ...many], options({ uses: { block: BLOCK } })), ...own];
  const typed = (q: string) =>
    panelRows({ items, found: findItems(indexItems(items), items, q) }).map((r) => `${r.group}/${r.it.label}`);
  assert.deepEqual(typed("control").slice(0, 2), ["Blocks/control", "Not installed/control"]);
  assert.equal(typed("cad")[0], "Apps/Cad");
  assert.ok(typed("cad").includes("Commands/Open example: 01 Bracket"), "an example by its app's name");
  assert.ok(typed("control").includes("Not installed/kalman"), "a block by its package's name");
  const notes = typed("notes");
  assert.equal(notes[0], "Files/Notes");
  assert.deepEqual(notes.slice(1), ["Not installed/Notes", "Not installed/notes 0", "Not installed/notes 1"]);
  assert.deepEqual(typed("state estimator"), ["Not installed/kalman"]);
});

test("an answer that is no list has no rows, and what is no row in one is left out", () => {
  const older = { error: "no command 'list' · paperboat help lists them", msg: "paperboat.msg.no-command" };
  for (const answer of [older, undefined, null, "", { rows: ROWS }]) assert.deepEqual(listRowsOf(answer), []);
  assert.deepEqual(listRowsOf([ROWS[0], null, 4, { id: "x" }, { ...ROWS[1], installed: "yes" }]), [ROWS[0]]);
  assert.equal(NOT_INSTALLED, "Not installed");
});

// The docs export (docs/export.md): the JSON the docs build reads, made from the app's command list, the settings
// schema and the message catalogue; the help ids F1 and Learn more open; a toast's Learn more. Dialog and Panel
// driven in jsdom.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import {
  commandsExport,
  docsExport,
  helpIdProblems,
  keysExport,
  kitCommands,
  keysOf,
  macKeys,
  messagesExport,
  settingsExport,
} from "../src/export/docs.ts";
import { F1_DOES, HELP_DOCS, helpAtFocus, helpCommand, helpUrl, helpIdAt } from "../src/help/helpModel.ts";
import { runDocsExport, staleExport, writeExport } from "../src/export/files.js";
import { KIT_MESSAGES, fillMessage, messageToast, type MessageSpec } from "../src/feedback/catalogue.ts";
import { copiedToast, failedToast } from "../src/feedback/toastModel.ts";
import { FONT_SIZES } from "../src/settings/editorChoices.ts";
import { searchCommand, type Command } from "../src/commands/commands.ts";
import { fileMenu } from "../src/workspace/workspaceModel.ts";

const none = () => {};
const menus = [
  { id: "edit", label: "Edit" },
  { id: "kernel", label: "Kernel" },
];
const commands: Command[] = [
  { id: "edit.redo", label: "Redo", menu: "edit", group: "h", shortcut: "Ctrl Shift Z", run: none },
  {
    id: "kernel.run",
    label: "Run the script",
    menu: "kernel",
    group: "run",
    shortcut: "F5, Ctrl Shift Enter",
    when: "a .jl script is open",
    run: none,
  },
  {
    id: "kernel.bp",
    label: "Toggle breakpoint",
    menu: "kernel",
    group: "keys",
    shortcut: "F9",
    where: "editor",
    run: none,
  },
  { id: "files.make", label: "Make a package from these…", menu: "files", group: "files", run: none },
  searchCommand(none),
];

test("keys: one entry per key, its Mac form, its menu and where it works; the kit's say so", () => {
  assert.deepEqual(keysOf({ shortcut: "F5, Ctrl Shift Enter" }), ["F5", "Ctrl Shift Enter"]);
  assert.deepEqual(keysOf({ shortcut: "Ctrl ," }), ["Ctrl ,"]);
  assert.equal(macKeys("Ctrl Alt B"), "⌘ Option B");
  assert.equal(macKeys("Shift F11"), "Shift F11");
  const k = keysExport("julix", "0.3.0", commands, menus);
  assert.equal(k.schema, "paperboat-keys/1");
  assert.deepEqual(
    k.keys.map((e) => e.keys),
    ["Ctrl Shift Z", "F5", "Ctrl Shift Enter", "F9", "Ctrl K"],
  );
  assert.deepEqual(k.keys[0], {
    keys: "Ctrl Shift Z",
    mac: "⌘ Shift Z",
    command: "edit.redo",
    label: "Redo",
    menu: "Edit",
    where: "window",
  });
  assert.equal(k.keys[3].where, "editor");
  assert.equal(k.keys[4].from, "kit");
  assert.equal(k.keys[4].menu, null);
  // F1 does more than Help…: its entry says what, as Settings › Shortcuts does
  const f1 = keysExport("julix", "0.3.0", [helpCommand(() => {})], [{ id: "view", label: "View" }]).keys[0];
  assert.deepEqual([f1.keys, f1.label, f1.does], ["F1", "Help…", F1_DOES]);
  assert.ok(!("does" in k.keys[0]), "a key that just runs its command says nothing more");
});

test("commands: what Ctrl K lists, its menu path, keys and when; the quiet ones left out", () => {
  const c = commandsExport("julix", "0.3.0", commands, menus).commands;
  assert.deepEqual(
    c.map((x) => x.id),
    ["edit.redo", "kernel.run", "kernel.bp", "files.make"],
  );
  assert.deepEqual(c[1], {
    id: "kernel.run",
    label: "Run the script",
    menu: ["Kernel"],
    keys: ["F5", "Ctrl Shift Enter"],
    when: "a .jl script is open",
  });
  assert.deepEqual(c[3].menu, []);
  const file = commandsExport(
    "julix",
    "0",
    fileMenu({
      noun: "script",
      workspace: null,
      file: false,
      hubs: false,
      recent: [],
      onNew: none,
      onOpenFile: none,
      onOpenFolder: none,
      onSave: none,
      onSaveAs: none,
      onCloseFile: none,
      onCloseWorkspace: none,
      onSettings: none,
    }),
    [{ id: "file", label: "File" }],
  ).commands;
  assert.ok(file.every((x) => x.from === "kit"));
  assert.equal(file.find((x) => x.id === "file.save")?.when, "a file is open");
});

test("commands under a group's heading in the bar have it in their menu path (paperboat-ui#266)", () => {
  const view = [{ id: "view", label: "View" }];
  const grouped: Command[] = [
    { id: "view.files", label: "Files", menu: "view", group: "panels", run: none },
    { id: "view.light", label: "Light", menu: "view", group: "theme", run: none },
    { id: "theme.nowhere", label: "Dark", menu: "gone", group: "theme", run: none },
  ];
  const made = docsExport({
    app: "julix",
    version: "0",
    commands: grouped,
    menus: view,
    groupTitles: { theme: "Theme" },
    ids: [],
    messages: [],
    kitCommands: false,
  });
  assert.deepEqual(
    JSON.parse(made["commands.json"]).commands.map((c: { menu: string[] }) => c.menu),
    [["View"], ["View", "Theme"], []],
  );
});

test("settings: every app's and the app's own page, with type, values or range, owner and when it applies", () => {
  const s = settingsExport("julix", "0.3.0", { julix: "Julix" }).settings;
  assert.ok(s.some((x) => x.key === "theme") && s.some((x) => x.key === "editor.keymap"));
  assert.ok(!s.some((x) => x.key.startsWith("malachite.") || x.key.startsWith("launcher.")));
  const size = s.find((x) => x.key === "editor.fontSize")!;
  // what Settings › Editor offers, the one list (editorChoices.ts): no range the pane doesn't offer
  assert.deepEqual(
    [size.type, size.default, size.values, size.labels, size.range, size.app, size.page, size.applies],
    ["number", 12.5, [...FONT_SIZES], FONT_SIZES.map((n) => `${n} px`), undefined, "all", "Editor", "now"],
  );
  const m = settingsExport("malachite", "0", { malachite: "Malachite" }).settings.find(
    (x) => x.key === "malachite.files",
  )!;
  assert.deepEqual(
    [m.app, m.page, m.values, m.labels],
    ["malachite", "Malachite", ["important", "all"], ["Important", "All"]],
  );
});

test("settings: what a click on another app's file does is listed only for an app with the preview", () => {
  const listed = (preview?: boolean) =>
    (
      JSON.parse(
        docsExport({ app: "julix", version: "0", commands: [], menus: [], ids: [], messages: [], preview })[
          "settings.json"
        ],
      ).settings as { key: string }[]
    ).map((s) => s.key);
  assert.ok(listed(true).includes("otherFiles"));
  for (const without of [listed(), listed(false)]) {
    assert.ok(!without.includes("otherFiles"));
    assert.ok(without.includes("open") && without.includes("keepMinutes"));
  }
});

test("settings: an app without a code editor leaves the Editor page out", () => {
  const keys = settingsExport("simplicial", "1.0.0", { simplicial: "Simplicial", editor: false }).settings.map(
    (s) => s.key,
  );
  assert.ok(keys.includes("theme") && keys.includes("simplicial.minimap"));
  assert.ok(!keys.some((k) => k.startsWith("editor.")));
});

const msg: MessageSpec = {
  id: "julix.msg.save-failed",
  level: "error",
  from: "page",
  title: "Couldn't save {name}",
  detail: "{error} · the text stays",
  params: { name: "the file", error: "why" },
  meaning: "m",
  fix: "f",
};

test("messages: the words filled in, the toast's state by level, Learn more on the docs' page", () => {
  assert.equal(fillMessage("Couldn't save {name}: {nope}", { name: "a.jl" }), "Couldn't save a.jl: {nope}");
  assert.deepEqual(messageToast(msg, { name: "a.jl", error: "disk full" }, { app: "julix", version: "0.3.0" }), {
    title: "Couldn't save a.jl",
    detail: "disk full · the text stays",
    state: "failed",
    help: `${HELP_DOCS}julix/0.3.0/help/julix.msg.save-failed.html`,
    msg: "julix.msg.save-failed",
  });
  assert.equal(messageToast({ ...msg, level: "info" }).state, undefined);
  const all = messagesExport("julix", "0", [msg], KIT_MESSAGES).messages;
  assert.deepEqual(
    all.slice(0, 3).map((m) => [m.id, m.from]),
    [
      ["julix.msg.save-failed", "page"],
      ["kit.msg.failed", "kit"],
      ["kit.msg.copied", "kit"],
    ],
  );
  assert.ok(all.slice(1).every((m) => m.from === "kit" && m.id.startsWith("kit.msg.")));
  // a value given as null leaves its detail out (a move of several files has no "from")
  const moved = KIT_MESSAGES.find((m) => m.id === "kit.msg.moved")!;
  assert.deepEqual(messageToast(moved, { what: "2 files", where: "src", from: null }), {
    title: "Moved 2 files to src",
    state: "done",
    msg: "kit.msg.moved",
  });
  assert.deepEqual(messageToast(moved, { what: "a.jl", where: "src", from: "a.jl" }), {
    title: "Moved a.jl to src",
    detail: "was a.jl",
    state: "done",
    msg: "kit.msg.moved",
  });
});

test("the kit shows its toasts from its catalogue: no words of their own in the code, every id used, every {value} declared", () => {
  const src = path.join(import.meta.dirname, "../src");
  const files = fs
    .readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && f !== "feedback/catalogue.ts");
  const used = new Set<string>();
  for (const f of files) {
    const text = fs.readFileSync(path.join(src, f), "utf8");
    assert.doesNotMatch(text, /show\??\.?\(\{[^)]*\btitle:\s*[`"']/, `${f}: a toast with its own words`);
    for (const m of text.matchAll(/"(kit\.msg\.[a-z0-9-]+)"/g)) used.add(m[1]);
  }
  for (const m of KIT_MESSAGES) {
    assert.match(m.id, /^kit\.msg\.[a-z0-9]+(-[a-z0-9]+)*$/);
    const holes = new Set([...`${m.title} ${"detail" in m ? m.detail : ""}`.matchAll(/\{(\w+)\}/g)].map((x) => x[1]));
    assert.deepEqual(
      [...holes].sort(),
      Object.keys(("params" in m ? m.params : undefined) ?? {}).sort(),
      `${m.id}: its {values} and params`,
    );
  }
  // failed and copied are made by failedToast and copiedToast (toastModel.ts), which name them by their ids
  assert.deepEqual(
    KIT_MESSAGES.map((m) => m.id).filter((id) => !used.has(id)),
    [],
    "in the catalogue, used nowhere",
  );
});

test("the kit's own toasts say what its catalogue says", () => {
  const [failed, copied] = KIT_MESSAGES;
  assert.deepEqual(failedToast(new Error("no room")), messageToast(failed, { error: "no room" }));
  assert.deepEqual(copiedToast("a/b.jl", "Path"), messageToast(copied, { what: "Path", text: "a/b.jl" }));
  // an error that names its page keeps it
  assert.equal(failedToast(Object.assign(new Error("x"), { help: "https://h" })).help, "https://h");
  // a failure under the app's own title isn't the kit's message: no msg, so no Learn more of the kit's
  assert.equal(failedToast(new Error("x"), "Couldn't save").msg, undefined);
});

test("help ids: the form, the app's own, once each, a parent before its child", () => {
  assert.deepEqual(
    helpIdProblems("julix", [
      { id: "julix.panel.figure" },
      { id: "julix.dialog.settings" },
      { id: "kit.msg.failed" },
      { id: "julix.dialog.settings-shortcuts", parent: "julix.dialog.settings" },
    ]),
    [],
  );
  assert.equal(helpIdProblems("julix", [{ id: "julix.panel.Figure" }]).length, 1);
  assert.equal(helpIdProblems("julix", [{ id: "malachite.panel.notes" }]).length, 1);
  assert.equal(helpIdProblems("julix", [{ id: "julix.panel.files" }, { id: "julix.panel.files" }]).length, 1);
  assert.equal(helpIdProblems("julix", [{ id: "julix.panel.tab", parent: "julix.panel.files" }]).length, 1);
  assert.throws(
    () =>
      docsExport({
        app: "julix",
        version: "0",
        commands: [],
        menus: [],
        ids: [{ id: "julix.thing.x", kind: "panel", title: "X" }],
        messages: [],
      }),
    /help ids/,
  );
  const files = docsExport({
    app: "julix",
    version: "0.3.0",
    commands,
    menus,
    ids: [{ id: "julix.panel.figure", kind: "panel", title: "Figure" }],
    messages: [msg],
  });
  assert.deepEqual(Object.keys(files), [
    "help-ids.json",
    "keys.json",
    "commands.json",
    "settings.json",
    "messages.json",
  ]);
  const ids = JSON.parse(files["help-ids.json"]);
  assert.deepEqual(
    ids.ids.map((e: { id: string; kind: string }) => [e.id, e.kind]),
    [
      ["julix.panel.figure", "panel"],
      ["julix.msg.save-failed", "message"],
    ],
  );
});

test("F1's page: the app, its version (next for a dev build), the id", () => {
  assert.equal(
    helpUrl("julix", "0.3.0", "julix.panel.figure"),
    "https://paperboatlab.org/docs/julix/0.3.0/help/julix.panel.figure.html",
  );
  assert.equal(
    helpUrl("julix", "", "julix.panel.figure"),
    "https://paperboatlab.org/docs/julix/next/help/julix.panel.figure.html",
  );
});

test("the kit's own export is as the code makes it", () => {
  const dir = path.join(import.meta.dirname, "../docs/export");
  for (const f of ["help-ids.json", "keys.json", "commands.json", "settings.json", "messages.json"])
    assert.ok(fs.existsSync(path.join(dir, f)), f);
  execFileSync(process.execPath, [path.join(import.meta.dirname, "../scripts/docs-export.ts"), "--check"], {
    stdio: "pipe",
  });
});

test("--check fails on a changed, a missing or a leftover file, and writes nothing; a write puts it right", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "export-check-"));
  const quiet = { error: console.error, log: console.log };
  console.error = console.log = () => {};
  try {
    const files = { "keys.json": "{}\n", "commands.json": "[]\n" };
    assert.deepEqual(staleExport(dir, files), ["keys.json", "commands.json"]);
    assert.equal(writeExport(dir, files, true), 1);
    assert.deepEqual(fs.readdirSync(dir), [], "--check writes nothing");
    assert.equal(writeExport(dir, files, false), 0);
    assert.equal(writeExport(dir, files, true), 0);
    fs.writeFileSync(path.join(dir, "keys.json"), "{ }\n");
    assert.equal(writeExport(dir, files, true), 1);
    assert.deepEqual(staleExport(dir, files), ["keys.json"]);
    writeExport(dir, files, false);
    fs.writeFileSync(path.join(dir, "old.json"), "{}");
    assert.deepEqual(staleExport(dir, files), ["old.json"]);
    writeExport(dir, files, false);
    assert.deepEqual(fs.readdirSync(dir).sort(), ["commands.json", "keys.json"]);
  } finally {
    Object.assign(console, quiet);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Dialog and Panel carry their help id; F1's target is the nearest around the focus", async () => {
  const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const out = path.join(import.meta.dirname, "../node_modules/.cache/export-test.mjs");
  await build({
    stdin: {
      contents:
        'export { Dialog, Panel, HelpScope, AskDialog, Search, Rail, PageRail, ConsoleWindow } from "./src/index.ts";',
      resolveDir: path.join(import.meta.dirname, ".."),
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    outfile: out,
    jsx: "automatic",
    logLevel: "silent",
  });
  const { Dialog, Panel, HelpScope, AskDialog, Search, Rail, PageRail, ConsoleWindow } = await import(
    pathToFileURL(out).href
  );
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () =>
    root.render(
      h(
        "div",
        null,
        h(Panel, { name: "Figure", help: "julix.panel.figure" }, h("button", { id: "inpanel" }, "Save")),
        h(
          HelpScope,
          { id: "julix.dialog.trash" },
          h(Dialog, { title: "Trash", onClose: none }, h("button", { id: "indialog" }, "Empty")),
        ),
        h(AskDialog, { ask: { title: "Rename", help: "julix.dialog.rename", ok: "Rename", run: none }, onClose: none }),
        h("div", { className: "cm-editor", "data-help": "julix.panel.script" }, h("div", { id: "text" })),
        h(HelpScope, { id: "julix.dialog.search" }, h(Search, { items: [], onClose: none })),
        h(Rail, {
          help: "malachite.panel.rail",
          label: "Pages",
          pages: [{ id: "a", label: "A", icon: "a-station" }],
          page: "a",
          onPage: none,
        }),
        h(PageRail, {
          help: "simplicial.panel.pages",
          label: "Pages",
          pages: [{ id: "a", label: "A", icon: "a-station" }],
          page: "a",
          onPage: none,
        }),
        h(HelpScope, { id: "julix.dialog.console" }, h(ConsoleWindow, { logs: [], onClose: none })),
      ),
    ),
  );
  assert.equal(helpIdAt(document.getElementById("inpanel")), "julix.panel.figure");
  assert.equal(helpIdAt(document.getElementById("indialog")), "julix.dialog.trash");
  assert.ok(host.querySelector('[data-help="julix.dialog.rename"][role="dialog"]'));
  assert.equal(
    helpIdAt(document.getElementById("text"), (el) => !!el.closest(".cm-editor")),
    null,
  );
  assert.equal(helpIdAt(document.body), null);
  assert.ok(host.querySelector('.search-box[data-help="julix.dialog.search"]'));
  // the rails take theirs as a prop (a wrapper would break the window's grid, which finds them as its children);
  // the Console from a HelpScope, as a dialog does
  assert.ok(host.querySelector('nav.rail[data-help="malachite.panel.rail"]'));
  assert.ok(host.querySelector('nav.page-rail[data-help="simplicial.panel.pages"]'));
  assert.ok(host.querySelector('.console-window[data-help="julix.dialog.console"]'));
  // F1: the focused panel's page, opened in the browser; in a place that keeps F1, the app's Help
  const opened: string[] = [];
  let helped = 0;
  window.open = ((u: string) => {
    opened.push(u);
    return null;
  }) as typeof window.open;
  Object.assign(globalThis, { window: dom.window });
  const docs = { app: "julix", version: "next" };
  (document.getElementById("inpanel") as HTMLElement).focus();
  helpAtFocus(docs, () => helped++);
  (document.getElementById("text") as HTMLElement).tabIndex = 0;
  (document.getElementById("text") as HTMLElement).focus();
  helpAtFocus(
    docs,
    () => helped++,
    (el) => !!el.closest(".cm-editor"),
  );
  assert.deepEqual([opened, helped], [["https://paperboatlab.org/docs/julix/next/help/julix.panel.figure.html"], 1]);
  // a Dialog given its own help id after a render without one (and back): its hooks stay in order
  const one = (help?: string) =>
    h(HelpScope, { id: "julix.dialog.trash" }, h(Dialog, { title: "Trash", help, onClose: none }));
  const said: string[] = [],
    error = console.error;
  console.error = (...a: unknown[]) => void said.push(a.map(String).join(" "));
  try {
    await act(async () => root.render(one()));
    await act(async () => root.render(one("julix.dialog.empty-trash")));
    assert.ok(host.querySelector('[data-help="julix.dialog.empty-trash"]'));
    await act(async () => root.render(one()));
    assert.ok(host.querySelector('[data-help="julix.dialog.trash"]'));
  } finally {
    console.error = error;
  }
  assert.deepEqual(
    said.filter((s) => /Hooks/.test(s)),
    [],
  );
  await act(async () => root.unmount());
});

test("runDocsExport writes to <root>/docs/export/, or to `dir` (a repository with two apps' exports)", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-export-dir-"));
  try {
    const entry = 'export const files = { "keys.json": "{}\\n" };';
    assert.equal(await runDocsExport({ root, entry, check: false }), 0);
    assert.equal(fs.readFileSync(path.join(root, "docs/export/keys.json"), "utf8"), "{}\n");
    const dir = path.join(root, "docs/export/launcher");
    assert.equal(await runDocsExport({ root, entry, dir, check: false }), 0);
    assert.equal(fs.readFileSync(path.join(dir, "keys.json"), "utf8"), "{}\n");
    assert.equal(await runDocsExport({ root, entry, dir, check: true }), 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the kit's commands: docsExport adds Screenshot and annotate's itself, once, where the app says (paperboat-ui#281)", () => {
  const made = (o: Partial<Parameters<typeof docsExport>[0]> = {}) => {
    const files = docsExport({ app: "julix", version: "0", commands, menus, ids: [], messages: [], ...o });
    return {
      keys: JSON.parse(files["keys.json"]).keys as { command: string; menu: string | null; from?: string }[],
      listed: JSON.parse(files["commands.json"]).commands as { id: string; from?: string; menu?: string[] }[],
    };
  };
  const shots = ["screenshot.annotate", "screenshot.copy", "screenshot.retake"];
  const { keys, listed } = made();
  // after the app's own, in the kit's order, marked the kit's; none has a key
  assert.deepEqual(
    listed.slice(-3).map((c) => [c.id, c.from]),
    shots.map((id) => [id, "kit"]),
  );
  assert.deepEqual(
    listed.slice(0, -3).map((c) => c.id),
    commands.filter((c) => !c.quiet).map((c) => c.id),
  );
  assert.ok(!keys.some((k) => k.command.startsWith("screenshot.")), "no key of theirs");
  // an app that still adds them by hand gets them once, where it put them
  const byHand = kitCommands({ menu: "edit" });
  const again = made({ commands: [...commands, ...byHand] });
  assert.deepEqual(again.listed.filter((c) => c.id.startsWith("screenshot.")).length, 3);
  assert.deepEqual(again.listed.find((c) => c.id === "screenshot.annotate")?.menu, ["Edit"]);
  assert.deepEqual(kitCommands({}, byHand), []);
  // in another menu (the Launcher's), or none at all (an export with no window)
  assert.deepEqual(made({ kitCommands: { menu: "kernel" } }).listed.at(-1)?.menu, ["Kernel"]);
  const bare = made({ kitCommands: false });
  assert.equal(bare.listed.filter((c) => c.id.startsWith("screenshot.")).length, 0);
  assert.deepEqual(kitCommands(false), []);
});

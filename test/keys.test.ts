// Keys as a Mac shows them (paperboat-ui#241): `describe` writes Ctrl as ⌘ and Alt as Option there (shortcuts.toml:
// "Ctrl is ⌘ on a Mac"), words joined by spaces as everywhere, and every key label the kit draws goes through it.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { ariaShortcut, type Chord, describe, onMac } from "../src/commands/keys.ts";

/** Runs `fn` as a page in a Paperboat window on `platform` ("darwin", "linux"). */
function inWindow<T>(platform: string, fn: () => T): T {
  const g = globalThis as { window?: unknown };
  g.window = { paperboatWindow: { platform } };
  try {
    return fn();
  } finally {
    delete g.window;
  }
}

test("describe: a chord with spaces, Ctrl as ⌘ and Alt as Option on a Mac", () => {
  assert.equal(describe({ key: "k", ctrl: true }, false), "Ctrl K");
  assert.equal(describe({ key: "k", ctrl: true }, true), "⌘ K");
  assert.equal(describe({ key: "o", ctrl: true, shift: true }, false), "Ctrl Shift O");
  assert.equal(describe({ key: "o", ctrl: true, shift: true }, true), "⌘ Shift O");
  assert.equal(describe({ key: "b", ctrl: true, alt: true }, true), "⌘ Option B");
  assert.equal(describe({ key: "a", alt: true }, true), "Option A");
  assert.equal(describe({ key: "F1" }, true), "F1");
  assert.equal(describe({ key: "f11", shift: true }, true), "Shift F11");
  // a second stroke, as VS Code's Ctrl K Ctrl O (built from JSON: an object literal with `then` reads as a promise)
  const sequence: Chord = JSON.parse('{ "key": "k", "ctrl": true, "then": { "key": "o", "ctrl": true } }');
  assert.equal(describe(sequence, false), "Ctrl K Ctrl O");
  assert.equal(describe(sequence, true), "⌘ K ⌘ O");
});

test("describe: keys written the registry's way, as they are, or the Mac's", () => {
  assert.equal(describe("Ctrl Shift E", false), "Ctrl Shift E");
  assert.equal(describe("Ctrl Shift E", true), "⌘ Shift E");
  assert.equal(describe("Ctrl ,", true), "⌘ ,");
  assert.equal(describe("Ctrl \\", true), "⌘ \\");
  assert.equal(describe("Alt A", true), "Option A");
  assert.equal(describe("Shift F5", true), "Shift F5");
  assert.equal(describe("Esc", true), "Esc");
  assert.equal(describe("Ctrl", true), "⌘");
  assert.equal(describe(describe("Ctrl Z", true), true), "⌘ Z", "twice is once");
});

test("onMac: a Paperboat window's platform, a browser tab's, and never outside a page", () => {
  assert.equal(onMac(), false, "Node: the docs export writes the registry's keys");
  assert.equal(
    inWindow("darwin", () => onMac()),
    true,
  );
  assert.equal(
    inWindow("linux", () => onMac()),
    false,
  );
  assert.equal(
    inWindow("darwin", () => describe({ key: "k", ctrl: true })),
    "⌘ K",
    "the machine's form by default",
  );
  assert.equal(
    inWindow("win32", () => describe({ key: "k", ctrl: true })),
    "Ctrl K",
  );
  const g = globalThis as { window?: unknown };
  try {
    for (const [platform, mac] of [
      ["MacIntel", true],
      ["iPad", true],
      ["Linux x86_64", false],
      ["Win32", false],
      ["", false], // jsdom's, whatever the host
    ] as const) {
      g.window = { navigator: { platform } };
      assert.equal(onMac(), mac, platform);
    }
    g.window = { navigator: { platform: "", userAgentData: { platform: "macOS" } } };
    assert.equal(onMac(), true, "Chromium's userAgentData");
  } finally {
    delete g.window;
  }
});

test("ariaShortcut: Control, or Meta on a Mac", () => {
  assert.equal(ariaShortcut({ key: "e", ctrl: true, shift: true }, false), "Control+Shift+E");
  assert.equal(ariaShortcut({ key: "e", ctrl: true, shift: true }, true), "Meta+Shift+E");
  assert.equal(ariaShortcut("Alt A", true), "Alt+A");
});

test("the kit draws the Mac's keys on a Mac: menus, keys, Settings › Shortcuts, Ctrl K, tooltips", async () => {
  const { build } = await import("esbuild");
  const out = path.join(import.meta.dirname, "../node_modules/.cache/keys-test.mjs");
  await build({
    stdin: {
      contents: [
        'export { Key, ShortcutList, splitTitle } from "./src/index.ts";',
        'export { itemSide } from "./src/menus/Menu.tsx";',
        'export { keyTitle } from "./src/files/filesHead.ts";',
        'export { fileMenu } from "./src/workspace/workspaceModel.ts";',
        'export { createElement as h } from "react";',
        'export { renderToStaticMarkup as html } from "react-dom/server";',
      ].join("\n"),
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
  const kit = await import(pathToFileURL(out).href);
  const { h, html } = kit;
  const commands = kit.fileMenu({
    noun: "flow",
    workspace: null,
    file: true,
    hubs: false,
    recent: [],
    onNew() {},
    onOpenFile() {},
    onOpenFolder() {},
    onSave() {},
    onSaveAs() {},
    onCloseFile() {},
    onCloseWorkspace() {},
    onSettings() {},
  });
  const draw = () => ({
    list: html(h(kit.ShortcutList, { commands, menus: [{ id: "file", label: "File" }] })) as string,
    key: html(h(kit.Key, { shortcut: "Ctrl O" }, "Open file…")) as string,
    menu: html(kit.itemSide({ shortcut: "Ctrl Shift S" })) as string,
    tip: kit.keyTitle({ label: "New file", shortcut: "Ctrl N" }) as string,
  });

  const mac = inWindow("darwin", draw);
  assert.ok(mac.list.includes("<kbd>⌘ Shift O</kbd>"), mac.list);
  assert.ok(mac.list.includes("<kbd>⌘ ,</kbd>"), mac.list);
  assert.ok(!mac.list.includes("Ctrl"), mac.list);
  assert.equal(mac.key.match(/<kbd>(.*?)<\/kbd>/)?.[1], "⌘ O");
  assert.equal(mac.menu, '<kbd class="menu-shortcut">⌘ Shift S</kbd>');
  assert.equal(mac.tip, "New file (⌘ N)");
  assert.deepEqual(kit.splitTitle("Files (⌘ Shift E)"), { name: "Files", keys: "⌘ Shift E" });
  assert.deepEqual(kit.splitTitle("Switch app (Option A)"), { name: "Switch app", keys: "Option A" });

  const pc = inWindow("linux", draw);
  assert.ok(pc.list.includes("<kbd>Ctrl Shift O</kbd>"), pc.list);
  assert.equal(pc.key.match(/<kbd>(.*?)<\/kbd>/)?.[1], "Ctrl O");
  assert.equal(pc.menu, '<kbd class="menu-shortcut">Ctrl Shift S</kbd>');
  assert.equal(pc.tip, "New file (Ctrl N)");
  // the commands keep the registry's keys: the docs export (keys.json's `keys` and `mac`) reads them
  assert.equal(commands.find((c: { id: string }) => c.id === "file.openFolder")?.shortcut, "Ctrl Shift O");
});

// What may still spell a key "Ctrl …" in the source: the registry's form a `shortcut` or a list of keys is written in,
// which the kit shows through `describe`.
const REGISTRY_FORM: [file: RegExp, line: RegExp][] = [
  [/./, /\bshortcut[:=]\s*"/], // a command's or a Key's `shortcut` (Menu, Search, Key, Settings › Shortcuts describe it)
  [/./, /\bariaShortcut\(/],
  [/layout[\\/]focusMode\.ts$/, /\bFOCUS_KEYS = "/],
  [/runtimes[\\/]Dock\.tsx$/, /^\s*start: "Ctrl F5",$/], // DEBUG_KEYS, an app's commands' `shortcut`
  [/canvas[\\/]CanvasTools\.tsx$/, /^\s*\["[^"]+", "[^"]*`/], // CANVAS_GESTURES: `Keys` describes each key
];

test("no key label in the kit spells Ctrl itself: each goes through describe", () => {
  const src = path.join(import.meta.dirname, "../src");
  const files = fs
    .readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(ts|tsx|js)$/.test(f) && !f.endsWith(".d.ts"));
  const found: string[] = [];
  for (const f of files) {
    fs.readFileSync(path.join(src, f), "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // a comment
        const code = line.replace(/\s\/\/\s.*$/, "");
        if (!/\bCtrl[ +`]/.test(code) || /\bdescribe(Keys)?\(/.test(code)) return;
        if (REGISTRY_FORM.some(([file, l]) => file.test(f) && l.test(code))) return;
        found.push(`src/${f}:${i + 1}: ${line.trim()}`);
      });
  }
  assert.deepEqual(found, []);
});

test("a command chord takes ⌘ on a Mac, never Control: Control A, E, K, D stay the text field's (paperboat-ui#243)", async () => {
  const { chordMatches, commandKey, SEARCH_CHORD } = await import("../src/commands/commands.ts");
  const ev = (key: string, m: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean } = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...m,
  });
  // a Mac: ⌘ K opens the search; Control K deletes to the line's end instead, and ⌘ with Control is neither
  assert.equal(chordMatches(SEARCH_CHORD, ev("k", { metaKey: true }), true), true);
  assert.equal(chordMatches(SEARCH_CHORD, ev("k", { ctrlKey: true }), true), false);
  assert.equal(chordMatches(SEARCH_CHORD, ev("k", { ctrlKey: true, metaKey: true }), true), false);
  for (const k of ["a", "e", "d", "f", "b", "n", "p", "t"])
    assert.equal(chordMatches({ key: k, ctrl: true }, ev(k, { ctrlKey: true }), true), false, `Control ${k}`);
  // a chord without the command key takes neither Control nor ⌘ held with it
  assert.equal(chordMatches({ key: "s", alt: true }, ev("s", { altKey: true, ctrlKey: true }), true), false);
  assert.equal(chordMatches({ key: "f5" }, ev("f5"), true), true);
  // Linux and Windows as they were: Ctrl, and ⌘ (the Super key) too
  assert.equal(chordMatches(SEARCH_CHORD, ev("k", { ctrlKey: true }), false), true);
  assert.equal(chordMatches(SEARCH_CHORD, ev("k", { metaKey: true }), false), true);
  assert.equal(commandKey({ ctrlKey: true }, true), false);
  assert.equal(commandKey({ metaKey: true }, true), true);
  assert.equal(commandKey({ ctrlKey: true }, false), true);
  // the page's own Mac: what a Paperboat window says
  assert.equal(
    inWindow("darwin", () => chordMatches(SEARCH_CHORD, ev("k", { ctrlKey: true }))),
    false,
  );
  assert.equal(
    inWindow("linux", () => chordMatches(SEARCH_CHORD, ev("k", { ctrlKey: true }))),
    true,
  );
});

test("Ctrl ` (the Console) takes Control on a Mac, where ⌘ ` is the system's next window; its label and aria agree", async () => {
  const { chordMatches } = await import("../src/commands/commands.ts");
  const ev = (m: { ctrlKey?: boolean; metaKey?: boolean }) => ({
    key: "`",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...m,
  });
  const CONSOLE = { key: "`", ctrl: true };
  assert.equal(chordMatches(CONSOLE, ev({ ctrlKey: true }), true), true, "Control ` on a Mac");
  assert.equal(chordMatches(CONSOLE, ev({ metaKey: true }), true), false, "⌘ ` stays the system's");
  assert.equal(chordMatches(CONSOLE, ev({ ctrlKey: true }), false), true, "Ctrl ` elsewhere");
  assert.equal(describe(CONSOLE, true), "Control `");
  assert.equal(describe("Ctrl `", true), "Control `");
  assert.equal(describe("Ctrl `", false), "Ctrl `");
  assert.equal(describe("Ctrl Shift `", true), "Control Shift `");
  assert.equal(ariaShortcut(CONSOLE, true), "Control+`");
  assert.equal(ariaShortcut("Ctrl `", false), "Control+`");
  // only that key: the others keep ⌘, in a sequence too
  assert.equal(describe("Ctrl K Ctrl `", true), "⌘ K Control `");
  assert.equal(ariaShortcut("Ctrl Shift K", true), "Meta+Shift+K");
  assert.equal(describe("Ctrl ,", true), "⌘ ,");
});

test("the Console key is the physical backtick key too: a dead key (U.S. International, Linux compose) still opens it", async () => {
  const { chordMatches, keyAction } = await import("../src/commands/commands.ts");
  const ev = (m: Record<string, unknown>) => ({
    key: "`",
    code: "Backquote",
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...m,
  });
  const CONSOLE = { key: "`", ctrl: true };
  for (const mac of [true, false]) {
    const where = mac ? "on a Mac" : "on Linux and Windows";
    assert.equal(chordMatches(CONSOLE, ev({ key: "Dead" }), mac), true, `a dead backtick ${where}`);
    assert.equal(chordMatches(CONSOLE, ev({ key: "`" }), mac), true, `the character ${where}`);
    // a layout with no backtick: the key at that place types something else (or Process under an input method)
    for (const key of ["ù", "<", "ё", "²", "Process"])
      assert.equal(chordMatches(CONSOLE, ev({ key }), mac), true, `${key} at the Backquote place ${where}`);
    assert.equal(chordMatches(CONSOLE, ev({ key: "1", code: "Digit1" }), mac), false, `another key ${where}`);
    assert.equal(chordMatches(CONSOLE, ev({ key: "Dead", code: "Quote" }), mac), false, `another dead key ${where}`);
    assert.equal(chordMatches(CONSOLE, ev({ key: "Dead", shiftKey: true }), mac), false, `Shift ${where}`);
  }
  assert.equal(
    chordMatches(CONSOLE, ev({ key: "Dead", ctrlKey: false, metaKey: true }), true),
    false,
    "⌘ ` stays the system's",
  );
  assert.equal(chordMatches(CONSOLE, ev({ key: "Dead", ctrlKey: false }), false), false, "no Ctrl, no Console");
  // an event with no `code` (an old test, a synthetic one) still goes by its character
  assert.equal(
    chordMatches(CONSOLE, { key: "`", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }, true),
    true,
  );
  const run = { id: "console", label: "Console", chord: CONSOLE, run() {} } as never;
  assert.equal(keyAction([run], ev({ key: "Dead" })).run, run);
});

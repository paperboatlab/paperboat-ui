// The hub's files and its other apps (paperboat-ui#129): Switch app…'s list, its keys, Back through a morph, the well's
// Files key.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { chordMatches, describe } from "../src/commands/commands.ts";
import { backOf, morphUrl, withoutMorph } from "../src/workspace/morph.ts";
import {
  hubCommands,
  inRoot,
  switchItems,
  FILES_CHORD,
  SWITCH_CHORD,
  type AppSession,
} from "../src/workspace/switch.ts";
import { fileMenu, type RecentEntry } from "../src/workspace/workspaceModel.ts";

const read = (f: string) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const R = "/home/u/hubs/tank";
const S = (app: string, project: string, started: number): AppSession => ({
  id: `${app}-1`,
  app,
  url: `http://127.0.0.1:${30000 + started}/`,
  project,
  started,
});
const F = (path: string, app: string, at: number): RecentEntry => ({ kind: "file", path, app, at });

test("a path in the workspace, and none outside it or beside it", () => {
  assert.equal(inRoot(`${R}/notes/a.md`, R), "notes/a.md");
  assert.equal(inRoot(`${R}/a.md`, `${R}/`), "a.md");
  assert.equal(inRoot("/home/u/hubs/tank-2/a.md", R), null);
  assert.equal(inRoot(R, R), null);
});

test("Switch app… lists this workspace's other running apps, newest first, then its recent files", () => {
  const sessions = [
    S("simplicial", R, 2),
    S("julix", R, 1),
    S("malachite", "/elsewhere", 3),
    S("simplicial", `${R}/`, 1),
    S("articula", R, 4),
  ];
  const recent = [
    F(`${R}/cart.psf`, "simplicial", 50),
    F(`${R}/fit.jl`, "julix", 40),
    F("/elsewhere/x.md", "malachite", 60),
    F(`${R}/cart.psf`, "simplicial", 10),
    { kind: "folder", path: R, at: 70 } as RecentEntry,
    F(`${R}/runs/a.md`, "malachite", 30),
  ];
  assert.deepEqual(switchItems(sessions, recent, R, "julix"), [
    { kind: "app", app: "articula", url: "http://127.0.0.1:30004/" },
    { kind: "app", app: "simplicial", url: "http://127.0.0.1:30002/", file: "cart.psf" },
    { kind: "file", path: "cart.psf", app: "simplicial" },
    { kind: "file", path: "fit.jl", app: "julix" },
    { kind: "file", path: "runs/a.md", app: "malachite" },
  ]);
  assert.equal(switchItems([], recent, R, "julix", 1).length, 1);
  assert.deepEqual(switchItems([], [], R, "julix"), []);
});

test("Show files and Switch app… have keys of their own: not the browser's Ctrl Tab, none the File menu uses", () => {
  const cmds = hubCommands({ onFiles: () => {}, onSwitch: () => {} });
  assert.deepEqual(
    cmds.map((c) => [c.label, c.shortcut, describe(c.chord!)]),
    [
      ["Show files", "Ctrl Shift E", "Ctrl Shift E"],
      ["Switch app…", "Alt A", "Alt A"],
    ],
  );
  const file = fileMenu({
    noun: "x",
    workspace: null,
    file: true,
    hubs: true,
    onNew() {},
    onOpenFile() {},
    onOpenFolder() {},
    onSave() {},
    onSaveAs() {},
    onCloseFile() {},
    onCloseWorkspace() {},
    onSettings() {},
    recent: [],
  } as never);
  for (const c of file)
    if (c.chord) for (const h of [FILES_CHORD, SWITCH_CHORD]) assert.notDeepEqual(c.chord, h, c.label);
  const key = (key: string, m: { ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean }) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...m,
  });
  assert.ok(chordMatches(FILES_CHORD, key("E", { ctrlKey: true, shiftKey: true })));
  assert.ok(chordMatches(SWITCH_CHORD, key("a", { altKey: true })));
  assert.ok(!chordMatches(SWITCH_CHORD, key("Tab", { ctrlKey: true })));
});

test("a morph says the page it left, the arriving page reads it back, and the address it keeps has neither", () => {
  const back = { app: "julix", label: "Julix", url: "http://127.0.0.1:30473/?open=fit.jl" };
  const u = morphUrl("http://127.0.0.1:30471/?open=cart.psf", "simplicial", undefined, back);
  const q = new URL(u).search;
  assert.deepEqual(backOf(q, u), back);
  assert.equal(withoutMorph(q), "?open=cart.psf");
  assert.equal(backOf(new URL(morphUrl("http://127.0.0.1:30471/", "simplicial")).search, u), null);
});

test("Back never probes a page elsewhere, nor takes a name that isn't an app's", () => {
  const q = (b: unknown) => `?back=${encodeURIComponent(JSON.stringify(b))}`;
  const here = "http://127.0.0.1:30471/";
  assert.equal(backOf(q({ app: "julix", label: "J", url: "https://evil.example/" }), here), null);
  assert.equal(backOf(q({ app: "julix", label: "J", url: "file:///etc/passwd" }), here), null);
  assert.equal(backOf(q({ app: "../x", label: "J", url: here }), here), null);
  assert.equal(backOf(q({ app: "julix", url: here }), here), null);
  assert.equal(backOf("?back=%7Bnot%20json", here), null);
});

test("the well hides its separate Files key only in guest hubs, and the flyout tells the Notch to measure again", () => {
  const w = read("workspace/Workspace.tsx");
  assert.match(
    w,
    /\{onFiles && !\(inHub && onHubFiles\) && \(\s*<button\s+type="button"\s+className="ws-files"\s+aria-label="Files"/,
  );
  assert.match(
    w,
    /\{busy && slow \? <Spinner size=\{14\} \/> : \(inHub && onHubFiles\) \|\| !onFiles \? glyph : null\}/,
  );
  assert.match(read("workspace/HubFiles.tsx"), /bay\.dispatchEvent\(new Event\("pb:avoid"\)\)/);
  assert.match(read("runtimes/Notch.tsx"), /bay\.addEventListener\("pb:avoid", again\)/);
  // Back: the leaving page is marked, the arriving one keeps where it came from, a page in an editor keeps Alt Left
  const m = read("workspace/MorphView.tsx");
  assert.match(m, /\[LEFT\]: true/);
  assert.match(m, /\[BACK\]: backOf\(location\.search, location\.href\)/);
  assert.match(m, /!editable\(e\.target\)/);
  assert.match(m, /e\.button === 3/);
});

test("an Alt chord is the letter the key types: QWERTY, AZERTY, and a Mac's Option by the key's place", async () => {
  const { keyAt, keyOf } = await import("../src/commands/commands.ts");
  const ev = (key: string, code: string) => ({
    key,
    code,
    ctrlKey: false,
    metaKey: false,
    altKey: true,
    shiftKey: false,
  });
  // QWERTY: A is at KeyA
  assert.ok(chordMatches(SWITCH_CHORD, ev("a", "KeyA")));
  assert.ok(!chordMatches(SWITCH_CHORD, ev("q", "KeyQ")));
  // AZERTY: the key labelled A is at KeyQ, and it is A; the key at KeyA types q, and it isn't
  assert.ok(chordMatches(SWITCH_CHORD, ev("a", "KeyQ")));
  assert.ok(!chordMatches(SWITCH_CHORD, ev("q", "KeyA")));
  assert.ok(chordMatches({ key: "m", alt: true }, ev("m", "Semicolon")), "AZERTY's M sits where QWERTY has ;");
  // a Mac's Option types another character: then the key's place
  assert.ok(chordMatches(SWITCH_CHORD, ev("å", "KeyA")));
  assert.ok(chordMatches({ key: "m", alt: true }, ev("µ", "KeyM")));
  assert.ok(chordMatches({ key: "v", alt: true }, ev("√", "KeyV")));
  // digits: the rail's Alt 1…, AZERTY's unshifted 1 key typing &
  assert.equal(keyOf(ev("1", "Digit1"), true), "1");
  assert.equal(keyOf(ev("&", "Digit1"), true), "1");
  assert.equal(keyOf(ev("¡", "Digit1"), true), "1");
  assert.equal(keyAt("ArrowLeft"), null);
  // without Alt, the character as typed (Ctrl Shift E, Ctrl /)
  assert.ok(
    chordMatches(FILES_CHORD, { key: "E", code: "KeyE", ctrlKey: true, metaKey: false, altKey: false, shiftKey: true }),
  );
  assert.equal(keyOf({ key: "&", code: "Digit1" }, false), "&");
});

test("a closed tree draws only what it shows: a 30 000 entry hub is its top folders, and the open file's are open", async () => {
  const { visible, isShut, holdersOf } = await import("../src/files/tree.ts");
  const E = (path: string, kind: "file" | "folder") => ({
    path,
    kind,
    name: path.split("/").pop()!,
    depth: path.split("/").length - 1,
  });
  const entries = [];
  for (let f = 0; f < 300; f++) {
    entries.push(E(`f${f}`, "folder"));
    for (let i = 0; i < 100; i++) entries.push(E(`f${f}/n${i}.md`, "file"));
  }
  const holding = holdersOf("f7/n3.md"),
    none = new Set<string>();
  const t0 = performance.now();
  const rows = visible(entries, (p) => isShut(p, true, holding, none));
  assert.ok(performance.now() - t0 < 200);
  assert.equal(rows.length, 300 + 100, "the 300 folders, and the 100 files of f7");
  assert.equal(visible(entries, (p) => isShut(p, true, holding, new Set(["f7"]))).length, 300, "f7 closed by a click");
  assert.equal(visible(entries, (p) => isShut(p, true, holding, new Set(["f1"]))).length, 500, "f1 opened by a click");
  assert.equal(
    visible(entries, (p) => isShut(p, false, none, none)).length,
    entries.length,
    "a tree that isn't closed: all of it, as before",
  );
});

test("the flyout's slide-in leaves no transform behind: its tree's menu (position: fixed) isn't held inside the card", () => {
  // an animation that fills forwards keeps its transform, and a transformed card is where a fixed menu is placed and
  // clipped: half of Make a package from these… lay under the canvas, and a press there closed the card (simplicial#282)
  const css = read("workspace/workspace.css");
  const fly = /\.bay > \.hub-fly \{[^}]*animation: hub-fly-in ([^;]*);/.exec(css)?.[1] ?? "";
  assert.ok(fly, "the card slides in");
  assert.doesNotMatch(fly, /\b(both|forwards)\b/, fly);
});

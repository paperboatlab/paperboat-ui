import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { FOLD_MS, FRAMES, frameAt, REST_MIN_MS, restMs, splashFrame, APPS } from "../src/icons/fold.ts";
import { GLYPH_FRAMES } from "../src/glyphs.ts";

const read = (f: string) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

const STYLES = [
  "ui.css",
  "layout/split.css",
  "theme/parts.css",
  "controls/color.css",
  "canvas/canvas.css",
  "files/files.css",
  "diff/diff.css",
  "plot/plot.css",
  "plot/names.css",
  "plot/scope/scope.css",
  "board/board.css",
  "packages/packages.css",
  "toolkits/toolkits.css",
  "hub/hub.css",
  "annotate/annotate.css",
  "reader/reader.css",
  "editor/peers.css",
];
const css = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, "");

// A container's width moves with the interface size (a border stays a screen pixel), and a window made for just over a
// bound can stand on it: a narrow card is narrower than the bound, and two bounds that meet leave no size between.
test("a container rule's upper bound is left out: (width < N), never max-width or <=", () => {
  const sheets = fs.readdirSync(new URL("../src", import.meta.url), { recursive: true, encoding: "utf8" });
  const bounds = sheets
    .filter((f) => f.endsWith(".css"))
    .flatMap((f) => (css(f).match(/@container[^{]*/g) ?? []).map((rule) => [f, rule.trim()] as const));
  assert.ok(bounds.length > 10, "the rules are read");
  assert.deepEqual(
    bounds.filter(([, rule]) => /\bmax-(width|height|inline-size|block-size)\b|<=/.test(rule)),
    [],
  );
});

test("every token the components use is defined", () => {
  const all = STYLES.map(read).join("\n");
  const defined = new Set([...(read("tokens.css") + all).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...(all + read("theme/theme.tsx")).matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  // set by the component that uses them (inline style), each with its fallback
  const own = new Set([
    "--s",
    "--ip-color",
    "--lr",
    "--search-x",
    "--search-y",
    "--search-b",
    "--search-room",
    "--page-zoom",
    "--float-room",
    "--notch-p",
    "--person",
    "--over-room",
    "--pb-plot-left",
    "--pb-plot-right",
    "--least",
    "--wire-ink",
    "--board-keys",
    "--board-tools",
    "--band",
    "--band-out",
    "--pb-names-all",
    "--pb-names-bar",
    "--pb-names-first",
    "--win-top",
  ]);
  assert.deepEqual(
    [...used].filter((v) => !defined.has(v) && !own.has(v)),
    [],
  );
});

for (const f of STYLES) {
  test(`${f}: the rebrand's rules`, () => {
    const c = css(f);
    assert.deepEqual(c.match(/#[0-9a-f]{3,8}\b/gi) ?? [], [], "roles, never a raw colour");
    assert.doesNotMatch(c, /--signal/, "the accent, never the retired orange (--signal)");
    assert.doesNotMatch(
      c,
      /border-left:\s*\d+px solid var\(--(accent|signal|line-ink)|inset \d+px 0 0 /,
      "no bar beside a selected item",
    );
    assert.doesNotMatch(c, /content:\s*"\s*[[\]]/, "a choice rises or is underlined, never bracketed");
  });
}

// A control that drops the browser's focus ring has the kit's instead, in ink and 2 px (paperboat-ui#610). What has none
// of its own, and why.
const NO_RING: Record<string, string> = {
  ".well input": "the well round it has the ring",
  ".well select": "the well round it has the ring",
  ".pb-results-picker .well input": "the well round it has the ring",
  ".tk-search input": "the field round it has the ring",
  ".pb-emoji-search input": "the field round it has the ring",
  ".page-rail-item": "its chip has the ring",
  ".instrument.scope": "its screen has the ring",
  ".editor-tab-pin": "a picture, unless it is a button, which has the ring",
  ".pb-reader-toc .file-row .caret": "has the ring, in one rule with .nm",
  ".pb-reader-toc .file-row .nm": "has the ring, in one rule with .caret",
  ".search-field input": "the only field of its window, with the caret in it",
  ".board-deco-edit": "a text being written, with the caret in it",
  ".board-cell-inside": "a press puts the focus there, for the keys of what is inside; no key reaches it",
  ".ve-grid": "the cell the keys are on is tinted",
  ".ve-grid td input": "the cell being written, with the caret in it",
  ".pb-editor .cm-editor.cm-focused": "the editor shows its caret",
  ".pb-plot2d-plot": "the plot round it takes the focus",
  ".dialog": "a window, not a control",
  ".dialog.other-place > .dialog-body > p": "words, not a control: the focus waits there, on no key",
  ".dialog.access-ended p": "words, not a control: the focus waits there, on no key",
  ".pb-float": "a window, not a control",
  ".panel.side.hidden.overlay > .panel-inner": "a panel, not a control",
  "[data-pb-held]": "a main view, not a control",
  ".board-view": "a main view, not a control",
  ".pb-reader-body": "the page, not a control",
  ".react-flow .react-flow__nodesselection-rect": "drawn nowhere: each chosen block has its outline",
};
test("a control without the browser's focus ring has the kit's", () => {
  const files = fs.readdirSync(new URL("../src/", import.meta.url), { recursive: true, encoding: "utf8" });
  const rules = files
    .filter((f) => f.endsWith(".css"))
    .flatMap((f) => [...css(f).matchAll(/([^{}]+)\{([^{}]*)\}/g)])
    .map(([, selectors, body]) => ({ of: selectors.split(/,(?![^(]*\))/).map((s) => s.trim()), body }));
  const FOCUS = /:focus(-visible|-within)?/;
  const rings = rules
    .filter((r) => /outline: 2px solid var\(--focus\)|box-shadow: inset 0 0 0 2px var\(--focus\)/.test(r.body))
    .flatMap((r) => r.of.filter((s) => FOCUS.test(s)).map((s) => s.replace(FOCUS, "")));
  const dropped = rules
    .filter((r) => /all: unset|outline: (none|0)/.test(r.body))
    .flatMap((r) => r.of.map((s) => s.replace(FOCUS, "")));
  assert.ok(dropped.length > 50 && rings.length > 50, "the stylesheets were read");
  const ringed = (s: string) => rings.some((r) => r.startsWith(s) && !/^[\w-]/.test(r.slice(s.length)));
  assert.deepEqual(
    [...new Set(dropped)].filter((s) => !ringed(s) && !NO_RING[s]),
    [],
  );
});

test("the top-left icon rests at least 10 s, at random", () => {
  assert.equal(
    restMs(() => 0),
    REST_MIN_MS,
  );
  assert.ok(restMs(() => 0.999) > REST_MIN_MS);
  assert.ok(REST_MIN_MS >= 10_000);
});

test("a fold goes rest → parcel → rest in the splash's times", () => {
  for (const app of APPS) {
    const rest = FRAMES[app] + 1,
      one = FOLD_MS[app];
    assert.equal(frameAt(app, 0), rest);
    assert.equal(frameAt(app, one), 1, `${app}: the parcel at the turn`);
    assert.equal(frameAt(app, 2 * one), rest);
    for (let t = 0; t < one; t += 50)
      assert.ok(frameAt(app, t + 50) <= frameAt(app, t), `${app}: folding never unfolds`);
    for (let t = one; t < 2 * one; t += 50)
      assert.equal(frameAt(app, t), frameAt(app, 2 * one - t), `${app}: unfold mirrors the fold`);
    for (let f = 1; f <= FRAMES[app]; f++)
      assert.ok(
        fs.existsSync(new URL(`../src/marks/${app}/${String(f).padStart(2, "0")}.webp`, import.meta.url)),
        `${app} frame ${f}`,
      );
  }
  assert.equal(FOLD_MS.paperboat, 2000);
  assert.equal(FOLD_MS.malachite, 1200);
});

test("the TUI spinner: the designed sequence", () => {
  assert.deepEqual(
    GLYPH_FRAMES.map((g) => g.codePointAt(0)! - 0xe000),
    [0, 1, 2, 3, 4, 5, 5, 6, 7],
  );
});

test("the Console is a floating window, exported from the kit", () => {
  assert.match(read("index.ts"), /ConsoleWindow/);
  const c = read("feedback/Console.tsx");
  assert.match(c, /<RemoveKey label="Close the Console/, "closed by the round ×, not a text key");
  assert.doesNotMatch(c, /key small/, "the rebrand's key sizes (sm), not the legacy kit's");
});

test("the page rail, quick add and the run dock follow the rebrand", () => {
  const index = read("index.ts");
  assert.match(index, /PageRail/);
  assert.match(index, /\bDock\b/);
  const rail = read("layout/PageRail.tsx");
  assert.match(rail, /aria-current=\{p\.id === page/, "the current page is raised, said by aria-current");
  assert.match(rail, /p\.why/, "a page that can't open says why");
  assert.match(
    css("ui.css"),
    /\.page-rail-item:hover \.page-rail-chip/,
    "hovering a page, its chip grows to say what it is",
  );
  assert.match(
    read("commands/Search.tsx"),
    /\{!floats && <div className="search-scrim"/,
    "quick add and a line have no scrim",
  );
  const dock = read("runtimes/Dock.tsx");
  assert.match(dock, /<Key kind="primary" icon="play"/, "Run is the one tinted key");
  assert.doesNotMatch(dock, /[▶■]/, "icons from the registry, not text glyphs");
});

test("the debug dock: Continue swaps with Pause, the steps grey out and say why, Stop isn't red", () => {
  assert.match(read("index.ts"), /\bDebugDock\b/);
  const d = read("runtimes/Dock.tsx");
  const fn = d.slice(d.indexOf("export function DebugDock"));
  assert.match(
    fn,
    /paused\s*\?\s*\(?\s*<Key kind="primary" icon="debug-continue"[^]*:\s*\(?\s*<Key kind="primary" icon="debug-pause"/,
    "Continue, else Pause, in one place",
  );
  assert.match(
    fn,
    /disabled=\{!paused\} title={paused \? .*? : "Running: pause first"}/,
    "a step while running stays, greyed, and says why",
  );
  assert.doesNotMatch(fn, /kind="danger"/, "Stop is not red: red is only for errors");
  for (const k of ["continue", "pause", "over", "into", "out", "stop"])
    assert.match(fn, new RegExp(`DEBUG_KEYS\\.${k}`), `${k} shows its key`);
});

test("the splash: the parcel to the rest pose, shown late, failed in red with Retry", () => {
  for (const app of APPS) {
    assert.equal(splashFrame(app, 0), 1, `${app}: starts on the parcel`);
    assert.equal(splashFrame(app, 1), FRAMES[app] + 1, `${app}: ends on the rest pose`);
    for (let p = 0; p < 1; p += 0.05)
      assert.ok(splashFrame(app, p + 0.05) >= splashFrame(app, p), `${app}: unfolding never folds`);
  }
  const index = read("index.ts");
  assert.match(index, /\bSplash\b/);
  assert.match(index, /\bMenuBar\b/);
  const s = read("icons/Splash.tsx");
  assert.match(s, /SHOW_MS = 350/, "a fast start never flashes");
  assert.match(s, /<Key kind="primary" onClick=\{onRetry\}>\s*Retry/, "Retry is the one tinted key");
  assert.match(css("ui.css"), /\.splash-stage\.failed \.splash-say \{ color: var\(--danger-text\)/);
});

test("a disabled key says why; the kit exports what apps need", () => {
  assert.doesNotMatch(
    css("ui.css"),
    /\.key:disabled[^{]*\{[^}]*pointer-events: none/,
    "a natively disabled key keeps its tooltip",
  );
  const index = read("index.ts");
  assert.match(index, /Menu as CommandMenu/);
  assert.match(index, /NumberField/);
});

test("toasts: every one but working leaves; the tokens give their times", async () => {
  const { ms, leaves } = await import("../src/feedback/toastModel.ts");
  assert.equal(ms("5s", 1), 5000);
  assert.equal(ms(" 1200ms", 1), 1200);
  assert.equal(ms("", 4000), 4000);
  assert.equal(ms("150ms cubic-bezier(0.2, 0, 0, 1)", 1), 150); // --motion as it computes: the easing is no time
  assert.equal(ms("0ms linear", 1), 0);
  assert.deepEqual(
    [leaves("done"), leaves(undefined), leaves("warning"), leaves("failed"), leaves("working")],
    [true, true, true, true, false],
  );
  assert.match(read("tokens.css"), /--toast-stay:\s*\d/);
  assert.match(read("tokens.css"), /--toast-stay-long:\s*10s/);
});

test("toasts: none stays over 10 s; with more on screen each stays shorter (paperboat-ui user issues)", async () => {
  const { stayFor, STAY_MAX, STAY_MIN, STAY_MIN_READ } = await import("../src/feedback/toastModel.ts");
  const save = [{ label: "Save", run: () => {} }];
  // alone or with one other: done --toast-stay, one to read (failed, warning, a key) --toast-stay-long
  assert.equal(stayFor("done", undefined, 1), 5000);
  assert.equal(stayFor(undefined, undefined, 2), 5000);
  assert.equal(stayFor("failed", undefined, 1), 10000);
  assert.equal(stayFor("warning", undefined, 2), 10000);
  assert.equal(stayFor("done", save, 1), 10000);
  assert.equal(stayFor("working", undefined, 1), null);
  // a token set longer is held to 10 s
  assert.equal(stayFor("done", undefined, 1, 60_000, 60_000), STAY_MAX);
  assert.equal(stayFor("failed", undefined, 1, 5000, 60_000), STAY_MAX);
  // more on screen, each shorter: three share two's time, four half of it
  assert.equal(stayFor("done", undefined, 3), 3333);
  assert.equal(stayFor("failed", undefined, 4), 5000);
  assert.ok((stayFor("done", undefined, 4) ?? 0) < (stayFor("done", undefined, 3) ?? 0));
  // never under STAY_MIN, nor longer than its own time
  assert.equal(stayFor("done", undefined, 50), STAY_MIN);
  assert.equal(stayFor("done", undefined, 50, 1000), 1000);
  // a failed or warning toast is never under STAY_MIN_READ, however many are queued; a done one with a key keeps STAY_MIN
  assert.equal(stayFor("failed", undefined, 50), STAY_MIN_READ);
  assert.equal(stayFor("warning", undefined, 10), STAY_MIN_READ);
  assert.equal(stayFor("failed", undefined, 5), STAY_MIN_READ);
  assert.equal(stayFor("failed", undefined, 3), 6667);
  assert.equal(stayFor("done", save, 50), STAY_MIN);
  assert.equal(stayFor("failed", undefined, 50, 5000, 3000), 3000); // a shorter token is still its own time
});

test("toasts: at most SHOWN_MAX show; the rest wait their turn, none dropped", async () => {
  const { onScreen, SHOWN_MAX } = await import("../src/feedback/toastModel.ts");
  assert.equal(SHOWN_MAX, 4);
  const t = (id: number, state?: "working" | "done" | "failed") => ({ id, state });
  const ids = (r: { shown: { id: number }[]; waiting: number }) => [r.shown.map((x) => x.id), r.waiting];
  assert.deepEqual(ids(onScreen([t(1), t(2), t(3), t(4)])), [[1, 2, 3, 4], 0]);
  assert.deepEqual(ids(onScreen([t(1), t(2), t(3), t(4), t(5), t(6)])), [[1, 2, 3, 4], 2]);
  assert.deepEqual(ids(onScreen([t(1), t(2), t(3)], new Set(), 2)), [[1, 2], 1]);
  // four working hold every place only while nothing else waits; a failure takes the newest one's place
  const w = [1, 2, 3, 4].map((i) => t(i, "working"));
  assert.deepEqual(ids(onScreen(w)), [[1, 2, 3, 4], 0]);
  assert.deepEqual(ids(onScreen([...w, t(5, "failed")])), [[1, 2, 3, 5], 1]);
  assert.deepEqual(ids(onScreen([...w, t(5, "working"), t(6, "done"), t(7)])), [[1, 2, 3, 6], 3]);
});

test("toasts: one on screen keeps its place; only the free places are filled from the queue", async () => {
  const { onScreen } = await import("../src/feedback/toastModel.ts");
  type S = "working" | "done" | "failed" | "warning";
  const t = (id: number, state?: S) => ({ id, state });
  const ids = (xs: { id: number }[]) => xs.map((x) => x.id);
  // QA's repro: four working (1-4), a done one (10) comes in, then news on id 1 (failed): 10 stays, 4 stays aside
  const first = onScreen(
    [t(1, "working"), t(2, "working"), t(3, "working"), t(4, "working"), t(10, "done")],
    new Set([1, 2, 3, 4]),
  );
  assert.deepEqual([ids(first.shown), ids(first.aside), ids(first.entering)], [[1, 2, 3, 10], [4], [10]]);
  const on = new Set([1, 2, 3, 10]);
  const news = onScreen([t(1, "failed"), t(2, "working"), t(3, "working"), t(4, "working"), t(10, "done")], on);
  assert.deepEqual([ids(news.shown), ids(news.aside), news.waiting], [[1, 2, 3, 10], [], 1]);
  // eight working, their ends arrive newest first: a failure that shows is never taken off for an older toast's news
  const eight = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => t(i, "working"));
  let at = new Set([1, 2, 3, 4]);
  for (const id of [8, 7, 6, 5]) {
    const list = eight.map((x) => (x.id === id ? t(id, id % 2 ? "done" : "failed") : x));
    const r = onScreen(list, at);
    for (const kept of at)
      assert.ok(ids(r.shown).includes(kept) || r.aside.some((a) => a.id === kept && a.state === "working"));
    at = new Set(ids(r.shown));
  }
  // a toast that left (not in `on`) makes room, filled from the queue in order; `shown` is in the toasts' order
  {
    const six = [1, 2, 3, 4, 5, 6].map((i) => t(i, "done"));
    const r = onScreen(six, new Set([2, 3, 4]));
    assert.deepEqual([ids(r.shown), ids(r.entering)], [[1, 2, 3, 4], [1]]);
  }
  // places held by toasts still fading out are not given away
  assert.deepEqual(ids(onScreen([t(2), t(3), t(4), t(5)], new Set([2, 3, 4]), 4, 1).shown), [2, 3, 4]);
  assert.deepEqual(ids(onScreen([t(2), t(3), t(4), t(5)], new Set([2, 3]), 4, 1).shown), [2, 3, 4]);
});

test("toasts: a waiting failure or warning goes ahead of the waiting done ones", async () => {
  const { onScreen } = await import("../src/feedback/toastModel.ts");
  type S = "working" | "done" | "failed" | "warning";
  const t = (id: number, state?: S) => ({ id, state });
  const ids = (xs: { id: number }[]) => xs.map((x) => x.id);
  const queue = [t(1), t(2), t(3), t(4), t(5), t(6), t(7, "failed"), t(8, "warning"), t(9, "failed")];
  const on = new Set([1, 2, 3]);
  // one place is free: the first failure, not the first done toast
  assert.deepEqual(ids(onScreen(queue, on).entering), [7]);
  // two: the failures keep their order, then warnings alike; the done ones after them
  assert.deepEqual(ids(onScreen(queue, new Set([1, 2])).entering), [7, 8]);
  assert.deepEqual(ids(onScreen(queue, new Set()).entering), [7, 8, 9, 1]);
  // done ones keep their own order
  assert.deepEqual(ids(onScreen([t(1), t(2), t(3)], new Set(), 2).entering), [1, 2]);
  // working ones never go ahead of them, and keep their cap
  assert.deepEqual(ids(onScreen([t(1, "working"), t(2, "failed")], new Set()).entering), [2, 1]);
});

test("toasts: a toast's time includes its fade, and a hold stops it without starting it again", async () => {
  const { timeLeft } = await import("../src/feedback/toastModel.ts");
  // 10 s, a 150 ms fade: it starts to fade at 9.85 s, so it is gone at 10 s
  assert.equal(timeLeft(10_000, 150, 0, 0, 0), 9850);
  // held at 1 s, let go at 8 s: 1 s was spent, 8.85 s are left from the let-go (gone at 17 s, 10 s of its own time)
  assert.equal(timeLeft(10_000, 150, 1000, 8000, 8000), 8850);
  assert.equal(timeLeft(5000, 150, 4000, 0, 2000), 0);
});

test("toasts: the glide's easing is --ease's curve", async () => {
  const { easing } = await import("../src/feedback/toastModel.ts");
  const e = easing("cubic-bezier(.65, 0, .25, 1)");
  assert.equal(e(0), 0);
  assert.equal(e(1), 1);
  assert.ok(e(0.25) < 0.25 && e(0.75) > 0.75, "slow in, slow out");
  for (let x = 0; x < 1; x += 0.05) assert.ok(e(x + 0.05) >= e(x), "never back");
  assert.equal(easing("linear")(0.3), 0.3);
});

test("toasts: a warning and one that offers a key stay longer and the bell keeps its keys; the warning is ink", async () => {
  const { stayFor, record } = await import("../src/feedback/toastModel.ts");
  const save = [{ label: "Save", run: () => {} }];
  assert.ok((stayFor("warning", undefined, 1) ?? 0) > (stayFor("done", [], 1) ?? 0));
  assert.ok((stayFor("done", save, 1) ?? 0) > (stayFor("done", [], 1) ?? 0));
  const log = record([], { id: 1, title: "Opened", state: "done", actions: save, at: 1 });
  assert.equal(log[0].actions?.[0].label, "Save"); // the bell keeps the keys
  assert.match(read("ui.css"), /\.toast-mark\.warn[^{]*\{ color: var\(--text\)/);
  assert.match(read("feedback/Toasts.tsx"), /name="warning"/);
});

test("toasts: never wider than the window, a long word wraps (paperboat#63)", () => {
  assert.match(read("ui.css"), /\.toasts \{[^}]*max-width: calc\(100vw - 2 \* var\(--gutter\)\)/);
  assert.match(read("ui.css"), /\.toast small \{[^}]*overflow-wrap: anywhere/);
  assert.match(read("ui.css"), /\.toast b \{[^}]*overflow-wrap: anywhere/);
});

test("notifications: newest first, an update moves its entry up, at most LOG_MAX", async () => {
  const { record, ago, LOG_MAX } = await import("../src/feedback/toastModel.ts");
  let log = record([], { id: 1, title: "Pulling", state: "working", at: 1 });
  log = record(log, { id: 2, title: "Saved", state: "done", at: 2 });
  log = record(log, { id: 1, title: "Pulled", state: "done", at: 3 });
  assert.deepEqual(
    log.map((n) => [n.id, n.title]),
    [
      [1, "Pulled"],
      [2, "Saved"],
    ],
  );
  for (let i = 10; i < 100; i++) log = record(log, { id: i, title: "x", at: i });
  assert.equal(log.length, LOG_MAX);
  assert.deepEqual([ago(0, 10_000), ago(0, 180_000), ago(0, 7_200_000)], ["now", "3 min ago", "2 h ago"]);
});

test("the history's styles are scoped to its own popover, never a bare class an app may use", () => {
  assert.doesNotMatch(css("ui.css"), /(^|[\s,}])\.notes?(?![\w-])/m);
});

test("about: the app's credits first, the kit's after without repeats; one line of version info", async () => {
  const { builtOn, versionInfo, KIT_CREDITS } = await import("../src/help/aboutModel.ts");
  const own: [string, string, string, string][] = [
    ["three.js", "3D", "MIT", "https://threejs.org"],
    ["React", "the interface", "MIT", "https://react.dev"],
  ];
  const all = builtOn(own);
  assert.deepEqual(
    all.slice(0, 2).map(([n]) => n),
    ["three.js", "React"],
  );
  assert.equal(all.filter(([n]) => n === "React").length, 1);
  assert.equal(all.length, 2 + KIT_CREDITS.length - 1);
  // an app that ships only some of the kit's libraries lists those
  const few = builtOn(
    own,
    KIT_CREDITS.filter(([n]) => n === "React" || n === "smol-toml"),
  );
  assert.deepEqual(
    few.map(([n]) => n),
    ["three.js", "React", "smol-toml"],
  );
  assert.equal(
    versionInfo("articula", "0.1.0", "0.1.0-alpha.3", "omc 1.24.0"),
    "Articula 0.1.0 · Paperboat 0.1.0-alpha.3 · omc 1.24.0",
  );
  assert.equal(versionInfo("julix", "0.2.0", null), "Julix 0.2.0 · Paperboat not installed");
  assert.equal(versionInfo("paperboat", "0.1.0-alpha.3", "x", "commit abc"), "Paperboat 0.1.0-alpha.3 · commit abc");
});

test("an example's banner: it is read-only, Copy is a key, and it sits in the bay like a toast or a panel", () => {
  const b = read("offers/ExampleBanner.tsx");
  assert.match(b, /This example is read-only\. Copy it to make changes\./);
  assert.match(b, /<Key\s+size="sm"\s+icon="copy"/, "Copy is a key beside the words, not a link inside them");
  assert.doesNotMatch(b, /aren't kept/, "an example opened in place is read-only, not a scratch copy");
  const rule = css("theme/parts.css").match(/\.example-banner, \.pb-banner \{([^}]*)\}/)?.[1] ?? "";
  assert.match(rule, /border: 1px solid var\(--line\)/, "the line all round, as a toast");
  assert.match(rule, /border-radius: var\(--radius-lg\)/, "the panels' and toasts' radius, never square");
  assert.match(rule, /background: var\(--surface-raised\)/, "the toasts' and pills' surface");
  assert.doesNotMatch(rule, /border-bottom|margin/, "no edge-to-edge strip: the app gives it its place");
});

test("the shared fields take readOnly: the value shows, nothing changes it", () => {
  const ctl = read("controls/controls.tsx");
  for (const fn of ["Segmented", "Switch"]) {
    const body = ctl.slice(ctl.indexOf(`export function ${fn}`));
    assert.match(body, /readOnly\?: boolean/, `${fn} takes readOnly`);
    assert.match(body, /aria-readonly=\{readOnly \|\| undefined\}/, `${fn} says it is read-only`);
  }
  assert.match(ctl, /if \(!fixed\) radioKeys\(/, "read-only, the arrows don't move the choice");
  assert.match(read("controls/NumberField.tsx"), /if \(readOnly\) return;/);
  assert.match(read("canvas/ParamField.tsx"), /readOnly=\{readOnly\}/);
  const row = read("canvas/ParamRow.tsx");
  assert.equal(
    row.match(/readOnly=\{readOnly\}/g)?.length,
    7,
    "every kind of param: formula, variable, number, switch, enum, text, text of several lines",
  );
  const lines = row.slice(row.indexOf("<textarea"), row.indexOf("/>", row.indexOf("<textarea")));
  assert.match(lines, /param-well text lines[^`]*\$\{readOnly \? " read-only" : ""\}/, "and it is out of its well too");
  assert.equal(
    row.match(/<Select\s/g)?.length,
    2,
    "a variable or an enum param: the kit Select, which takes readOnly itself",
  );
  assert.match(
    read("controls/Key.tsx"),
    /export function RemoveKey\(\{\s*label,\s*onClick,\s*disabled,\s*title,?\s*\}/,
  );
  const ui = css("ui.css");
  assert.match(ui, /input\.read-only[^{]*\{[^}]*background: transparent/, "a read-only field is out of its well");
  assert.match(ui, /\.seg\.read-only button \{ cursor: default; \}/);
});

test("data tables take the kit's .table (paperboat-ui#169): muted sans head, hairlines, mono cells, a tinted selected row", () => {
  const c = css("ui.css");
  const rule = (sel: string) =>
    c.match(new RegExp(`(?:^|\\n|\\})\\s*${sel.replace(/[.[\]()"=*>]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(rule(".table"), /width: 100%;.*border-collapse: collapse;/);
  assert.match(rule(".table th"), /var\(--font-sans\)/);
  assert.match(rule(".table th"), /color: var\(--text-muted\)/);
  assert.match(rule(".table th"), /border-bottom: 1px solid var\(--line\)/);
  assert.match(rule(".table td"), /border-bottom: 1px solid var\(--line\)/);
  assert.match(rule(".table tr:last-child td"), /border-bottom: 0/);
  assert.match(rule(".table.mono td, .table .mono"), /var\(--font-mono\)/, "a grid of data, or one value, in mono");
  assert.match(
    rule('.table tr[aria-selected="true"] td'),
    /color-mix\(in srgb, var\(--accent\) var\(--tint\), transparent\)/,
    "the selected row tinted with the accent",
  );
  assert.match(rule(".table.dense th, .table.dense td"), /padding: /, "a dense table for a dialog or a card");
});

test("theme scope classes: .theme-light and .theme-dark set every token the theme changes, to its value (paperboat-ui#172)", () => {
  const t = css("tokens.css");
  // the effective value of each token in a theme: the :root blocks in order, then (dark) the dark ones
  const blocks = [...t.matchAll(/(?:^|\n)([^{}@\n][^{}]*?)\s*\{([^{}]*)\}/g)].map((m) => ({
    sel: m[1].split(",").map((s) => s.trim()),
    body: m[2],
  }));
  const decls = (body: string) =>
    [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()] as const);
  const effective = (dark: boolean) => {
    const out = new Map<string, string>();
    for (const b of blocks)
      if (b.sel.includes(":root") || (dark && b.sel.includes(':root[data-theme="dark"]')))
        for (const [k, v] of decls(b.body)) out.set(k, v);
    return out;
  };
  const light = effective(false),
    dark = effective(true);
  // what a scope must set: every token whose value differs between the themes, and every token drawn from one
  // (declared at the root, a var() there resolves with the page's theme, not the scope's)
  const need = new Set([...dark.keys()].filter((k) => light.get(k) !== dark.get(k)));
  for (let grew = true; grew; ) {
    grew = false;
    for (const [k, v] of light)
      if (!need.has(k) && [...v.matchAll(/var\((--[\w-]+)/g)].some((m) => need.has(m[1]))) {
        need.add(k);
        grew = true;
      }
  }
  assert.ok(need.has("--surface-panel") && need.has("--row-hover") && need.has("--accent-select"));
  const scope = (cls: string) => new Map(decls(blocks.find((b) => b.sel.includes(cls))?.body ?? ""));
  for (const [cls, want] of [
    [".theme-light", light],
    [".theme-dark", dark],
  ] as const) {
    const s = scope(cls);
    assert.deepEqual(
      [...need].filter((k) => !s.has(k)),
      [],
      `${cls}: every token the theme changes`,
    );
    for (const [k, v] of s) assert.equal(v, want.get(k), `${cls} ${k}: the theme's own value`);
  }
  const raw = read("tokens.css");
  assert.equal(raw.match(/\/\* Theme scopes/g)?.length, 1, "one note on the scopes, the one over them");
  assert.match(raw, /\/\* Theme scopes[^]*?\*\/\n\.theme-light \{/, "the note sits over .theme-light");
  assert.ok(raw.startsWith("/* Paperboat design tokens"), "the file opens with what it is");
  assert.match(t, /\.theme-light \{[^}]*color-scheme: light;[^}]*color: var\(--text\);/);
  assert.match(t, /\.theme-dark \{[^}]*color-scheme: dark;[^}]*color: var\(--text\);/);
  for (const app of ["simplicial", "articula", "julix", "malachite"]) {
    assert.match(
      t,
      new RegExp(`:root\\[data-app="${app}"\\] \\.theme-light\\s*\\{ --accent:`),
      `${app}: its light accent in a light scope`,
    );
    assert.match(
      t,
      new RegExp(`:root\\[data-app="${app}"\\] \\.theme-dark\\s*\\{ --accent:`),
      `${app}: its dark accent in a dark scope`,
    );
  }
});

test("data-accent: each accent by name is its app's own in both themes, and all the root draws from it is drawn again", () => {
  const t = css("tokens.css").replace(/\s+/g, " ");
  const blocks = [...t.matchAll(/([^{}]+) \{([^{}]*)\}/g)].map((m) => ({
    of: m[1].split(",").map((x) => x.replace(/^.*\*\/ /, "").trim()),
    body: m[2].trim(),
  }));
  /** The block that sets a selector's accent (or, for `[data-accent]`, what is drawn from it). */
  const body = (selector: string) => {
    const b = blocks.find((x) => x.of.includes(selector) && /--(accent|signal):/.test(x.body));
    assert.ok(b, selector);
    return b.body;
  };
  const APPS = { vermilion: "simplicial", blue: "articula", purple: "julix", green: "malachite" };
  for (const [accent, app] of Object.entries(APPS)) {
    const own = body(`:root[data-accent="${accent}"]`);
    assert.ok(own.startsWith(body(`:root[data-app="${app}"]`)), `${accent}, light: ${app}'s`);
    assert.ok(own.includes(`--accent-on-screen: var(--${accent}-300);`), `${accent} on the black screen`);
    assert.equal(
      body(`:root[data-theme="dark"][data-accent="${accent}"]`),
      body(`:root[data-theme="dark"][data-app="${app}"]`),
      `${accent}, dark: ${app}'s`,
    );
  }
  // slate is the page's with no app: the root's own
  assert.match(body(':root[data-accent="slate"]'), /^--accent: var\(--slate-700\); --accent-text: var\(--slate-700\);/);
  assert.equal(
    body(':root[data-theme="dark"][data-accent="slate"]'),
    "--accent: var(--slate-300); --accent-text: var(--slate-300);",
  );
  // every token of the root drawn from the accent: a var() there is the root's accent, not the part's
  const drawn = new Map<string, string>();
  for (const [, block] of t.matchAll(/:root \{([^{}]*)\}/g))
    for (const [, k, v] of block.matchAll(/(--[\w-]+): ([^;]+);/g)) drawn.set(k, v);
  const need = [...drawn].filter(([, v]) => /var\(--(accent|accent-text|signal)\)/.test(v)).map(([k]) => k);
  assert.ok(need.includes("--accent-select") && need.includes("--signal"));
  const again = new Map([...body("[data-accent]").matchAll(/(--[\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]] as const));
  assert.deepEqual([...again.keys()].sort(), need.sort());
  for (const [k, v] of again) assert.equal(v, drawn.get(k), k);
});

test("the outdated roles: one value each per theme, and the ink reads at 4.5:1 on both fills", () => {
  const t = css("tokens.css");
  // each block that sets them, in the order tokens.css writes: light, dark, the system's dark, .theme-light, .theme-dark
  const sets = [...t.matchAll(/--outdated-bg: (#\w{6});\s*--outdated-ink: (#\w{6});\s*--outdated-hover: (#\w{6});/g)];
  assert.equal(sets.length, 5, "the two themes, the system's dark and the two scopes");
  const [light, dark, system, themeLight, themeDark] = sets.map((m) => m.slice(1));
  assert.deepEqual(system, dark);
  assert.deepEqual(themeLight, light);
  assert.deepEqual(themeDark, dark);
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  for (const [theme, [bg, ink, hover]] of [
    ["light", light],
    ["dark", dark],
  ] as const)
    for (const [name, ground] of [
      ["fill", bg],
      ["hover", hover],
    ] as const) {
      const [a, b] = [lum(ink), lum(ground)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(ratio >= 4.5, `${theme}: the ink on the ${name} reads at ${ratio.toFixed(2)}:1`);
    }
});

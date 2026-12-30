// Screenshot and annotate (src/annotate/Screenshot.tsx, screenshotModel.ts; design hub "Annotating inside the apps"), driven
// in jsdom with a stand-in for the browser's capture: Screenshot and annotate… asks what to capture, light, dark or
// both, the window's size or the docs'; the capture opens the annotate window over the app; it asks again every time,
// with the last choices; a refused prompt says so with Try again; Save… is greyed without an open folder and lists what
// it writes; Retake asks nothing, and waits for a first screenshot. It has no key.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { KIT_MESSAGES, fillMessage } from "../src/feedback/catalogue.ts";

const dom = new JSDOM("<!doctype html><html data-theme=light><body><div id=r></div></body></html>", {
  pretendToBeVisual: true,
});
const w = dom.window;
Object.assign(globalThis, {
  window: w,
  document: w.document,
  HTMLElement: w.HTMLElement,
  Element: w.Element,
  Node: w.Node,
  KeyboardEvent: w.KeyboardEvent,
  getComputedStyle: w.getComputedStyle.bind(w),
  requestAnimationFrame: w.requestAnimationFrame.bind(w),
  cancelAnimationFrame: w.cancelAnimationFrame.bind(w),
  getSelection: w.getSelection.bind(w),
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight", "outerWidth", "outerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => w[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const) Object.assign(globalThis, { [k]: w[k].bind(w) });

const out = path.join(import.meta.dirname, "../node_modules/.cache/screenshot-test.mjs");
await build({
  stdin: {
    contents: [
      'export { useScreenshot, screenshotCommands, defaultName, freeName, shotScene, shotSceneToml, shotFiles, resizeWindow } from "./src/annotate/index.ts";',
      'export { useShortcuts, isEnabled } from "./src/commands/commands.ts";',
      'export { sceneFromText } from "./src/annotate/core.ts";',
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
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

type Hook = { commands: { id: string; run: () => void; enabled?: unknown; why?: string }[] };

/** An app with Screenshot wired in: its commands in the registry (and its keys), its element in the tree. */
async function app(o: Record<string, unknown>) {
  const host = document.getElementById("r") as HTMLElement;
  const root = createRoot(host);
  const seen: { hook?: Hook } = {};
  const told: unknown[] = [];
  function App() {
    const shot = kit.useScreenshot({ app: "julix", notify: (t: unknown) => told.push(t), ...o });
    seen.hook = shot;
    kit.useShortcuts([...shot.commands, ...((o.keys as never[]) ?? [])]);
    return h("div", null, h("section", { "aria-label": "Files", "data-help": "files" }, "Files"), shot.element);
  }
  await act(async () => root.render(h(App)));
  const run = (id: string) =>
    act(async () => {
      seen.hook?.commands.find((c) => c.id === id)?.run();
      await new Promise((r) => setTimeout(r, 400));
    });
  const click = (el: Element | null | undefined) =>
    act(async () => {
      assert.ok(el, "the element is there");
      (el as HTMLElement).click();
      await new Promise((r) => setTimeout(r, 400));
    });
  const byText = (text: string, sel = "button") =>
    [...host.querySelectorAll(sel)].find((b) => b.textContent?.trim().startsWith(text));
  const dialog = (name: string) => host.querySelector(`[role=dialog][aria-label="${name}"]`);
  /** What a capture ends with is there: the annotate window, why nothing was captured, or the panels to pick from. */
  const captured = async () => {
    for (let i = 0; i < 1000 && !dialog("Screenshot and annotate") && !host.querySelector(".shot-picker"); i++)
      await act(() => new Promise((r) => setTimeout(r, 10)));
  };
  const capture = async (el: Element | null | undefined) => {
    await click(el);
    await captured();
  };
  const unmount = () => act(async () => root.unmount());
  return { host, root, seen, told, run, click, captured, capture, byText, dialog, unmount };
}

/** The browser's capture, stood in for: each frame says which theme the window showed when it was taken. */
function source() {
  const frames: string[] = [];
  const calls: { pointer: boolean }[] = [];
  return {
    frames,
    calls,
    open: async (o: { pointer: boolean }) => {
      calls.push(o);
      return {
        frame: async () => {
          frames.push(document.documentElement.dataset.theme ?? "");
          return PNG;
        },
        stop: () => {},
      };
    },
  };
}

test("the commands: Screenshot and annotate…, the clipboard, Retake greyed with why, and no key on any", () => {
  const cmds = kit.screenshotCommands({ onAnnotate() {}, onCopy() {}, onRetake() {} });
  assert.deepEqual(
    cmds.map((c: { label: string }) => c.label),
    ["Screenshot and annotate…", "Screenshot the window to the clipboard", "Retake the last screenshot"],
  );
  assert.ok(cmds.every((c: { from?: string }) => c.from === "kit"));
  assert.ok(cmds.every((c: { chord?: unknown; shortcut?: unknown }) => !c.chord && !c.shortcut));
  assert.equal(kit.isEnabled(cmds[2]), false);
  assert.equal(cmds[2].why, "Take a screenshot first");
});

test("keys.json: the kit's screenshot commands have no key", () => {
  const keys = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../docs/export/keys.json"), "utf8")).keys;
  assert.deepEqual(
    keys.filter((k: { command?: string }) => k.command?.startsWith("screenshot.")),
    [],
  );
});

test("the command asks what to capture; Capture takes both themes from one stream, then opens the annotate window", async () => {
  const src = source();
  const a = await app({ source: src.open });
  try {
    await a.run("screenshot.annotate");
    const ask = a.dialog("Screenshot");
    assert.ok(ask, "the capture dialog opens");
    const words = ask?.textContent ?? "";
    for (const want of [
      "The window",
      "A panel",
      "A region",
      "Light (as it is)",
      "Dark",
      "Light and dark",
      `The window's, ${innerWidth} × ${innerHeight}`,
      "The docs', 1440 × 900",
      "Toasts, the pointer and this dialog",
      "Your browser asks first, every time",
    ])
      assert.ok(words.includes(want), `the dialog says ${want}`);
    assert.doesNotMatch(words, /skips|Alt S|Julix/, "no foot line about a key, no app name");
    await a.click(a.byText("Light and dark"));
    assert.match(ask?.textContent ?? "", /the window switches for a moment, then back/);
    await a.capture(a.byText("Capture"));
    assert.deepEqual(src.calls, [{ pointer: false }], "one stream, the pointer left out");
    assert.deepEqual(src.frames, ["light", "dark"], "the theme showing first, then the other");
    assert.equal(document.documentElement.dataset.theme, "light", "and back");
    const win = a.dialog("Screenshot and annotate");
    assert.ok(win, "the annotate window opens");
    const head = win?.querySelector(".dialog-head")?.textContent ?? "";
    assert.match(head, new RegExp(`${innerWidth} × ${innerHeight}`));
    assert.doesNotMatch(head, /Julix/, "no app name beside the title");
    const tools = [...(win?.querySelectorAll(".shot-tool") ?? [])].map((b) => b.textContent);
    assert.deepEqual(tools, [
      "SelectV",
      "FocusF",
      "NumberN",
      "LetterL",
      "ArrowA",
      "BoxB",
      "TextT",
      "RedactR",
      "CropC",
      "PenP",
    ]);
    assert.ok(a.byText("Undo")?.hasAttribute("disabled"), "nothing to undo yet");
    assert.match(win?.textContent ?? "", /No marks yet/);
    const save = a.byText("Save…") as HTMLButtonElement;
    assert.ok(save.disabled);
    assert.equal(save.title, "Open a folder to save into");
    assert.ok(a.byText("Retake") && a.byText("Copy"), "Retake and Copy");
    assert.equal(kit.isEnabled(a.seen.hook?.commands.find((c) => c.id === "screenshot.retake")), true);
    await a.click(a.dialog("Screenshot and annotate")?.querySelector<HTMLElement>('.dialog-head [aria-label="Close"]'));
    assert.equal(a.dialog("Screenshot and annotate"), null);
  } finally {
    await a.unmount();
  }
});

// paperboat-ui#478: the dialog opened once and never again, so the first choices were the only ones until a reload
test("it asks every time, the last choices filled in, from New… too; Retake asks nothing", async () => {
  const src = source();
  const a = await app({ source: src.open });
  const checked = () =>
    [...(a.dialog("Screenshot")?.querySelectorAll("[role=radio][aria-checked=true]") ?? [])].map((b) =>
      b.textContent?.trim().replace(/,.*/, ""),
    );
  try {
    await a.run("screenshot.annotate");
    assert.deepEqual(checked(), ["The window", "Light (as it is)", "The window's"]);
    await a.click(a.byText("Light and dark"));
    await a.capture(a.byText("Capture"));
    await a.click(a.dialog("Screenshot and annotate")?.querySelector<HTMLElement>('.dialog-head [aria-label="Close"]'));

    await a.run("screenshot.annotate");
    assert.ok(a.dialog("Screenshot"), "the dialog opens again");
    assert.equal(src.calls.length, 1, "and nothing is captured before it is answered");
    assert.deepEqual(checked(), ["The window", "Light and dark", "The window's"], "the last choices");
    await a.click(a.byText("Dark"));
    await a.capture(a.byText("Capture"));
    assert.deepEqual(src.frames.slice(2), ["dark"]);

    await a.capture(a.byText("Retake"));
    assert.equal(a.dialog("Screenshot"), null, "Retake asks nothing");
    assert.deepEqual(src.frames.slice(3), ["dark"], "and keeps the screenshot's choices");

    await a.click(a.byText("New…"));
    assert.ok(a.dialog("Screenshot"), "New… asks");
    assert.deepEqual(checked(), ["The window", "Dark", "The window's"]);
    // Enter still captures at once
    await act(async () => {
      a.dialog("Screenshot")
        ?.querySelector(".shot-form")
        ?.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await a.captured();
    assert.equal(src.calls.length, 4);
    assert.ok(a.dialog("Screenshot and annotate"));
  } finally {
    await a.unmount();
  }
});

test("the prompt refused: nothing was captured, with Try again", async () => {
  let n = 0;
  const a = await app({
    source: async () => {
      n++;
      throw Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
    },
  });
  try {
    await a.run("screenshot.annotate");
    await a.capture(a.byText("Capture"));
    const t = a.dialog("Screenshot and annotate");
    assert.match(t?.textContent ?? "", /The browser didn't share the window/);
    assert.match(t?.textContent ?? "", /shots run <scene>/);
    await a.capture(a.byText("Try again"));
    assert.equal(n, 2, "Try again asks the browser again");
  } finally {
    await a.unmount();
  }
});

// paperboat-ui#274: in a browser tab the share prompt also offers other tabs, windows and the screen. The kit asks for
// this tab (preferCurrentTab, selfBrowserSurface, no screens where the browser can leave them out), then checks the
// track: a window or the screen (displaySurface), or a tab that isn't this one (its capture handle), is stopped at
// once and nothing is captured, with the catalogue's words and Try again.
test("another tab, a window or the screen shared: the track stopped, nothing captured, the catalogue says why", async () => {
  const spec = KIT_MESSAGES.find((m) => m.id === ("kit.msg.capture-not-this-tab" as string));
  assert.ok(spec, "the refusal is the kit catalogue's");
  const asked: Record<string, unknown>[] = [];
  let ours = "";
  let stopped = 0;
  let shared: () => unknown = () => null;
  const stream = (settings: Record<string, unknown>, handle?: () => { handle: string } | null) => {
    const track = {
      kind: "video",
      getSettings: () => settings,
      stop: () => stopped++,
      ...(handle ? { getCaptureHandle: handle } : {}),
    };
    return { getVideoTracks: () => [track], getTracks: () => [track] };
  };
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      setCaptureHandleConfig: (c: { handle: string }) => {
        ours = c.handle;
      },
      getDisplayMedia: async (o: Record<string, unknown>) => {
        asked.push(o);
        return shared();
      },
    },
  });
  Object.assign(globalThis, { screen: { width: 1280, height: 800 }, devicePixelRatio: 1 });
  const a = await app({});
  try {
    const cases: [string, () => unknown][] = [
      ["the whole screen", () => stream({ displaySurface: "monitor" })],
      ["a window", () => stream({ displaySurface: "window" })],
      ["another tab", () => stream({ displaySurface: "browser" }, () => ({ handle: "another tab's" }))],
      ["another tab", () => stream({ displaySurface: "browser" }, () => null)],
    ];
    for (const [i, [what, next]] of cases.entries()) {
      shared = next;
      stopped = 0;
      if (i === 0) {
        await a.run("screenshot.annotate");
        await a.capture(a.byText("Capture"));
      } else await a.capture(a.byText("Try again"));
      const t = a.dialog("Screenshot and annotate");
      const words = t?.textContent ?? "";
      assert.ok(
        words.includes(fillMessage(spec.title, { surface: what })),
        `${what}: the catalogue's title (${words})`,
      );
      if ("detail" in spec)
        assert.ok(words.includes(fillMessage(spec.detail, { surface: what })), `${what}: its detail`);
      assert.equal(stopped, 1, `${what}: its track is stopped`);
      assert.equal(a.host.querySelector(".shot-window"), null, `${what}: nothing captured`);
      assert.ok(a.byText("Try again"), "Try again");
    }
    assert.ok(ours, "the tab names itself for the capture (setCaptureHandleConfig)");
    for (const o of asked) {
      assert.equal(o.preferCurrentTab, true);
      assert.equal(o.selfBrowserSurface, "include");
      assert.equal(o.monitorTypeSurfaces, "exclude");
    }
  } finally {
    await a.unmount();
    delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  }
});

test("Save… in an app with a folder open: the name, the format, and what it writes into screenshots/", async () => {
  const src = source();
  const a = await app({ source: src.open, save: async () => {}, folder: "tank-level" });
  try {
    await a.run("screenshot.annotate");
    await a.capture(a.byText("Capture"));
    await a.click(a.byText("Save…"));
    const d = a.dialog("Save into the open folder");
    assert.ok(d);
    assert.match(d?.textContent ?? "", /tank-level\/screenshots\//);
    const writes = [...(d?.querySelectorAll(".shot-writes code") ?? [])].map((c) => c.textContent);
    assert.equal(writes.length, 2);
    assert.match(writes[0] ?? "", /^screenshots\/julix-\d{4}-\d\d-\d\d-\d{6}-light\.webp$/);
    assert.match(writes[1] ?? "", /^screenshots\/julix-\d{4}-\d\d-\d\d-\d{6}\.scene\.toml$/);
    const input = d?.querySelector("input") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value")?.set?.call(input, "run a cell");
      input.dispatchEvent(new w.Event("input", { bubbles: true }));
    });
    assert.match(d?.textContent ?? "", /Letters, digits/);
    assert.ok((a.byText("Save", ".shot-save button") as HTMLButtonElement)?.disabled);
  } finally {
    await a.unmount();
  }
});

// paperboat-ui#441: saving never replaces a screenshot without asking.
// jsdom draws no images: enough of the canvas for Save to make its files
Object.assign(globalThis, { Image: w.Image });
w.HTMLImageElement.prototype.decode = async () => {};
w.HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {} })) as never;
w.HTMLCanvasElement.prototype.toBlob = (done: (b: Blob) => void) => done(new Blob(["x"]));
const named = (a: Awaited<ReturnType<typeof app>>) => {
  const d = a.dialog("Save into the open folder");
  const input = d?.querySelector("input") as HTMLInputElement;
  assert.ok(input, "the Save dialog");
  return {
    offered: input.value,
    type: (value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value")?.set?.call(input, value);
        input.dispatchEvent(new w.Event("input", { bubbles: true }));
      }),
  };
};
const pressSave = (a: Awaited<ReturnType<typeof app>>) => a.click(a.byText("Save", ".shot-save button"));
const openSave = async (a: Awaited<ReturnType<typeof app>>) => {
  await a.click(a.byText("Save…"));
  return named(a);
};
const newShot = async (a: Awaited<ReturnType<typeof app>>) => {
  await a.click(a.byText("New…"));
  await a.capture(a.byText("Capture"));
};

test("Save twice: the second name offered is another; the screenshot's own name, typed, is replaced without asking; a new screenshot's asks", async () => {
  const src = source();
  const saved: string[][] = [];
  // an app that doesn't list its files: what this window saved is known all the same
  const a = await app({
    source: src.open,
    save: async (f: { path: string }[]) => void saved.push(f.map((x) => x.path)),
  });
  try {
    await a.run("screenshot.annotate");
    await a.capture(a.byText("Capture"));
    const first = await openSave(a);
    await pressSave(a);
    const second = await openSave(a);
    assert.notEqual(second.offered, first.offered);
    await second.type(first.offered);
    await pressSave(a);
    assert.equal(saved.length, 2, "its own: saved again");
    assert.deepEqual(saved[1], saved[0]);

    await newShot(a);
    const third = await openSave(a);
    assert.notEqual(third.offered, first.offered);
    await third.type(first.offered.toUpperCase()); // one file on a Mac's disk
    await pressSave(a);
    const ask = a.dialog(`Replace ${first.offered.toUpperCase()}?`);
    assert.ok(ask, "another screenshot's name asks");
    assert.match(document.activeElement?.textContent ?? "", /^Cancel/, "the focus starts on Cancel");
    assert.equal(saved.length, 2, "nothing written yet");
    await a.click([...ask.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Cancel")));
    assert.equal(saved.length, 2);
    assert.ok(a.dialog("Save into the open folder"), "back to the name");
    await pressSave(a);
    await a.click(a.byText("Replace"));
    assert.equal(saved.length, 3, "Replace writes it");
    assert.equal(a.dialog("Save into the open folder"), null);
  } finally {
    await a.unmount();
  }
});

test("an app that lists its files: the name offered is free, and a typed name that is there asks first", async () => {
  const src = source();
  const saved: string[][] = [];
  const stamp = kit.defaultName("julix");
  // the minute's name and its -2 are there, whatever the minute is when Save… opens (this one or the next)
  const there = [stamp, kit.defaultName("julix", new Date(Date.now() + 60_000))].flatMap((n) => [
    `screenshots/${n}-dark.png`,
    `screenshots/${n}-2.scene.toml`,
  ]);
  let listed = () => [...there, "screenshots/rig-light.webp", "notes/rig.md"];
  const a = await app({
    source: src.open,
    existing: async () => listed(),
    save: async (f: { path: string }[]) => void saved.push(f.map((x) => x.path)),
  });
  try {
    await a.run("screenshot.annotate");
    await a.capture(a.byText("Capture"));
    const d = await openSave(a);
    assert.match(d.offered, /^julix-\d{4}-\d\d-\d\d-\d{4}-3$/);
    await d.type("rig");
    await pressSave(a);
    const ask = a.dialog("Replace rig?");
    assert.ok(ask);
    assert.match(ask.textContent ?? "", /screenshots\/rig-light\.webp/);
    assert.equal(saved.length, 0);
    await a.click(a.byText("Replace"));
    assert.equal(saved.length, 1);

    // what comes into the folder while the dialog is open is seen at Save
    await newShot(a);
    const e = await openSave(a);
    listed = () => ["screenshots/late.scene.toml"];
    await e.type("late");
    await pressSave(a);
    assert.ok(a.dialog("Replace late?"));
    assert.equal(saved.length, 1);
  } finally {
    await a.unmount();
  }
});

test("a folder that can't be read at Save: nothing is written, and the toast says why", async () => {
  const src = source();
  let saves = 0;
  const a = await app({
    source: src.open,
    existing: async () => Promise.reject(new Error("the server is gone")),
    save: async () => void saves++,
  });
  try {
    await a.run("screenshot.annotate");
    await a.capture(a.byText("Capture"));
    const d = await openSave(a);
    assert.match(d.offered, /-\d{6}$/, "offered with the seconds");
    await pressSave(a);
    assert.equal(saves, 0);
    assert.match(JSON.stringify(a.told), /the server is gone/);
  } finally {
    await a.unmount();
  }
});

test("the scene Save writes is Shots': the app on the open folder, its steps, the marks on their parts", () => {
  const s = kit.shotScene({
    app: "julix",
    name: "run-a-cell",
    size: [1440, 900],
    themes: ["dark", "light"],
    marks: [{ kind: "number", n: 1, on: { label: "Files" }, place: "top-right", legend: "Open the script." }],
    setup: {
      open: { wait: { label: "Files" } },
      steps: [{ click: { text: "tank-level.jl", in: { label: "Files" } } }],
    },
  });
  const text = kit.shotSceneToml(s);
  assert.equal(
    text,
    [
      "# Saved by Screenshot and annotate. Shots reads it as it is.",
      "version = 1",
      'app = "julix"',
      'name = "run-a-cell"',
      "",
      "[open]",
      'launch = "julix"',
      'folder = ".."',
      'wait = { label = "Files" }',
      "",
      "[[step]]",
      'click = { text = "tank-level.jl", in = { label = "Files" } }',
      "",
      "[[mark]]",
      'kind = "number"',
      "n = 1",
      'on = { label = "Files" }',
      'place = "top-right"',
      'legend = "Open the script."',
      "",
    ].join("\n"),
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(kit.sceneFromText(text, "run-a-cell.scene.toml").marks)),
    s.marks,
    "it reads back",
  );
  const one = kit.shotScene({ app: "malachite", name: "x", size: [1280, 800], themes: ["dark"], marks: [] });
  assert.match(kit.shotSceneToml(one), /size = \[1280, 800\]\nthemes = \["dark"\]/, "a size and a theme not the docs'");
  assert.deepEqual(kit.shotFiles("x", ["light", "dark"], "png", false), [
    "screenshots/x-light.png",
    "screenshots/x-dark.png",
  ]);
});

test("the docs' size where the window can't be resized: says so, and nothing is captured", async () => {
  await assert.rejects(kit.resizeWindow([1440, 900]), /can't be resized to 1440 × 900/);
});

test("in a code editor, an Alt key the editor took is the editor's; anywhere else it's the command", async () => {
  const host = document.getElementById("r") as HTMLElement;
  const root = createRoot(host);
  let ran = 0;
  function App() {
    kit.useShortcuts([{ id: "board", label: "Board", chord: { key: "b", alt: true }, run: () => void ran++ }]);
    return h("div", { className: "cm-editor" }, h("div", { className: "cm-content", tabIndex: 0 }));
  }
  await act(async () => root.render(h(App)));
  try {
    const content = host.querySelector(".cm-content") as HTMLElement;
    const helix = (e: Event) => e.preventDefault(); // a Helix binding: CodeMirror prevents the default
    content.addEventListener("keydown", helix);
    const alt = () =>
      new KeyboardEvent("keydown", { key: "b", code: "KeyB", altKey: true, bubbles: true, cancelable: true });
    content.dispatchEvent(alt());
    assert.equal(ran, 0, "the editor took it");
    content.removeEventListener("keydown", helix);
    content.dispatchEvent(alt());
    assert.equal(ran, 1, "not bound in the editor: the command");
    host.dispatchEvent(alt());
    assert.equal(ran, 2);
  } finally {
    await act(async () => root.unmount());
  }
});

test("picking a panel is a window over the app: the app's keys wait", async () => {
  const src = source();
  let ran = 0;
  const keys = [{ id: "x", label: "X", chord: { key: "b", ctrl: true }, run: () => void ran++ }];
  const a = await app({ source: src.open, keys });
  const ctrlB = () =>
    act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "b", code: "KeyB", ctrlKey: true, bubbles: true }));
    });
  try {
    await ctrlB();
    assert.equal(ran, 1);
    await a.run("screenshot.annotate");
    await a.click(a.byText("A panel"));
    await a.capture(a.byText("Capture"));
    assert.ok(a.host.querySelector(".shot-picker"), "picking");
    await ctrlB();
    assert.equal(ran, 1, "nothing behind it");
  } finally {
    await a.unmount();
  }
});

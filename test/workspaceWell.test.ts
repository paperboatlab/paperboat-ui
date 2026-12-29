// WorkspaceWell's forms. With onFiles the glyph's key opens and the name shows and hides the files; without it one
// control does the opening. In a hub the key opens the Hubs window: the Launcher's in a Paperboat window, else the
// page's own of this hub only. A folder's key opens a menu. The key is named after what it leads to.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { ICONS, type IconName } from "../src/icons/iconSet.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/workspace-well-test.mjs");
await build({
  stdin: {
    contents:
      'export { WorkspaceWell } from "./src/workspace/Workspace.tsx"; export { HubMark } from "./src/hub/Hub.tsx";' +
      'export { useUnsavedFiles } from "./src/workspace/useUnsavedFiles.ts";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});
const { WorkspaceWell, HubMark, useUnsavedFiles } = await import(pathToFileURL(out).href);
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

const HUBS = [
  { id: "h1", name: "Furuta Lab", place: "local" as const, path: "/hubs/furuta-lab" },
  { id: "h2", name: "Pump Study", place: "local" as const, path: "/hubs/pump-study" },
];
const HUB = { kind: "hub" as const, root: "/hubs/furuta-lab", hub: "h1", name: "Furuta Lab" };
const FOLDER = { kind: "folder" as const, root: "/projects/tank-level", name: "tank-level" };

/** A well in the page, the calls its callbacks got, and its parts. */
async function mount(more: Record<string, unknown> = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const calls: string[] = [];
  const call = (name: string) => () => void calls.push(name);
  const show = (extra: Record<string, unknown> = {}) =>
    act(async () =>
      root.render(
        h(WorkspaceWell, {
          workspace: HUB,
          hubs: HUBS,
          recent: [],
          onOpenFolder: call("openFolder"),
          onClose: call("close"),
          ...more,
          ...extra,
        }),
      ),
    );
  await show();
  const $ = <T extends Element = HTMLButtonElement>(selector: string) => host.querySelector<T>(selector)!;
  return {
    host,
    calls,
    show,
    $,
    press: (el: Element) => act(async () => (el as HTMLElement).click()),
    items: () => [...host.querySelectorAll('[role^="menuitem"], .menu-group')].map((i) => i.textContent),
    /** The buttons of the well, in order. */
    parts: () => [...host.querySelectorAll(".ws-well-wrap > button")].map((b) => b.className.split(" ")[0]),
    done: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}
const attr = (el: Element, name: string) => el.getAttribute(name);
/** Markup with each icon named by its class alone. */
const outline = (html: string) =>
  html.replace(/<svg([^>]*)>.*?<\/svg>/g, (_, a) => `<svg ${/class="([^"]*)"/.exec(a)![1]}>`);
const later = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const pressEscape = (from: Element) =>
  act(async () => from.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })));

const MARK = "<svg pb-icon line hub-mark>";
const CHEVRON = "<svg pb-icon chev>";
const one = (button: string) => `<span class="ws-well-wrap">${button}</span>`;
const hubWindow = () => document.querySelector<HTMLElement>(".pb-hub-window");
/** A Paperboat window whose Launcher draws the Hubs window; what the page asked of it. */
async function inLauncher(run: (asked: unknown[], extra: Record<string, unknown>) => Promise<void>) {
  const asked: unknown[] = [],
    extra: Record<string, unknown> = {};
  Object.assign(dom.window, {
    paperboatWindow: { platform: "linux", showHubs: (folder?: string) => asked.push(folder), ...extra },
  });
  try {
    await run(asked, (dom.window as unknown as { paperboatWindow: Record<string, unknown> }).paperboatWindow);
  } finally {
    delete (dom.window as { paperboatWindow?: unknown }).paperboatWindow;
  }
}

test("a well without onFiles is one control: a folder's opens its menu, a hub's the hub window", async () => {
  const folder = await mount({ workspace: FOLDER });
  const glyph = '<span class="ws-glyph" style="color: var(--file-folder);"><svg pb-icon line></span>';
  assert.equal(
    outline(folder.host.innerHTML),
    one(
      `<button type="button" class="ws-well" aria-haspopup="menu" aria-expanded="false" title="Folder: tank-level · switch or close">${glyph}<span class="nm">tank-level</span>${CHEVRON}</button>`,
    ),
  );
  await folder.press(folder.$(".ws-well"));
  assert.ok(folder.host.querySelector("[role=menu]"), "its press opens the menu");
  await folder.done();

  const hub = await mount();
  assert.equal(
    outline(hub.host.innerHTML),
    one(
      `<button type="button" class="ws-well" aria-haspopup="dialog" aria-expanded="false" title="Hub: Furuta Lab · close">${MARK}<span class="nm">Furuta Lab</span></button>`,
    ),
    "no chevron: nothing drops down",
  );
  await hub.press(hub.$(".ws-well"));
  assert.equal(hub.host.querySelector("[role=menu]"), null);
  assert.ok(hubWindow());
  assert.equal(attr(hub.$(".ws-well"), "aria-expanded"), "true");
  await hub.done();
});

test("on a page a shared hub serves, the hub window has a key to the hub's own page", async () => {
  const open = async (url: string, props: Record<string, unknown> = {}) => {
    dom.reconfigure({ url });
    const m = await mount({ onSignOut: () => {}, onClose: undefined, ...props });
    await m.press(m.$(".ws-well"));
    const key = [...hubWindow()!.querySelectorAll("button")].find((b) => b.textContent === "Open hub page");
    return { m, key };
  };
  const left: (() => void)[] = [];
  const served = await open("https://hub.example/h/a1/malachite/", {
    onLeave: (go: () => void) => void left.push(go),
  });
  assert.ok(served.key, "the key is there");
  await served.m.press(served.key);
  assert.equal(left.length, 1, "what is unsaved is asked about first");
  assert.equal(hubWindow(), null, "the window closes for it");
  await served.m.done();

  const own = await open("http://127.0.0.1:4100/");
  assert.equal(own.key, undefined, "a page of no shared hub has none");
  await own.m.done();
  dom.reconfigure({ url: "about:blank" });
});

test("with onFiles, a hub's glyph opens the hub window and its name shows and hides the files", async () => {
  let files = 0;
  const m = await mount({ onFiles: () => void files++ });
  assert.deepEqual(m.parts(), ["ws-menu-key", "ws-well"], "the glyph's key, then the name");
  const key = m.$(".ws-menu-key"),
    name = m.$(".ws-well");
  // the glyph's key: the hub window, and its tooltip
  assert.ok(drawn(key.querySelector(".hub-mark"), "hub"));
  assert.equal(key.querySelector(".chev"), null, "nothing drops down");
  assert.equal(key.textContent, "");
  assert.equal(attr(key, "aria-haspopup"), "dialog");
  assert.equal(attr(key, "aria-expanded"), "false");
  assert.equal(attr(key, "aria-label"), "Hub: Furuta Lab · close");
  assert.equal(attr(key, "title"), "Hub: Furuta Lab · close");
  assert.equal(key.hasAttribute("aria-keyshortcuts"), false);
  // the name: Files and its keys
  assert.equal(name.querySelector(".nm")!.textContent, "Furuta Lab");
  assert.equal(name.querySelector(".chev"), null);
  assert.equal(name.querySelector(".hub-mark"), null);
  assert.equal(attr(name, "aria-label"), "Files");
  assert.equal(attr(name, "title"), "Files (Ctrl Shift E)");
  assert.equal(attr(name, "aria-keyshortcuts"), "Control+Shift+E");
  assert.equal(name.hasAttribute("aria-haspopup"), false);
  assert.equal(name.hasAttribute("aria-expanded"), false, "an app with a Files panel says nothing here");

  await m.press(name);
  assert.equal(files, 1);
  assert.equal(hubWindow(), null, "the name opens nothing over the page");
  await m.show({ filesOpen: true });
  assert.equal(attr(name, "aria-expanded"), "true", "open files press the name");
  assert.equal(attr(key, "aria-expanded"), "false", "and not the glyph's key");
  await m.show({ filesOpen: false });

  await m.press(key);
  assert.equal(files, 1, "the glyph's key shows no files");
  assert.equal(attr(key, "aria-expanded"), "true");
  const window = hubWindow()!;
  assert.equal(window.querySelector("h2")!.textContent, "Hub");
  assert.equal(window.querySelector(".detail-name")!.textContent, "Furuta Lab");
  assert.equal(window.querySelector(".detail-tags")!.textContent, "Local · /hubs/furuta-lab");
  assert.equal(window.textContent!.includes("Pump Study"), false, "no list of hubs");
  await pressEscape(window);
  assert.equal(hubWindow(), null);
  assert.equal(attr(key, "aria-expanded"), "false");
  await m.done();
});

test("a folder that is not a hub works the same way", async () => {
  let files = 0;
  const m = await mount({ workspace: FOLDER, onFiles: () => void files++ });
  assert.deepEqual(m.parts(), ["ws-menu-key", "ws-well"]);
  const key = m.$(".ws-menu-key"),
    name = m.$(".ws-well");
  assert.ok(drawn(key.querySelector(".ws-glyph svg"), "folder"), "the folder's glyph is the menu's key");
  assert.ok(key.querySelector(".chev"));
  assert.equal(attr(key, "aria-label"), "Folder: tank-level · switch or close");
  assert.equal(attr(name, "aria-label"), "Files");
  assert.equal(attr(name, "title"), "Files (Ctrl Shift E)");
  await m.press(name);
  assert.equal(files, 1);
  assert.equal(m.host.querySelector("[role=menu]"), null);
  await m.press(key);
  assert.equal(files, 1);
  assert.deepEqual(m.items(), ["Open folder…Ctrl Shift O", "Open recent", "Close folder"]);
  await m.done();
});

// a shared hub's page in a browser, as the apps give it: no hub list, no local folder, the hub's name for its root
const SHARED_HUB = { kind: "hub" as const, root: "Furuta Lab", hub: "h1", name: "Furuta Lab" };
const NOTHING_LOCAL = { workspace: SHARED_HUB, hubs: [], onClose: undefined };
const DATA = {
  holds: { notes: 3, runs: 1, models: 2, files: 9, bytes: 2048 },
  fileTypes: { notes: 3, models: 2, runs: 1, media: 0, others: 3 },
  recent: [],
};

test("a shared hub's page draws its own window: this hub, what it holds, and Sign out", async () => {
  let signedOut = 0,
    reads = 0;
  const m = await mount({
    ...NOTHING_LOCAL,
    onFiles: () => {},
    onSignOut: () => void signedOut++,
    hubData: async () => (reads++, DATA),
  });
  const key = m.$(".ws-menu-key");
  assert.equal(attr(key, "aria-label"), "Hub: Furuta Lab · sign out", "it says what it leads to");
  assert.equal(reads, 0, "nothing is read before it is asked for");
  await m.press(key);
  const window = hubWindow()!;
  assert.equal(window.querySelector(".detail-tags")!.textContent, "shared hub", "not the name said twice");
  assert.equal(window.querySelectorAll(".hub-stats > div").length, 5);
  assert.equal(reads, 1);
  const signOut = [...window.querySelectorAll<HTMLButtonElement>(".detail-end button")];
  assert.deepEqual(
    signOut.map((b) => b.textContent),
    ["Sign out"],
  );
  await m.press(signOut[0]);
  assert.equal(signedOut, 1);
  assert.equal(hubWindow(), null, "the window closes for what it was asked");
  await m.done();
});

test("in a Paperboat window the key asks the Launcher for the Hubs window, and the page draws none", async () => {
  await inLauncher(async (asked) => {
    // with two parts and with one, a shared hub and a hub of this computer
    for (const [more, selector, root] of [
      [{ onFiles: () => {} }, ".ws-menu-key", HUB.root],
      [{}, ".ws-well", HUB.root],
      [{ ...NOTHING_LOCAL, onSignOut: () => {} }, ".ws-well", SHARED_HUB.root],
    ] as const) {
      const m = await mount({ ...more, hubData: async () => assert.fail("the page reads nothing") });
      const key = m.$(selector);
      await m.press(key);
      assert.equal(hubWindow(), null);
      assert.equal(m.host.querySelector("[role=menu]"), null);
      assert.equal(attr(key, "aria-expanded"), "false");
      assert.deepEqual(asked.splice(0), [root], "with the folder the window is on");
      await m.done();
    }
    // a folder's menu is the page's own, and connects through the Launcher's window
    const m = await mount({ workspace: FOLDER });
    await m.press(m.$(".ws-well"));
    assert.deepEqual(m.items(), ["Open folder…Ctrl Shift O", "Open recent", "Connect to a hub…", "Close folder"]);
    assert.deepEqual(asked, []);
    await m.press(items(m).find((i) => i.textContent === "Connect to a hub…")!);
    assert.deepEqual(asked, [FOLDER.root]);
    await m.done();
  });
});

test("the app's unsaved question is the window's to ask before the Launcher takes it to another hub", async () => {
  const log: string[] = [];
  let ask: ((go: () => void) => void) | undefined;
  await inLauncher(async (_asked, win) => {
    win.onLeave = (fn: (go: () => void) => void) => {
      ask = fn;
      return () => log.push("stopped");
    };
    let go: (() => void) | undefined;
    const m = await mount({ onFiles: () => {}, onLeave: (then: () => void) => (go = then) });
    ask!(() => log.push("gone"));
    assert.deepEqual([...log], [], "the app asks first");
    await act(async () => go!());
    assert.deepEqual(log, ["gone"]);
    // the app's newest question is the one asked
    await m.show({ onLeave: () => log.push("asked again") });
    ask!(() => log.push("never"));
    assert.deepEqual(log, ["gone", "asked again"]);
    await m.done();
    assert.deepEqual(log, ["gone", "asked again", "stopped"]);
  });
});

test("the window goes once the page has drawn what was answered: the browser doesn't ask as well", async () => {
  let ask: ((go: () => void) => void) | undefined;
  await inLauncher(async (_asked, win) => {
    win.onLeave = (fn: (go: () => void) => void) => {
      ask = fn;
      return () => {};
    };
    /** Whether the browser would ask "Leave site?" now. */
    const warns = () => !dom.window.dispatchEvent(new dom.window.Event("beforeunload", { cancelable: true }));
    function App() {
      const [unsaved, setUnsaved] = useState(["pendulum.mo"]);
      useUnsavedFiles(unsaved, async () => {});
      // Don't save: what was typed is dropped, and the window goes
      const onLeave = (go: () => void) => {
        setUnsaved([]);
        go();
      };
      return h(WorkspaceWell, { workspace: HUB, hubs: HUBS, recent: [], onOpenFolder: () => {}, onLeave });
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(h(App)));
    assert.equal(warns(), true, "unsaved: it would ask");
    const warned: boolean[] = [];
    await act(async () => ask!(() => warned.push(warns())));
    assert.deepEqual(warned, [false], "gone once, with the warning off");
    await act(async () => root.unmount());
  });
});

test("Close hub in the Launcher's Hubs window is the app's own, in a hub only", async () => {
  let run: (() => void) | undefined;
  const stopped: string[] = [];
  await inLauncher(async (_asked, win) => {
    win.onCloseHub = (fn: () => void) => {
      run = fn;
      return () => stopped.push("stopped");
    };
    const m = await mount({ onFiles: () => {} });
    await act(async () => run!());
    assert.deepEqual(m.calls, ["close"]);
    await m.done();
    assert.deepEqual(stopped, ["stopped"]);
    run = undefined;
    const folder = await mount({ workspace: FOLDER, onFiles: () => {} });
    assert.equal(run, undefined, "a plain folder has no hub to close");
    await folder.done();
  });
});

test("a folder's menu shows an entry only with what does it, with a rule only between groups that show", async () => {
  const cases: [Record<string, unknown>, string[], string][] = [
    [{}, ["Open folder…Ctrl Shift O", "Open recent", "|", "Close folder"], "switch or close"],
    [{ onClose: undefined }, ["Open folder…Ctrl Shift O", "Open recent"], "switch"],
  ];
  for (const [props, rows, words] of cases) {
    const m = await mount({ workspace: FOLDER, onFiles: () => {}, ...props });
    const key = m.$(".ws-menu-key");
    assert.equal(attr(key, "aria-label"), `Folder: tank-level · ${words}`);
    await m.press(key);
    const menu = m.$<HTMLElement>("[role=menu]");
    assert.equal(menu.querySelector(".menu-head")!.textContent!.length > 0, true, "the menu names the workspace");
    const shown = [...menu.children]
      .filter((c) => !c.classList.contains("menu-head"))
      .map((c) => (c.tagName === "HR" ? "|" : c.textContent));
    assert.deepEqual(shown, rows);
    await m.done();
  }
});

test("a hub's key says what its window can do, and no more", async () => {
  for (const [props, words] of [
    [{}, " · close"],
    [{ onSignOut: () => {} }, " · close or sign out"],
    [{ ...NOTHING_LOCAL, onSignOut: () => {} }, " · sign out"],
    [NOTHING_LOCAL, ""],
  ] as const) {
    const m = await mount({ onFiles: () => {}, ...props });
    assert.equal(attr(m.$(".ws-menu-key"), "aria-label"), `Hub: Furuta Lab${words}`);
    await m.done();
  }
  await inLauncher(async () => {
    for (const [props, words] of [
      [NOTHING_LOCAL, "switch or close"],
      [{ onSignOut: () => {} }, "switch, close or sign out"],
    ] as const) {
      const m = await mount({ onFiles: () => {}, ...props });
      assert.equal(attr(m.$(".ws-menu-key"), "aria-label"), `Hub: Furuta Lab · ${words}`);
      await m.done();
    }
  });
});

test("Escape and a pick give the focus back to the menu's key; a press elsewhere keeps it", async () => {
  const m = await mount({ workspace: FOLDER, onFiles: () => {} });
  const key = m.$(".ws-menu-key");
  const item = (text: string) =>
    [...m.host.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((i) => i.textContent === text)!;
  const open = async () => {
    key.focus();
    await m.press(key);
  };
  const closed = () => m.host.querySelector("[role=menu]") === null;

  await open();
  await pressEscape(key);
  assert.ok(closed(), "Escape with the focus on the key");
  assert.equal(document.activeElement, key);

  await open();
  item("Close folder").focus();
  await pressEscape(item("Close folder"));
  assert.ok(closed(), "Escape from an entry");
  assert.equal(document.activeElement, key);

  await open();
  item("Close folder").focus();
  await m.press(item("Close folder"));
  assert.ok(closed(), "a pick");
  assert.deepEqual(m.calls, ["close"]);
  assert.equal(document.activeElement, key);

  const outside = document.createElement("input");
  document.body.append(outside);
  await open();
  outside.focus();
  await act(async () => outside.dispatchEvent(new dom.window.MouseEvent("pointerdown", { bubbles: true, button: 0 })));
  assert.ok(closed(), "a press outside");
  assert.equal(document.activeElement, outside);
  outside.remove();
  await m.done();
});

test("while a hub opens the key waits and the name says so; Files still works; a failure is said there", async () => {
  let files = 0,
    cancelled = 0;
  const m = await mount({ onFiles: () => void files++ });
  const key = m.$(".ws-menu-key"),
    name = m.$(".ws-well");
  await m.press(key);
  await m.show({
    opening: { name: "Pump Study", detail: "reading hub.toml", onCancel: () => void cancelled++ },
  });
  assert.equal(hubWindow(), null, "an opening closes the hub window");
  assert.equal(attr(key, "aria-disabled"), "true");
  assert.equal(attr(key, "title"), "Opening Pump Study… · reading hub.toml", "and says why it waits");
  await m.press(key);
  assert.equal(hubWindow(), null, "the key waits");
  assert.equal(attr(name, "aria-busy"), "true");
  assert.equal(name.hasAttribute("aria-disabled"), false);
  await m.press(name);
  assert.equal(files, 1, "the files of the hub still open");

  await later(2100);
  assert.ok(name.querySelector(".spinner"), "the name's part turns");
  assert.equal(name.querySelector(".nm")!.textContent, "Opening Pump Study…");
  assert.equal(attr(name, "aria-label"), "Files, Opening Pump Study…");
  assert.ok(key.querySelector(".hub-mark"), "the key keeps its glyph");
  const cancel = m.$(".key");
  assert.equal(cancel.textContent, "Cancel");
  assert.equal(name.nextElementSibling, cancel);
  await m.press(cancel);
  assert.equal(cancelled, 1);

  await m.show({ opening: { name: "Pump Study", error: "no such hub" } });
  assert.ok(name.classList.contains("bad"));
  assert.equal(name.querySelector('[role="alert"]')!.textContent, "couldn't open Pump Study");
  assert.equal(attr(name, "title"), "Couldn't open Pump Study: no such hub");
  assert.equal(attr(name, "aria-label"), "Files, couldn't open Pump Study");
  assert.equal(key.hasAttribute("aria-disabled"), false);
  assert.equal(attr(key, "title"), "Hub: Furuta Lab · close");
  await m.press(key);
  assert.ok(hubWindow(), "the key works after a failure");
  await m.done();
});

test("a status is said on the name's part", async () => {
  for (const [hub, words, bad] of [
    [{ ...HUBS[0], missing: true }, "can't find the folder", true],
    [{ ...HUBS[0], sync: { state: "syncing", text: "syncing 3 files" } }, "syncing 3 files", false],
  ] as const) {
    const m = await mount({ onFiles: () => {}, hubs: [hub] });
    const name = m.$(".ws-well");
    assert.equal(name.querySelector(".st")!.textContent, words);
    assert.equal(name.classList.contains("bad"), bad, words);
    assert.equal(attr(name, "aria-label"), `Files, ${words}`);
    assert.equal(m.$(".ws-menu-key").textContent, "");
    await m.done();
  }
});

// whether an <svg> in the page was drawn from the registry's icon `name`
const drawn = (svg: Element | null, name: IconName) => {
  const probe = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  probe.innerHTML = ICONS[name][1];
  return !!svg && svg.getAttribute("viewBox") === ICONS[name][0] && svg.innerHTML === probe.innerHTML;
};

test("a hub is drawn with the hub glyph, and Malachite's mark stays Malachite's", async () => {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () => root.render(h(HubMark, { size: 16 })));
  assert.ok(drawn(host.querySelector(".hub-mark"), "hub"), "HubMark draws the hub glyph");
  assert.ok(!drawn(host.querySelector(".hub-mark"), "mark-malachite"), "not Malachite's mark");

  await act(async () =>
    root.render(
      h(WorkspaceWell, {
        recent: [],
        onOpenFolder() {},
        onClose() {},
        workspace: { kind: "hub", root: "/hub", hub: "h", name: "Lab" },
        hubs: [{ id: "h", name: "Lab", place: "local", path: "/hub" }],
      }),
    ),
  );
  assert.ok(drawn(host.querySelector(".ws-well .hub-mark"), "hub"), "a hub's well draws the hub glyph");

  await act(async () => root.unmount());
});

const items = (m: Awaited<ReturnType<typeof mount>>) => [...m.host.querySelectorAll<HTMLElement>('[role^="menuitem"]')];

// WorkspaceWell's forms. With onFiles the glyph's key opens the menu and the name shows and hides the files; without it
// one control opens the menu. The menu's entries are the handlers the app gave: a shared hub's page gives only sign-out,
// and the menu's key is named after what its menu holds.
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
      'export { WorkspaceWell } from "./src/workspace/Workspace.tsx"; export { ConnectHub, HubMark } from "./src/hub/Hub.tsx";',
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
const { WorkspaceWell, ConnectHub, HubMark } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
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
          onConnect: call("connect"),
          onClose: call("close"),
          onSwitchHub: (id: string) => void calls.push(`switch ${id}`),
          onNewHub: call("newHub"),
          onUseFolder: call("useFolder"),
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
test("a well without onFiles is one control: the menu", async () => {
  for (const [workspace, glyph, name, title] of [
    [HUB, MARK, "Furuta Lab", "Hub: Furuta Lab · switch or close"],
    [
      FOLDER,
      '<span class="ws-glyph" style="color: var(--file-folder);"><svg pb-icon line></span>',
      "tank-level",
      "Folder: tank-level · switch, connect or close",
    ],
  ] as const) {
    const m = await mount({ workspace });
    assert.equal(
      outline(m.host.innerHTML),
      one(
        `<button type="button" class="ws-well" aria-haspopup="menu" aria-expanded="false" title="${title}">${glyph}<span class="nm">${name}</span>${CHEVRON}</button>`,
      ),
    );
    await m.press(m.$(".ws-well"));
    assert.ok(m.host.querySelector("[role=menu]"), "its press opens the menu");
    assert.equal(attr(m.$(".ws-well"), "aria-expanded"), "true");
    await m.done();
  }
});

test("with onFiles, a hub's glyph opens the menu and its name shows and hides the files", async () => {
  let files = 0;
  const m = await mount({ onFiles: () => void files++ });
  assert.deepEqual(m.parts(), ["ws-menu-key", "ws-well"], "the glyph's key, then the name");
  const key = m.$(".ws-menu-key"),
    name = m.$(".ws-well");
  // the glyph's key: the menu, its chevron and its tooltip
  assert.ok(drawn(key.querySelector(".hub-mark"), "hub"));
  assert.ok(key.querySelector(".chev"), "the chevron is beside the glyph");
  assert.equal(key.textContent, "");
  assert.equal(attr(key, "aria-haspopup"), "menu");
  assert.equal(attr(key, "aria-expanded"), "false");
  assert.equal(attr(key, "aria-label"), "Hub: Furuta Lab · switch or close");
  assert.equal(attr(key, "title"), "Hub: Furuta Lab · switch or close");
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
  assert.equal(m.host.querySelector("[role=menu]"), null, "the name opens no menu");
  await m.show({ filesOpen: true });
  assert.equal(attr(name, "aria-expanded"), "true", "open files press the name");
  assert.equal(attr(key, "aria-expanded"), "false", "and not the glyph's key");
  await m.show({ filesOpen: false });
  assert.equal(attr(name, "aria-expanded"), "false");

  await m.press(key);
  assert.equal(files, 1, "the glyph's key shows no files");
  assert.equal(attr(key, "aria-expanded"), "true");
  assert.equal(attr(name, "aria-expanded"), "false", "an open menu doesn't press the name");
  const menu = m.$<HTMLElement>("[role=menu]");
  assert.equal(key.nextElementSibling, menu, "the menu follows its key, for the keyboard");
  assert.equal(menu.getAttribute("aria-label"), "Hub");
  assert.deepEqual(m.items(), [
    "Switch hub",
    "Furuta Lab",
    "Pump Study",
    "New hub…",
    "Use a local folder instead…",
    "Close hub",
  ]);
  await m.press(key);
  assert.equal(m.host.querySelector("[role=menu]"), null, "a second press closes it");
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
  assert.equal(attr(key, "aria-label"), "Folder: tank-level · switch, connect or close");
  assert.equal(attr(name, "aria-label"), "Files");
  assert.equal(attr(name, "title"), "Files (Ctrl Shift E)");
  await m.press(name);
  assert.equal(files, 1);
  assert.equal(m.host.querySelector("[role=menu]"), null);
  await m.press(key);
  assert.equal(files, 1);
  assert.deepEqual(m.items(), ["Open folder…Ctrl Shift O", "Open recent", "Connect to a hub…", "Close folder"]);
  await m.done();
});

// a shared hub's page in a browser, as the apps give it: no hub list, no local folder, the hub's name for its root
const SHARED_HUB = { kind: "hub" as const, root: "Furuta Lab", hub: "h1", name: "Furuta Lab" };
const NOTHING_LOCAL = {
  workspace: SHARED_HUB,
  hubs: [],
  onClose: undefined,
  onSwitchHub: undefined,
  onNewHub: undefined,
  onUseFolder: undefined,
};

test("a shared hub's page has the same two parts; its menu holds a greyed Reveal and Sign out of shared hub", async () => {
  let files = 0,
    signedOut = 0;
  const m = await mount({ ...NOTHING_LOCAL, onFiles: () => void files++, onSignOut: () => void signedOut++ });
  assert.deepEqual(m.parts(), ["ws-menu-key", "ws-well"]);
  const key = m.$(".ws-menu-key"),
    name = m.$(".ws-well");
  assert.ok(drawn(key.querySelector(".hub-mark"), "hub"));
  assert.ok(key.querySelector(".chev"));
  assert.equal(attr(key, "aria-haspopup"), "menu");
  assert.equal(attr(key, "aria-label"), "Hub: Furuta Lab · sign out", "it says what its menu is for");
  assert.equal(attr(key, "title"), "Hub: Furuta Lab · sign out");
  assert.equal(attr(name, "aria-label"), "Files");
  assert.equal(attr(name, "title"), "Files (Ctrl Shift E)");
  assert.equal(attr(name, "aria-keyshortcuts"), "Control+Shift+E");
  await m.press(name);
  assert.equal(files, 1);
  await m.show({ filesOpen: true });
  assert.equal(attr(name, "aria-expanded"), "true");
  await m.press(key);
  const menu = m.$<HTMLElement>("[role=menu]"),
    head = menu.querySelector(".menu-head")!;
  assert.equal(head.textContent, "Furuta Lab", "the head names the hub");
  assert.ok(drawn(head.querySelector(".hub-mark"), "hub"));
  // the folder is on another computer: Reveal stays in its place, greyed with why; other hubs are left out
  assert.deepEqual(m.items(), ["Reveal in file manageron the host", "Sign out of shared hub"]);
  const [reveal, signOut] = [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  assert.equal(attr(reveal, "aria-disabled") ?? String(reveal.disabled), "true");
  signOut.focus();
  await m.press(signOut);
  assert.equal(signedOut, 1);
  assert.equal(files, 1);
  assert.equal(m.host.querySelector("[role=menu]"), null);
  assert.equal(document.activeElement, key);
  await m.done();
});

test("an entry shows only with its handler, with a rule only between groups that show", async () => {
  const hubs = ["Switch hub", "Furuta Lab", "Pump Study"],
    folder = "Use a local folder instead…";
  // the props, the menu's rows and the words its key's name ends with
  const cases: [Record<string, unknown>, string[], string][] = [
    [{}, [...hubs, "New hub…", "|", folder, "|", "Close hub"], "switch or close"],
    [{ onSwitchHub: undefined }, ["New hub…", "|", folder, "|", "Close hub"], "switch or close"],
    [{ onSwitchHub: undefined, onNewHub: undefined }, [folder, "|", "Close hub"], "switch or close"],
    [{ onNewHub: undefined }, [...hubs, "|", folder, "|", "Close hub"], "switch or close"],
    [{ onUseFolder: undefined }, [...hubs, "New hub…", "|", "Close hub"], "switch or close"],
    [{ onClose: undefined }, [...hubs, "New hub…", "|", folder], "switch"],
    [{ onSwitchHub: undefined, onNewHub: undefined, onUseFolder: undefined }, ["Close hub"], "close"],
    [
      { onSignOut: () => {} },
      [
        ...hubs,
        "New hub…",
        "|",
        folder,
        "Reveal in file manageron the host",
        "|",
        "Close hub",
        "Sign out of shared hub",
      ],
      "switch, close or sign out",
    ],
    [
      { ...NOTHING_LOCAL, onSignOut: () => {} },
      ["Reveal in file manageron the host", "|", "Sign out of shared hub"],
      "sign out",
    ],
    [NOTHING_LOCAL, [], ""],
    [
      { workspace: FOLDER },
      ["Open folder…Ctrl Shift O", "Open recent", "|", "Connect to a hub…", "|", "Close folder"],
      "switch, connect or close",
    ],
    [
      { workspace: FOLDER, onConnect: undefined },
      ["Open folder…Ctrl Shift O", "Open recent", "|", "Close folder"],
      "switch or close",
    ],
    [
      { workspace: FOLDER, onClose: undefined },
      ["Open folder…Ctrl Shift O", "Open recent", "|", "Connect to a hub…"],
      "switch or connect",
    ],
  ];
  for (const [props, rows, words] of cases) {
    const m = await mount({ onFiles: () => {}, ...props });
    const key = m.$(".ws-menu-key"),
      what = `${(props.workspace as typeof FOLDER | undefined)?.kind === "folder" ? "Folder: tank-level" : "Hub: Furuta Lab"}`,
      named = words ? `${what} · ${words}` : what;
    assert.equal(attr(key, "aria-label"), named);
    assert.equal(attr(key, "title"), named);
    await m.press(key);
    const menu = m.$<HTMLElement>("[role=menu]");
    assert.equal(menu.querySelector(".menu-head")!.textContent!.length > 0, true, "the menu names the workspace");
    const shown = [...menu.children]
      .filter((c) => !c.classList.contains("menu-head"))
      .map((c) => (c.tagName === "HR" ? "|" : c.textContent));
    assert.deepEqual(shown, rows, named);
    await m.done();
  }
});

test("Escape and a pick give the focus back to the menu's key; a press elsewhere keeps it", async () => {
  const m = await mount({ onFiles: () => {} });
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
  item("Pump Study").focus();
  await pressEscape(item("Pump Study"));
  assert.ok(closed(), "Escape from an entry");
  assert.equal(document.activeElement, key);

  await open();
  item("Pump Study").focus();
  await m.press(item("Pump Study"));
  assert.ok(closed(), "a pick");
  assert.deepEqual(m.calls, ["switch h2"]);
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

test("while a hub opens the menu waits and the name says so; Files still works; a failure is said there", async () => {
  let files = 0,
    cancelled = 0;
  const m = await mount({ onFiles: () => void files++ });
  const key = m.$(".ws-menu-key"),
    name = m.$(".ws-well");
  await m.press(key);
  await m.show({
    opening: { name: "Pump Study", detail: "reading hub.toml", onCancel: () => void cancelled++ },
  });
  assert.equal(m.host.querySelector("[role=menu]"), null, "an opening closes the menu");
  assert.equal(attr(key, "aria-disabled"), "true");
  assert.equal(attr(key, "title"), "Opening Pump Study… · reading hub.toml", "and says why it waits");
  await m.press(key);
  assert.equal(m.host.querySelector("[role=menu]"), null, "the menu waits");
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
  assert.equal(attr(key, "title"), "Hub: Furuta Lab · switch or close");
  await m.press(key);
  assert.ok(m.host.querySelector("[role=menu]"), "the menu works after a failure");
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

test("a hub is drawn with the hub glyph, a cloud hub with its cloud, and Malachite's mark stays Malachite's", async () => {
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

  await act(async () =>
    root.render(
      h(ConnectHub, {
        app: "Simplicial",
        hubs: [
          { id: "1", name: "tank-lab", place: "local", path: "~/hubs/tank-lab" },
          {
            id: "2",
            name: "lab-cluster",
            place: "remote",
            path: "hub.example.org:4100",
            address: "hub.example.org:4100",
          },
          { id: "3", name: "pump-rig", place: "google-drive", path: "My Drive/Paperboat/pump-rig" },
        ],
        onConnect() {},
        onNew() {},
        onClose() {},
      }),
    ),
  );
  const rows = [...document.querySelectorAll(".hub-pick")].map((r) => r.querySelector("svg"));
  assert.deepEqual(
    rows.slice(0, 3).map((svg) => (["hub", "cloud"] as const).find((n) => drawn(svg, n)) ?? "?"),
    ["hub", "hub", "cloud"],
    "local and remote hubs the hub glyph, a cloud hub the cloud",
  );
  await act(async () => root.unmount());
});

const items = (m: Awaited<ReturnType<typeof mount>>) => [...m.host.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
/** A click of the mouse (detail 1); `press` is one of the keyboard's (detail 0). */
const click = (el: Element) =>
  act(async () => el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail: 1 })));

test("in a remote hub's window the Launcher draws the hub's menu: the key asks for it, and the page draws none", async () => {
  const asked: [{ left: number; bottom: number }, boolean][] = [];
  const win = {
    platform: "linux",
    showHubMenu: (at: { left: number; bottom: number }, keys: boolean) => asked.push([at, keys]),
  };
  Object.assign(dom.window, { paperboatWindow: win });
  try {
    // with two parts and with one
    for (const [more, selector] of [
      [{ onFiles: () => {} }, ".ws-menu-key"],
      [{}, ".ws-well"],
    ] as const) {
      const m = await mount({ ...NOTHING_LOCAL, ...more, onSignOut: () => {} });
      const key = m.$(selector);
      assert.equal(attr(key, "title"), "Hub: Furuta Lab · switch, close or sign out");
      await click(key);
      await m.press(key);
      assert.equal(m.host.querySelector("[role=menu]"), null);
      assert.equal(attr(key, "aria-expanded"), "false");
      assert.deepEqual(asked.splice(0), [
        [{ left: 0, bottom: 0 }, false],
        [{ left: 0, bottom: 0 }, true],
      ]);
      await m.done();
    }
    // a folder's menu is the page's own
    const m = await mount({ workspace: FOLDER });
    await m.press(m.$(".ws-well"));
    assert.ok(m.host.querySelector("[role=menu]"));
    assert.deepEqual(asked, []);
    await m.done();
  } finally {
    delete (dom.window as { paperboatWindow?: unknown }).paperboatWindow;
  }
});

test("a local window's hub menu lists the Launcher's remote hubs after its own, and goes there after onLeave", async () => {
  const log: string[] = [];
  Object.assign(dom.window, {
    paperboatShell: {
      reveal: () => {},
      remoteHubs: async () => [
        { id: "r1", name: "Shared Lab" },
        { id: "r2", name: "Rig Bench", why: "unavailable" },
      ],
      openRemoteHub: (id: string) => log.push(`open ${id}`),
    },
  });
  try {
    let go: (() => void) | undefined;
    const m = await mount({ onFiles: () => {}, onLeave: (then: () => void) => (go = then) });
    await m.press(m.$(".ws-menu-key"));
    assert.deepEqual(m.items().slice(0, 6), [
      "Switch hub",
      "Furuta Lab",
      "Pump Study",
      "Shared Labremote",
      "Rig Benchunavailable",
      "New hub…",
    ]);
    const unavailable = items(m).find((i) => i.textContent === "Rig Benchunavailable")!;
    await m.press(unavailable);
    assert.equal(go, undefined, "a greyed hub opens nothing");
    await m.press(items(m).find((i) => i.textContent === "Shared Labremote")!);
    assert.deepEqual(log, [], "the app asks about unsaved work first");
    go!();
    assert.deepEqual(log, ["open r1"]);
    assert.deepEqual(m.calls, []);
    await m.done();

    // an app that can't switch hubs lists none, local or remote
    const n = await mount({ onFiles: () => {}, onSwitchHub: undefined });
    await n.press(n.$(".ws-menu-key"));
    assert.ok(!n.items().includes("Shared Labremote"));
    await n.done();
  } finally {
    delete (dom.window as { paperboatShell?: unknown }).paperboatShell;
  }
});

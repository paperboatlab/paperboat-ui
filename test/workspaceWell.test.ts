// WorkspaceWell's forms. With onFiles the glyph's key opens the menu and the name shows and hides the files; a shared
// session's one control opens the files, and a well without onFiles opens the menu, both as they were before the two
// parts swapped (their markup here was taken from main at 91e4e24).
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
          onOpenInMalachite: call("malachite"),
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
const guest = (cls: string, expanded: string, busy: string, inside: string) =>
  one(
    `<button type="button" class="${cls}"${expanded} aria-label="Files"${busy} title="Hub: Furuta Lab · Files">${inside}</button>`,
  );
const NAME = '<span class="nm">Furuta Lab</span>';
const SPINNER = (size: number) =>
  `<span class="spinner" style="--s: ${size}px;" aria-hidden="true"><i><b></b><em></em><em></em><em></em><em></em></i></span>`;

test("a shared session's one control is as it was, markup for markup, and a press opens the files", async () => {
  const files = { onFiles: () => assert.fail("the Files key of the two parts"), onHubFiles: () => {} };
  let opened = 0;
  files.onHubFiles = () => void opened++;
  const states: [string, Record<string, unknown>, string, number][] = [
    ["idle", {}, guest("ws-well", "", "", `${MARK}${NAME}`), 1],
    ["files open", { filesOpen: true }, guest("ws-well", ' aria-expanded="true"', "", `${MARK}${NAME}`), 1],
    [
      "syncing",
      { hubs: [{ ...HUBS[0], sync: { state: "syncing", text: "syncing 3 files" } }] },
      guest(
        "ws-well",
        "",
        "",
        `${MARK}${NAME}<span class="app-malachite">${SPINNER(12)}</span><span class="st" title="syncing 3 files">syncing 3 files</span>`,
      ),
      1,
    ],
    [
      "missing",
      { hubs: [{ ...HUBS[0], missing: true }] },
      guest(
        "ws-well bad",
        "",
        "",
        `${MARK}${NAME}<span class="st" title="can't find the folder">can't find the folder</span>`,
      ),
      1,
    ],
    [
      "a failed opening",
      { opening: { name: "Pump Study", error: "no such hub" } },
      guest("ws-well bad", "", "", `${MARK}${NAME}<span class="st" role="alert">couldn't open Pump Study</span>`),
      1,
    ],
  ];
  for (const [what, props, markup, presses] of states) {
    const m = await mount({ ...files, ...props });
    assert.equal(outline(m.host.innerHTML), markup, what);
    assert.ok(drawn(m.$<Element>(".hub-mark"), "hub"), `${what}: the hub glyph`);
    opened = 0;
    await m.press(m.$(".ws-well"));
    assert.equal(opened, presses, `${what}: the files`);
    assert.equal(m.host.querySelector("[role=menu]"), null, `${what}: no menu`);
    await m.done();
  }
  // while another hub opens it waits, then says so, with Cancel
  let cancelled = 0;
  const m = await mount({ ...files, opening: { name: "Pump Study", onCancel: () => void cancelled++ } });
  opened = 0;
  await m.press(m.$(".ws-well"));
  assert.equal(opened, 0, "a press waits");
  await later(2100);
  assert.equal(
    outline(m.host.innerHTML),
    one(
      `<button type="button" class="ws-well" aria-label="Files" aria-disabled="true" aria-busy="true" title="Hub: Furuta Lab · Files">${SPINNER(14)}<span class="nm">Opening Pump Study…</span></button><button type="button" class="key quiet sm">Cancel</button>`,
    ),
  );
  await m.press(m.$(".key"));
  assert.equal(cancelled, 1);
  await m.done();
});

test("a well without onFiles is one control, as it was: the menu", async () => {
  for (const [workspace, glyph, name, title] of [
    [HUB, MARK, "Furuta Lab", "Hub: Furuta Lab"],
    [
      FOLDER,
      '<span class="ws-glyph" style="color: var(--file-folder);"><svg pb-icon line></span>',
      "tank-level",
      "Folder: tank-level",
    ],
  ] as const) {
    const m = await mount({ workspace });
    assert.equal(
      outline(m.host.innerHTML),
      one(
        `<button type="button" class="ws-well" aria-haspopup="menu" aria-expanded="false" title="${title} · switch, connect or close">${glyph}<span class="nm">${name}</span>${CHEVRON}</button>`,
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
  assert.equal(attr(key, "aria-label"), "Hub: Furuta Lab · switch, connect or close");
  assert.equal(attr(key, "title"), "Hub: Furuta Lab · switch, connect or close");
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
    "Open in Malachite",
    "Use a local folder instead…",
    "Close hub",
  ]);
  await m.press(key);
  assert.equal(m.host.querySelector("[role=menu]"), null, "a second press closes it");
  await m.done();
});

test("a folder that is not a hub works the same way, in a shared session too", async () => {
  for (const onHubFiles of [undefined, () => assert.fail("a folder has no one control")]) {
    let files = 0;
    const m = await mount({ workspace: FOLDER, onFiles: () => void files++, onHubFiles });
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
  assert.equal(attr(key, "title"), "Hub: Furuta Lab · switch, connect or close");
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

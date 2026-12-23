// A package made from a hub shows the hub glyph, in its row and in the From hub badge of its head, not the Malachite
// app's tile (owner, 2026-12-21: the hub glyph stands for a hub everywhere). A package that belongs to the Malachite app
// keeps the tile. Driven in jsdom.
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
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/packages-hub-test.mjs");
await build({
  stdin: {
    contents: 'export { ComesWithBadge, FromHubBadge, PackageHead, PackageRow } from "./src/packages/index.ts";',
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
  loader: { ".css": "empty", ".webp": "file" },
});
const { ComesWithBadge, FromHubBadge, PackageHead, PackageRow } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function mount(component: unknown, props: Record<string, unknown>) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () => root.render(h(component as never, props as never)));
  return { host, done: () => act(async () => root.unmount()) };
}

// whether an <svg> was drawn from the registry's icon `name`
const drawn = (svg: Element | null | undefined, name: IconName) => {
  const probe = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  probe.innerHTML = ICONS[name][1];
  return !!svg && svg.getAttribute("viewBox") === ICONS[name][0] && svg.innerHTML === probe.innerHTML;
};
const pkg = (name: string, more: object = {}) => ({ name, version: "0.3.0", addons: [], ...more });

test("a package from a hub: its row ends with the hub glyph and the hub's name, not the Malachite tile", async () => {
  const m = await mount(PackageRow, { pkg: pkg("mytools", { fromHub: { id: "h1", name: "Pump study" } }) });
  const end = m.host.querySelector(".pp-end.hub")!;
  assert.equal(end.textContent, "Pump study");
  assert.ok(!end.querySelector("img"), "no app tile");
  const glyph = end.querySelector("svg");
  assert.ok(drawn(glyph, "hub"), "the hub glyph");
  assert.ok(!glyph!.classList.contains("hub-mark"), "in ink: the text's colour, not Malachite's");
  assert.equal(glyph!.getAttribute("width"), "16", "the size the kit draws (.pb-icon is 16 px), not one it overrides");
  assert.equal(end.getAttribute("title"), "From hub Pump study: it updates with the hub");
  await m.done();
});

test("a package from a hub: the From hub badge in its head has the hub glyph, not the Malachite tile", async () => {
  let m = await mount(FromHubBadge, { hub: { id: "h1", name: "Pump study" } });
  let badge = m.host.querySelector(".pp-badge")!;
  assert.equal(badge.textContent, "From hub Pump study");
  assert.ok(!badge.querySelector("img"), "no app tile");
  assert.ok(drawn(badge.querySelector("svg"), "hub"), "the hub glyph");
  assert.equal(badge.getAttribute("title"), "It lives in the hub Pump study: it updates with the hub");
  await m.done();
  m = await mount(PackageHead, { pkg: pkg("mytools", { fromHub: { id: "h1", name: "Pump study" } }) });
  badge = m.host.querySelector(".pp-badge")!;
  assert.ok(drawn(badge.querySelector("svg"), "hub"), "the same in the package head");
  assert.ok(!badge.querySelector("img"));
  await m.done();
});

test("a package that belongs to the Malachite app keeps the Malachite tile, in its row and in its head", async () => {
  const pinnedBy = { app: "malachite", label: "Malachite" };
  let m = await mount(PackageRow, { pkg: pkg("notes-kit", { pinnedBy }) });
  let tile = m.host.querySelector<HTMLImageElement>(".pp-end.app img");
  assert.match(tile?.src ?? "", /marks\/malachite\/rest\.webp$/);
  assert.ok(!m.host.querySelector(".pp-end.app svg"), "no hub glyph");
  await m.done();
  m = await mount(ComesWithBadge, { pinnedBy });
  tile = m.host.querySelector<HTMLImageElement>(".pp-badge img");
  assert.match(tile?.src ?? "", /marks\/malachite\/rest\.webp$/);
  assert.ok(!m.host.querySelector(".pp-badge svg"));
  await m.done();
});

test("a hub package that Malachite also pins: its row and head show Malachite, not the hub (as before)", async () => {
  const both = pkg("notes-kit", {
    fromHub: { id: "h1", name: "Pump study" },
    pinnedBy: { app: "malachite", label: "Malachite" },
  });
  let m = await mount(PackageRow, { pkg: both });
  const end = m.host.querySelector(".pp-end")!;
  assert.ok(end.classList.contains("app"), "the row's end is the app's");
  assert.ok(end.querySelector("img"), "with its tile");
  assert.ok(!end.querySelector("svg"), "no hub glyph");
  assert.equal(end.textContent, "with Malachite");
  await m.done();
  m = await mount(PackageHead, { pkg: both });
  assert.equal(m.host.querySelector(".pp-badge")?.textContent, "Comes with Malachite");
  assert.equal(m.host.querySelectorAll(".pp-badge").length, 1, "the From hub badge is not shown beside it");
  await m.done();
});

test("a hub package with an update: the row still shows the hub, the head the From hub badge and no newer version", async () => {
  const updating = pkg("mytools", { fromHub: { id: "h1", name: "Pump study" }, update: "0.4.0" });
  let m = await mount(PackageRow, { pkg: updating });
  const end = m.host.querySelector(".pp-end")!;
  assert.ok(end.classList.contains("hub"));
  assert.ok(drawn(end.querySelector("svg"), "hub"));
  assert.ok(!m.host.textContent!.includes("→"), "no arrow in the row");
  await m.done();
  m = await mount(PackageHead, { pkg: updating });
  assert.ok(!m.host.textContent!.includes("→"), "no arrow in the head: the app's Update key says the version");
  assert.ok(drawn(m.host.querySelector(".pp-badge svg"), "hub"));
  await m.done();
});

test("a package head keeps only its warning in view: what describes it is in its name's hint", async () => {
  const m = await mount(PackageHead, {
    pkg: pkg("bench-kit", { license: "MIT" }),
    tags: "from a folder",
    warning: "unverified",
  });
  const name = m.host.querySelector(".pp-name")!,
    hint = m.host.querySelector("[role=tooltip]")!;
  assert.equal(name.getAttribute("aria-describedby"), hint.id);
  assert.equal(name.getAttribute("tabindex"), "0", "reached with the keyboard");
  assert.ok(hint.textContent!.includes("MIT") && hint.textContent!.includes("from a folder"), hint.textContent!);
  assert.ok(!hint.textContent!.includes("unverified"), "the warning is not tucked away");
  assert.ok(m.host.querySelector(".pp-head")!.textContent!.includes("unverified"));
  await m.done();
});

test("only a row that draws its own end takes the shared layout; an app's own end is left as it was", async () => {
  const hubbed = pkg("mytools", { fromHub: { id: "h1", name: "Pump study" } });
  let m = await mount(PackageRow, { pkg: hubbed });
  assert.ok(m.host.querySelector(".pp-row")!.classList.contains("has-end"), "its own end");
  await m.done();
  m = await mount(PackageRow, { pkg: hubbed, end: h("span", { className: "pp-end" }, "waiting") });
  assert.ok(!m.host.querySelector(".pp-row")!.classList.contains("has-end"), "the app's end");
  await m.done();
  m = await mount(PackageRow, { pkg: pkg("plain") });
  assert.ok(!m.host.querySelector(".pp-row")!.classList.contains("has-end"), "no end at all");
  await m.done();
});

test("only the From hub badge may be cut to its head: a Comes with badge is never", async () => {
  let m = await mount(FromHubBadge, { hub: { id: "h1", name: "Pump study" } });
  assert.ok(m.host.querySelector(".pp-badge")!.classList.contains("pp-hub-badge"));
  await m.done();
  m = await mount(ComesWithBadge, { pinnedBy: { app: "malachite", label: "Malachite" } });
  assert.ok(!m.host.querySelector(".pp-badge")!.classList.contains("pp-hub-badge"));
  await m.done();
});

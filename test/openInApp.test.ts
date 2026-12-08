// Opening another app's page, the one way every app does it (QA of Morph mode, 2026-12-08): a double click opens one
// window, not three (B4); the well's Open in Malachite goes through the setting like a file does (B3); a file menu's
// Open in <app> comes from the manifests, never a stub (B2); an empty Switch app… says why (E5).
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { openInItem } from "../src/workspace/morph.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true, url: "http://127.0.0.1:30473/" });
const opened: [string, string][] = [];
dom.window.open = ((url: string, name: string) => { opened.push([url, name]); return null; }) as typeof dom.window.open;
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true });
const out = path.join(import.meta.dirname, "../node_modules/.cache/open-in-app-test.mjs");
await build({
  stdin: { contents: 'export { openAnywhere, openInApp, AppSwitcher, switchEmpty } from "./src/workspace/index.ts";', resolveDir: path.join(import.meta.dirname, ".."), loader: "ts" },
  bundle: true, format: "esm", platform: "node", packages: "external", outfile: out, jsx: "automatic", logLevel: "silent",
  loader: { ".webp": "dataurl", ".woff2": "file", ".woff": "file", ".ttf": "file" },
});
const { openAnywhere, openInApp, AppSwitcher, switchEmpty } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const apps = [{ name: "malachite", label: "Malachite", opens: ["md"] }, { name: "julix", label: "Julix", opens: ["jl"] }];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("New window: a double click on another app's file (click, click, dblclick) opens one window, not three (B4)", async () => {
  opened.length = 0;
  let asked = 0, settled = 0;
  const openIn = async (app: string, p: string) => { asked++; await wait(20); return { url: `http://127.0.0.1:30500/?open=${p}&app=${app}` }; };
  const here: string[] = [];
  const o = { apps, self: "julix", here: (p: string) => here.push(p), openIn, mode: "window", before: async () => (settled++, true) };
  await Promise.all([openAnywhere("README.md", o), openAnywhere("README.md", o), openAnywhere("README.md", o)]);
  assert.equal(asked, 1, "the server is asked once");
  assert.equal(settled, 1, "unsaved work is settled once");
  assert.deepEqual(opened, [["http://127.0.0.1:30500/?open=README.md&app=malachite", "Malachite"]]);
  // the dblclick's own event comes a moment after the first open went: still the same opening
  await openAnywhere("README.md", o);
  assert.equal(opened.length, 1);
  // this app's own files open here, every time
  await openAnywhere("fit.jl", o);
  await openAnywhere("fit.jl", o);
  assert.deepEqual(here, ["fit.jl", "fit.jl"]);
});

test("another file, or the same one later, opens again; a refused save opens nothing", async () => {
  opened.length = 0;
  const page = (f: string) => async () => ({ url: `http://127.0.0.1:30500/?open=${f}` });
  await openInApp({ app: "malachite", label: "Malachite", file: "a.md" }, page("a.md"), { mode: "window", path: "notes/a.md" });
  await openInApp({ app: "malachite", label: "Malachite", file: "a.md" }, page("a.md"), { mode: "window", path: "other/a.md" });
  assert.equal(opened.length, 2, "two files of one name are two openings");
  await wait(850);
  await openInApp({ app: "malachite", label: "Malachite", file: "a.md" }, page("a.md"), { mode: "window", path: "notes/a.md" });
  assert.equal(opened.length, 3, "a second click well after the first is a second ask");
  await openInApp({ app: "julix", label: "Julix", file: "b.jl" }, page("b.jl"), { mode: "window", before: async () => false });
  assert.equal(opened.length, 3);
  // the save goes through on the next press, at once: that press opens it (a refused one holds nothing back)
  await openInApp({ app: "julix", label: "Julix", file: "b.jl" }, page("b.jl"), { mode: "window", before: async () => true });
  assert.equal(opened.length, 4);
});

test("the hub's Open in Malachite goes through the setting: its page, never a window the server opens (B3)", async () => {
  opened.length = 0;
  // no <Morph> mounted (a page that never morphs) or New window: a window named for the app, as the Launcher opens it
  await openInApp({ app: "malachite", label: "Malachite" }, async () => ({ url: "http://127.0.0.1:30500/" }), { mode: "morph" });
  assert.deepEqual(opened, [["http://127.0.0.1:30500/", "Malachite"]]);
  // a page that doesn't answer: the promise says so, nothing opens
  await assert.rejects(openInApp({ app: "articula", label: "Articula" }, async () => { throw new Error("not installed"); }), /not installed/);
  assert.equal(opened.length, 1);
});

test("a file menu's Open in <app>: the manifests' owner, enabled; none for this app's own files or an unknown type (B2)", () => {
  const ran: string[] = [];
  const item = openInItem("pedal/knobs.jl", apps, "malachite", (a) => ran.push(a.name));
  assert.equal(item?.label, "Open in Julix");
  assert.equal(item?.disabled, undefined);
  item!.run();
  assert.deepEqual(ran, ["julix"]);
  assert.equal(openInItem("notes/a.md", apps, "malachite", () => {}), null);
  assert.equal(openInItem("data.csv", apps, "malachite", () => {}), null);
});

test("an empty Switch app… says why, an example's too, instead of Nothing matches “” (E5)", async () => {
  const host = document.getElementById("r")!, root = createRoot(host);
  await act(async () => root.render(h(AppSwitcher, { items: [], labels: {}, example: true, onApp: () => {}, onFile: () => {}, onClose: () => {} })));
  const said = host.querySelector(".search-empty")?.textContent ?? "";
  assert.equal(said, switchEmpty(true));
  assert.match(said, /example keeps no recent files/);
  assert.doesNotMatch(said, /Nothing matches/);
  await act(async () => root.render(h(AppSwitcher, { items: [], labels: {}, onApp: () => {}, onFile: () => {}, onClose: () => {} })));
  assert.equal(host.querySelector(".search-empty")?.textContent, switchEmpty(false));
  await act(async () => root.unmount());
});

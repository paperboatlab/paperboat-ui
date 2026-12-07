// Make a package from these… in an app (paperboat#259, P7): the words the kit's MakePackageDialog shows for the files an
// app's files panel chose (from `paperboat package make --dry-run`), and the flow every app shares, driven in jsdom with
// a stand-in for the app's server: the dry run, Make into a folder or the hub, Install it for me now, the toast, a
// refusal's words with nothing written. Simplicial, Articula, Julix and Malachite use it.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { makeBecomesOf, makeFilesOf, makeItem, type MakeDry } from "../src/packages/make.ts";

const dry: MakeDry = {
  name: "mytools", folder: "/hub/packages/mytools",
  files: [
    { file: "/hub/lib/level-controller.pss", kind: "subsystem-library", label: "Subsystems", by: "app simplicial" },
    { file: "/hub/lib/tank.pss", kind: "subsystem-library", label: "Subsystems", by: "app simplicial" },
    { file: "/hub/data/flow.csv", kind: null, label: null, by: null },
  ],
  addons: [{ kind: "subsystem-library", name: "mytools", files: ["/hub/lib/level-controller.pss", "/hub/lib/tank.pss"] }],
};

test("the files: each with what takes it, in the folder's words; one nothing takes is greyed, never chosen", () => {
  assert.deepEqual(makeFilesOf(dry, "/hub/"), [
    { path: "lib/level-controller.pss", takes: "Subsystems", chosen: true },
    { path: "lib/tank.pss", takes: "Subsystems", chosen: true },
    { path: "data/flow.csv", takes: null, chosen: false },
  ]);
});

test("it becomes: a subsystem library by the shelf's names, a runtime's module by the CLI's, going to who takes it", () => {
  const files = makeFilesOf(dry, "/hub");
  assert.deepEqual(makeBecomesOf(dry, files, "/hub", { simplicial: "Simplicial" }), [
    { goesTo: "Subsystems · Simplicial", name: "mytools/level-controller, mytools/tank", from: "2 .pss" },
  ]);
  const one: MakeDry = { ...dry, addons: [{ kind: "subsystem-library", name: "mytools", files: ["/hub/lib/tank.pss"] }] };
  assert.deepEqual(makeBecomesOf(one, files, "/hub"), [{ goesTo: "Subsystems · simplicial", name: "mytools/tank", from: "tank.pss" }]);
  const mo: MakeDry = { ...dry, addons: [{ kind: "modelica-library", name: "Mytools", files: ["/w/Valve.mo"] }],
    files: [{ file: "/w/Valve.mo", kind: "modelica-library", label: "Modelica library", by: "runtime omc" }] };
  assert.deepEqual(makeBecomesOf(mo, makeFilesOf(mo, "/w"), "/w"), [{ goesTo: "Modelica library · omc", name: "Mytools", from: "Valve.mo" }]);
});

test("the menu item: how many files; none chosen, the app's words for how to choose them", () => {
  const run = () => {};
  assert.deepEqual(makeItem(["a.mo", "b.mo"], run, "x"), { id: "make-package", label: "Make a package from these…", meta: "2 files", run });
  assert.deepEqual(makeItem(["a.mo"], run, "x"), { id: "make-package", label: "Make a package from these…", meta: "1 file", run });
  assert.deepEqual(makeItem([], run, "choose models in Files first"), { id: "make-package", label: "Make a package from these…", run, disabled: true, why: "choose models in Files first" });
});

// ---- the flow, in jsdom
const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true, url: "http://localhost/" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
for (const k of ["innerWidth", "innerHeight"] as const) Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const) Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/make-flow-test.mjs");
await build({
  stdin: { contents: 'export { MakePackage } from "./src/packages/index.ts";', resolveDir: path.join(import.meta.dirname, ".."), loader: "ts" },
  bundle: true, format: "esm", platform: "node", packages: "external", outfile: out, jsx: "automatic", logLevel: "silent", loader: { ".css": "empty" },
});
const { MakePackage } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");
const sleep = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

type Toast = { id?: number; title: string; detail?: string; state?: string; actions?: { label: string }[] };
function stand(refuse = false) {
  const said: string[] = [], toasts: Toast[] = [], made: unknown[] = [];
  const mo = (f: string) => ({ file: f, kind: f.endsWith(".mo") ? "modelica-library" : null, label: f.endsWith(".mo") ? "Modelica library" : null, by: f.endsWith(".mo") ? "runtime omc" : null });
  const calls = {
    make: async (b: { name: string; files: string[]; dry?: boolean; to?: string; license?: string }) => {
      said.push(`make ${b.name} ${b.files.join(" ")}${b.dry ? " --dry-run" : ""}${b.to ? ` --to ${b.to}` : ""}${b.license ? ` --license ${b.license}` : ""}`);
      if (!b.dry && refuse) throw new Error("a package folder mytools is already there\nmore");
      const files = b.files.map((f) => `/w/${f}`);
      return { name: b.name, folder: `${b.to ?? "/w/packages"}/${b.name}`, files: files.map(mo), addons: [{ kind: "modelica-library", name: b.name[0].toUpperCase() + b.name.slice(1), files: files.filter((f) => f.endsWith(".mo")) }] };
    },
    install: async (folder: string, onLine: (l: string) => void) => { said.push(`install --from ${folder}`); onLine("installing"); },
    pack: async () => "packed",
    openPackages: async () => { said.push("packages"); },
  };
  let n = 0;
  const show = (t: Toast) => { toasts.push(t); return t.id ?? ++n; };
  return { said, toasts, made, calls, show };
}

async function mount(props: Record<string, unknown>) {
  const host = document.getElementById("r")!, root = createRoot(host);
  await act(async () => root.render(h(MakePackage as never, props as never)));
  await sleep(10);
  const key = (words: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === words);
  const type = async (text: string) => {
    const input = host.querySelector<HTMLInputElement>(".make-package input[aria-label=Name]")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    await sleep(300);  // the dry run is asked again as the name settles
  };
  const click = (el: Element) => act(async () => { el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
  return { host, key, type, click, done: () => act(async () => root.unmount()) };
}

test("the flow: what takes each file, then made into the folder chosen last time, installed for you, one toast", async () => {
  localStorage.setItem("app.make.folder", "/out");
  const s = stand();
  let closed = 0;
  const d = await mount({ paths: ["Valve.mo", "notes.txt"], root: "/w", calls: s.calls, show: s.show, pickFolder: async () => null, folderKey: "app.make.folder",
    lead: "From Articula: the models you selected.", licenceHint: (k: string[]) => (k.includes("modelica-library") ? "models: CC-BY-4.0; free, always" : undefined),
    onMade: (m: unknown) => s.made.push(m), onClose: () => closed++ });
  assert.match(d.host.textContent!, /From Articula: the models you selected\./);
  assert.match(d.host.textContent!, /nothing takes \.txt/);
  await d.type("mytools");
  assert.match(d.host.querySelector(".make-becomes")!.textContent!, /Modelica library · omc.*Mytools.*Valve\.mo/);
  assert.match(d.host.textContent!, /models: CC-BY-4\.0; free, always/);
  assert.match(d.host.textContent!, /\/out\/mytools/, "Where: the folder made into last time");
  await d.click(d.key("Make package")!);
  await sleep(20);
  assert.deepEqual(s.said.filter((l) => !l.includes("--dry-run")), ["make mytools Valve.mo --to /out --license CC-BY-4.0", "install --from /out/mytools"]);
  assert.equal(s.said[0], "make package Valve.mo notes.txt --dry-run", "what takes each file: all of them, once");
  assert.equal(closed, 1);
  const last = s.toasts.at(-1)!;
  assert.equal(last.title, "mytools 0.1.0 made");
  assert.equal(last.detail, "in /out/mytools · installed for you · 1 add-on");
  assert.deepEqual(last.actions?.map((a) => a.label), ["Show in Packages", "Save as .pbpkg…"]);
  assert.deepEqual(s.made, [{ name: "mytools", folder: "/out/mytools", addons: [{ kind: "modelica-library", name: "Mytools", files: ["/w/Valve.mo"] }], installed: true }]);
  await d.done();
});

test("the flow in a hub: its packages/ first, no folder; a refusal is make's words and the dialog stays", async () => {
  localStorage.clear();
  const s = stand(true);
  let closed = 0;
  const d = await mount({ paths: ["Valve.mo"], root: "/w", hub: "Pump study", calls: s.calls, show: s.show, pickFolder: async () => null, folderKey: "app.make.folder", onClose: () => closed++ });
  await d.type("mytools");
  assert.match(d.host.textContent!, /In this hub: Pump study\/packages\/mytools/);
  await d.click(d.key("Make package")!);
  await sleep(20);
  assert.ok(s.said.includes("make mytools Valve.mo --license CC-BY-4.0"), "no --to: the app's server makes it in the hub");
  assert.equal(closed, 0);
  assert.deepEqual(s.toasts.at(-1), { title: "mytools can't be made", detail: "a package folder mytools is already there · nothing was written", state: "failed" });
  assert.ok(!s.said.some((l) => l.startsWith("install")));
  await d.done();
});

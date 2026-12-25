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
import {
  makeAddedFiles,
  makeBecomesOf,
  makeFilesOf,
  makeItem,
  makeNeedsOf,
  makeTakenFrom,
  makeThere,
  type MakeDry,
} from "../src/packages/make.ts";

const dry: MakeDry = {
  name: "mytools",
  folder: "/hub/packages/mytools",
  files: [
    { file: "/hub/lib/level-controller.pss", kind: "subsystem-library", label: "Subsystems", by: "app simplicial" },
    { file: "/hub/lib/tank.pss", kind: "subsystem-library", label: "Subsystems", by: "app simplicial" },
    { file: "/hub/data/flow.csv", kind: null, label: null, by: null },
  ],
  addons: [
    { kind: "subsystem-library", name: "mytools", files: ["/hub/lib/level-controller.pss", "/hub/lib/tank.pss"] },
  ],
};

test("the files: each with what takes it, in the folder's words; one nothing takes is greyed, never chosen", () => {
  assert.deepEqual(makeFilesOf(dry, "/hub/"), [
    { path: "lib/level-controller.pss", takes: "Subsystems", chosen: true },
    { path: "lib/tank.pss", takes: "Subsystems", chosen: true },
    { path: "data/flow.csv", takes: null, chosen: false },
  ]);
});

test("the files: one the dry run says why about keeps the words", () => {
  const held = { file: "/hub/a.runtime.toml", kind: null, label: null, by: null, why: "needs host permission" };
  assert.deepEqual(makeFilesOf({ ...dry, files: [held] }, "/hub"), [
    { path: "a.runtime.toml", takes: null, chosen: false, why: "needs host permission" },
  ]);
});

test("it becomes: a subsystem library by the shelf's names, a runtime's module by the CLI's, going to who takes it", () => {
  const files = makeFilesOf(dry, "/hub");
  assert.deepEqual(makeBecomesOf(dry, files, "/hub", { simplicial: "Simplicial" }), [
    { goesTo: "Subsystems · Simplicial", name: "mytools/level-controller, mytools/tank", from: "2 .pss" },
  ]);
  const one: MakeDry = {
    ...dry,
    addons: [{ kind: "subsystem-library", name: "mytools", files: ["/hub/lib/tank.pss"] }],
  };
  assert.deepEqual(makeBecomesOf(one, files, "/hub"), [
    { goesTo: "Subsystems · simplicial", name: "mytools/tank", from: "tank.pss" },
  ]);
  const mo: MakeDry = {
    ...dry,
    addons: [{ kind: "modelica-library", name: "Mytools", files: ["/w/Valve.mo"] }],
    files: [{ file: "/w/Valve.mo", kind: "modelica-library", label: "Modelica library", by: "runtime omc" }],
  };
  assert.deepEqual(makeBecomesOf(mo, makeFilesOf(mo, "/w"), "/w"), [
    { goesTo: "Modelica library · omc", name: "Mytools", from: "Valve.mo" },
  ]);
});

test("needs: a row for each, at its range when it has one, with the files that need it", () => {
  assert.deepEqual(makeNeedsOf(dry), [], "a server that reads none");
  const control = { kind: "toolkit", name: "control", range: "^0.3.1", files: dry.addons[0].files };
  const lib = { kind: "modelica-library", name: "Buildings", files: ["/w/Room.mo"] };
  assert.deepEqual(makeNeedsOf({ ...dry, needs: [control, lib] }), [
    { what: "control ^0.3.1", from: "from level-controller.pss, tank.pss" },
    { what: "Buildings", from: "from Room.mo" },
  ]);
});

test("the name taken: where the package of that name you have comes from, only for the name the dry run was asked", () => {
  const index = { ...dry, installed: { name: "mytools", source: "index:paperboat-index", hub: null } };
  assert.equal(makeTakenFrom(index, "mytools"), "paperboat-index");
  assert.equal(makeTakenFrom(index, "mytool"), undefined, "asked for another name");
  assert.equal(
    makeTakenFrom({ ...dry, installed: { name: "mytools", source: "path:/x", hub: "Pump study" } }, "mytools"),
    "hub Pump study",
  );
  assert.equal(
    makeTakenFrom({ ...dry, installed: { name: "mytools", source: "/home/me/mytools", hub: null } }, "mytools"),
    "/home/me/mytools",
  );
  assert.equal(makeTakenFrom({ ...dry, installed: null }, "mytools"), undefined);
  assert.equal(makeTakenFrom(dry, "mytools"), undefined, "a server that doesn't say");
  assert.equal(makeTakenFrom(null, "mytools"), undefined);
});

test("Add files…: those something takes, unticked, after the files listed; none twice, none nothing takes", () => {
  const files = makeFilesOf(dry, "/hub");
  const more: MakeDry = {
    ...dry,
    files: [
      { file: "/hub/lib/tank.pss", kind: "subsystem-library", label: "Subsystems", by: "app simplicial" },
      { file: "/hub/src/fit.jl", kind: "julia-package", label: "Julia package", by: "runtime julia" },
      { file: "/hub/notes.txt", kind: null, label: null, by: null },
    ],
  };
  assert.deepEqual(makeAddedFiles(files, more, "/hub"), [
    ...files,
    { path: "src/fit.jl", takes: "Julia package", chosen: false },
  ]);
});

test("the menu item: how many files; none chosen, the app's words for how to choose them", () => {
  const run = () => {};
  assert.deepEqual(makeItem(["a.mo", "b.mo"], run, "x"), {
    id: "make-package",
    label: "Make a package from these…",
    meta: "2 files",
    run,
  });
  assert.deepEqual(makeItem(["a.mo"], run, "x"), {
    id: "make-package",
    label: "Make a package from these…",
    meta: "1 file",
    run,
  });
  assert.deepEqual(makeItem([], run, "choose models in Files first"), {
    id: "make-package",
    label: "Make a package from these…",
    run,
    disabled: true,
    why: "choose models in Files first",
  });
});

test("a folder that is there: the answer for this name and this folder only, never one from another folder", () => {
  const said = { ...dry, folder: "/out/mytools", there: true };
  assert.equal(makeThere(said, "mytools", "/out"), true);
  assert.equal(makeThere(said, "mytools", "/out/"), true);
  assert.equal(makeThere(said, "tools", "/out"), false, "asked for another name");
  assert.equal(makeThere(said, "mytools", "/other"), false, "a server that drops `to` looked in its own folder");
  assert.equal(makeThere(said, "mytools"), true, "in the hub: the server's own folder is the one");
  assert.equal(makeThere({ ...said, there: false }, "mytools", "/out"), false);
  assert.equal(makeThere(dry, "mytools"), false, "a server that leaves it out");
  assert.equal(makeThere(null, "mytools"), false);
});

// ---- the flow, in jsdom
const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true, url: "http://localhost/" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  localStorage: dom.window.localStorage,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener", "getComputedStyle"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/make-flow-test.mjs");
await build({
  stdin: {
    contents:
      'export { MakePackage } from "./src/packages/index.ts"; export { Toasts, useToasts } from "./src/index.ts";',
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
  loader: { ".css": "empty" },
});
const { MakePackage, Toasts, useToasts } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");
const sleep = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

type Toast = { id?: number; title: string; detail?: string; state?: string; actions?: { label: string }[] };
function stand(
  refuse = false,
  installed: MakeDry["installed"] = null,
  slow = 0,
  o: { put?: number | void; version?: string; there?: string[]; listed?: string; notInstalled?: string } = {
    put: 2,
    version: "0.1.0",
  },
) {
  const said: string[] = [],
    toasts: Toast[] = [],
    made: unknown[] = [];
  const mo = (f: string) => ({
    file: f,
    kind: f.endsWith(".mo") ? "modelica-library" : null,
    label: f.endsWith(".mo") ? "Modelica library" : null,
    by: f.endsWith(".mo") ? "runtime omc" : null,
  });
  const calls = {
    make: async (b: { name: string; files: string[]; dry?: boolean; to?: string; license?: string }) => {
      said.push(
        `make ${b.name} ${b.files.join(" ")}${b.dry ? " --dry-run" : ""}${b.to ? ` --to ${b.to}` : ""}${b.license ? ` --license ${b.license}` : ""}`,
      );
      if (!b.dry && refuse) throw new Error("a package folder mytools is already there\nmore");
      // as the CLI's dry run for a hub whose settings have the package
      if (b.dry && !b.to && o.listed === b.name) throw new Error(`Furuta Lab already has ${b.name} in its [packages]`);
      const files = b.files.map((f) => `/w/${f}`);
      if (slow && b.dry && b.name === "slow") await new Promise((r) => setTimeout(r, slow));
      return {
        name: b.name,
        folder: `${b.to ?? "/w/packages"}/${b.name}`,
        ...(b.dry ? { there: !!o.there?.includes(`${b.to ?? "/w/packages"}/${b.name}`) } : {}),
        ...(b.dry || !o.version ? {} : { version: o.version }),
        files: files.map(mo),
        installed: b.dry && installed?.name === b.name ? installed : null,
        addons: [
          {
            kind: "modelica-library",
            name: b.name[0].toUpperCase() + b.name.slice(1),
            files: files.filter((f) => f.endsWith(".mo")),
          },
        ],
      };
    },
    install: async (folder: string, onLine: (l: string) => void) => {
      said.push(`install --from ${folder}`);
      onLine("installing");
      if (o.notInstalled) throw new Error(o.notInstalled);
      return o.put;
    },
    pack: async () => "packed",
    others: async () => {
      said.push("others");
      return ["Valve.mo", "Pipe.mo", "readme.txt"];
    },
    openPackages: async () => {
      said.push("packages");
    },
  };
  let n = 0;
  const show = (t: Toast) => {
    toasts.push(t);
    return t.id ?? ++n;
  };
  return { said, toasts, made, calls, show };
}

async function mount(props: Record<string, unknown>) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () => root.render(h(MakePackage as never, props as never)));
  await sleep(10);
  return { host, ...drive(host), done: () => act(async () => root.unmount()) };
}

/** The dialog's name field, and the keys in `host`, as a person uses them. */
function drive(host: HTMLElement) {
  const key = (words: string) =>
    [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === words);
  const type = async (text: string) => {
    const input = host.querySelector<HTMLInputElement>(".make-package input[aria-label=Name]")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    await sleep(300); // the dry run is asked again as the name settles
  };
  const click = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
  return { key, type, click };
}

test("the flow: what takes each file, then made into the folder chosen last time, installed for you, one toast", async () => {
  localStorage.setItem("app.make.folder", "/out");
  const s = stand();
  let closed = 0;
  const d = await mount({
    paths: ["Valve.mo", "notes.txt"],
    root: "/w",
    calls: s.calls,
    show: s.show,
    pickFolder: async () => null,
    folderKey: "app.make.folder",
    lead: "From Articula: the models you selected.",
    licenceHint: (k: string[]) => (k.includes("modelica-library") ? "models: CC-BY-4.0; free, always" : undefined),
    onMade: (m: unknown) => s.made.push(m),
    onClose: () => closed++,
  });
  assert.match(d.host.textContent!, /From Articula: the models you selected\./);
  assert.match(d.host.textContent!, /nothing takes \.txt/);
  await d.type("mytools");
  assert.match(d.host.querySelector(".make-becomes")!.textContent!, /Modelica library · omc.*Mytools.*Valve\.mo/);
  assert.match(d.host.textContent!, /models: CC-BY-4\.0; free, always/);
  assert.match(d.host.textContent!, /\/out\/mytools/, "Where: the folder made into last time");
  await d.click(d.key("Make package")!);
  await sleep(20);
  assert.deepEqual(
    s.said.filter((l) => !l.includes("--dry-run")),
    ["make mytools Valve.mo --to /out --license CC-BY-4.0", "install --from /out/mytools"],
  );
  assert.equal(s.said[0], "make package Valve.mo notes.txt --dry-run", "what takes each file: all of them, once");
  assert.equal(closed, 1);
  const last = s.toasts.at(-1)!;
  assert.equal(last.title, "mytools 0.1.0 made", "the version make's answer says");
  assert.equal(
    last.detail,
    "in /out/mytools · installed for you · 2 app packages",
    "what install says it put in, not the dry run's 1",
  );
  assert.deepEqual(
    last.actions?.map((a) => a.label),
    ["Show in Packages", "Save as .pbpkg…"],
  );
  assert.deepEqual(s.made, [
    {
      name: "mytools",
      folder: "/out/mytools",
      addons: [{ kind: "modelica-library", name: "Mytools", files: ["/w/Valve.mo"] }],
      installed: true,
    },
  ]);
  await d.done();
});

test("a file the server saved under another name is the one the toast names; no Launcher, no Show in Packages", async () => {
  const s = stand();
  const { openPackages: _, ...calls } = s.calls;
  const d = await mount({
    paths: ["Valve.mo"],
    root: "/w",
    hub: "Pump study",
    installWhy: "Only the host can install it.",
    calls: { ...calls, pack: async () => ({ line: "packed", file: "mytools-0.1.0-2.pbpkg" }) },
    show: s.show,
    pickFolder: async () => ".",
    folderKey: "app.make.folder",
    onClose: () => {},
  });
  await d.type("mytools");
  await d.click(d.key("Make package")!);
  await sleep(20);
  const made = s.toasts.at(-1)! as Toast & { actions: { label: string; run: () => void }[] };
  assert.deepEqual(
    made.actions.map((a) => a.label),
    ["Save as .pbpkg…"],
  );
  assert.ok(!s.said.some((l) => l.startsWith("install")), "nothing is installed");
  await act(async () => made.actions[0].run());
  await sleep(20);
  assert.equal(s.toasts.at(-1)!.title, "Saved mytools-0.1.0-2.pbpkg");
  await d.done();
});

test("the flow in a hub: its packages/ first, no folder; a refusal is make's words and the dialog stays", async () => {
  localStorage.clear();
  const s = stand(true);
  let closed = 0;
  const d = await mount({
    paths: ["Valve.mo"],
    root: "/w",
    hub: "Pump study",
    calls: s.calls,
    show: s.show,
    pickFolder: async () => null,
    folderKey: "app.make.folder",
    onClose: () => closed++,
  });
  await d.type("mytools");
  assert.match(d.host.textContent!, /In this hub: Pump study\/packages\/mytools/);
  await d.click(d.key("Make package")!);
  await sleep(20);
  assert.ok(
    s.said.includes("make mytools Valve.mo --license CC-BY-4.0"),
    "no --to: the app's server makes it in the hub",
  );
  assert.equal(closed, 0);
  const { actions, ...toast } = s.toasts.at(-1)!;
  assert.deepEqual(toast, {
    title: "mytools can't be made",
    detail: "a package folder mytools is already there · nothing was written",
    state: "failed",
    msg: "kit.msg.package-not-made",
  });
  assert.deepEqual(
    actions?.map((a) => a.label),
    ["Details"],
    "its other lines",
  );
  assert.ok(!s.said.some((l) => l.startsWith("install")));
  await d.done();
});

test("a folder that is there: said before Make, which is off until the name or the place changes; paths from ~", async () => {
  localStorage.setItem("app.make.folder", "/home/me/out");
  const there = ["/home/me/out/mytools", "/w/packages/hubtools", "/w/packages/stray"];
  const s = stand(false, { name: "mytools", source: "index:paperboat-index", hub: null }, 0, {
    put: 1,
    version: "0.1.0",
    there,
    listed: "hubtools",
  });
  const d = await mount({
    paths: ["Valve.mo"],
    root: "/w",
    hub: "Furuta Lab",
    home: "/home/me",
    calls: s.calls,
    show: s.show,
    pickFolder: async () => "/home/me/other",
    folderKey: "app.make.folder",
    onClose: () => {},
  });
  const warned = () => [...d.host.querySelectorAll(".make-taken")].map((w) => w.textContent!.trim());
  const [inHub, inFolder] = d.host.querySelectorAll<HTMLInputElement>("input[name=make-where]");
  const said = "is already in this folder.Choose another name or place.";
  await d.type("stray");
  assert.deepEqual(warned(), [`stray ${said}`], "a folder in the hub's packages/ that its settings don't have");
  await d.type("hubtools");
  assert.deepEqual(warned(), [`hubtools ${said}`], "a package of the hub's");
  assert.equal(d.key("Make package")!.disabled, true);
  await d.click(inFolder);
  assert.deepEqual(warned(), [], "another place: gone at once, before its own answer");
  await sleep(300);
  assert.deepEqual(warned(), []);
  assert.equal(d.key("Make package")!.disabled, false);
  assert.match(d.host.textContent!, /~\/out\/hubtools/, "Where: the folder from ~");
  assert.ok(s.said.includes("make hubtools Valve.mo --dry-run --to /home/me/out"), "the dry run is asked there");
  await d.type("mytools");
  assert.deepEqual(warned(), [`mytools ${said}`], "in the folder; the name that is installed too isn't said beside it");
  assert.equal(d.key("Make package")!.disabled, true);
  await d.click(inHub);
  await sleep(300);
  assert.match(warned().join(), /^A package named mytools is installed/, "not in the hub, where Make is on");
  assert.equal(d.key("Make package")!.disabled, false);
  await d.click(d.key("Change…")!);
  await sleep(300);
  await d.click(d.key("Make package")!);
  await sleep(20);
  assert.equal(s.toasts.at(-1)!.detail, "in ~/other/mytools · installed for you · 1 app package");
  assert.ok(s.said.includes("install --from /home/me/other/mytools"), "the CLI is given the whole path");
  await d.done();
});

test("Details: all of a refused install, in a dialog, though Make a package is closed; none for one line", async () => {
  const all = "mytools can't be installed; nothing was changed:\n  PumpLib needs Fluids 4\n  you have 3.2";
  for (const why of [all, "no space left on the disk\n"]) {
    localStorage.setItem("app.make.folder", "/out");
    const s = stand(false, null, 0, { notInstalled: why, version: "0.1.0" });
    let close = () => {};
    // the app: its toasts, and the dialog until it closes
    const { createElement, useState } = await import("react");
    function App() {
      const { toasts, show, dismiss } = useToasts();
      const [open, setOpen] = useState(true);
      close = () => setOpen(false);
      return createElement(
        "div",
        null,
        open &&
          createElement(MakePackage, {
            paths: ["Valve.mo"],
            root: "/w",
            calls: s.calls,
            show,
            pickFolder: async () => null,
            folderKey: "app.make.folder",
            onClose: () => close(),
          }),
        createElement(Toasts, { toasts, onDismiss: dismiss }),
      );
    }
    const host = document.getElementById("r")!,
      root = createRoot(host);
    await act(async () => root.render(createElement(App)));
    const d = drive(host);
    await d.type("mytools");
    await d.click(d.key("Make package")!);
    await sleep(20);
    assert.equal(document.querySelector(".make-package"), null, "made: the dialog is closed");
    const keys = [...host.querySelectorAll(".toast-acts button")].map((b) => b.textContent);
    if (why !== all) {
      assert.deepEqual(keys, ["Show in Packages", "Save as .pbpkg…"]);
      assert.match(host.querySelector(".toast small")!.textContent!, /not installed: no space left on the disk$/);
    } else {
      assert.deepEqual(keys, ["Details", "Show in Packages", "Save as .pbpkg…"]);
      assert.match(host.querySelector(".toast small")!.textContent!, /can't be installed; nothing was changed$/);
      await d.click(d.key("Details")!);
      const dialog = document.querySelector(".dialog")!;
      assert.equal(dialog.querySelector("h2")!.textContent, "mytools 0.1.0 can't be installed");
      assert.equal(dialog.querySelector("pre")!.textContent, all);
      await d.click([...dialog.querySelectorAll("button")].find((b) => b.textContent === "Close")!);
      assert.equal(document.querySelector(".dialog"), null);
    }
    await act(async () => root.unmount());
  }
});

test("the name taken is warned of, never refused; Add files… adds what something takes, unticked", async () => {
  localStorage.clear();
  const s = stand(false, { name: "control", source: "index:paperboat-index", hub: null });
  const d = await mount({
    paths: ["Valve.mo"],
    root: "/w",
    calls: s.calls,
    show: s.show,
    pickFolder: async () => null,
    folderKey: "k",
    onClose: () => {},
  });
  await d.type("control");
  assert.match(
    d.host.querySelector(".make-taken")!.textContent!,
    /A package named control is installed.*from paperboat-index/,
  );
  await d.type("mytools");
  assert.equal(d.host.querySelector(".make-taken"), null);
  await d.click(d.key("Add files…")!);
  await sleep(20);
  assert.ok(s.said.includes("make package Pipe.mo readme.txt --dry-run"), "only the files not listed yet");
  const rows = [...d.host.querySelectorAll<HTMLLabelElement>(".choice-row")].map(
    (l) => `${l.querySelector(".choice-head")!.textContent} ${l.querySelector("input")!.checked}`,
  );
  assert.deepEqual(rows, ["Valve.mo true", "Pipe.mo false"]);
  await d.done();
});

test("what the files need: of the chosen ones only; one in no package is said once there is a name, and Make stays on", async () => {
  localStorage.setItem("k", "/out");
  const s = stand();
  // as an app's server answers: what these files need, and the CLI's words on the one no package has
  const make = async (b: Parameters<typeof s.calls.make>[0]) => {
    const needs = b.files.includes("Room.mo")
      ? [{ kind: "modelica-library", name: "Buildings", range: "12.0.0", files: ["/w/Room.mo"] }]
      : [];
    const why = `${b.name} needs modelica-library Buildings, which is in no package: who installs ${b.name} has to add it`;
    return { ...(await s.calls.make(b)), needs, unpackaged: needs.map(({ kind, name }) => ({ kind, name, why })) };
  };
  const d = await mount({
    paths: ["Valve.mo", "Room.mo"],
    root: "/w",
    calls: { ...s.calls, make },
    show: s.show,
    pickFolder: async () => null,
    folderKey: "k",
    onClose: () => {},
  });
  await sleep(300);
  const becomes = () => d.host.querySelector(".make-becomes")!.textContent!;
  assert.match(becomes(), /NeedsBuildings 12\.0\.0from Room\.mo/);
  assert.equal(d.host.querySelector(".make-taken"), null, "no name yet, so no sentence with one");
  await d.type("rooms");
  assert.equal(
    d.host.querySelector(".make-taken")?.textContent,
    "rooms needs modelica-library Buildings, which is in no package: who installs rooms has to add it",
  );
  assert.equal(d.key("Make package")!.disabled, false);
  // without the file that needs it, neither is there
  const room = [...d.host.querySelectorAll(".choice-row")].find((r) => r.textContent!.includes("Room.mo"))!;
  await d.click(room.querySelector("input")!);
  await sleep(300);
  assert.doesNotMatch(becomes(), /Needs/);
  assert.equal(d.host.querySelector(".make-taken"), null);
  await d.done();
});

test("no Add files… when the app can't list more; a slower dry run for an older name never wins", async () => {
  localStorage.clear();
  const s = stand(false, null, 500);
  const { others: _, ...calls } = s.calls;
  const d = await mount({
    paths: ["Valve.mo"],
    root: "/w",
    calls,
    show: s.show,
    pickFolder: async () => null,
    folderKey: "k",
    onClose: () => {},
  });
  assert.equal(d.key("Add files…"), undefined);
  await d.type("slow");
  await d.type("fast");
  await sleep(500);
  assert.match(d.host.querySelector(".make-becomes")!.textContent!, /Fast/);
  await d.done();
});

test("picking (Malachite's Settings › Hub): the files offered under their folders, none chosen", async () => {
  localStorage.clear();
  const s = stand();
  const d = await mount({
    paths: ["models/Valve.mo", "models/Pipe.mo"],
    root: "/w",
    pick: true,
    calls: s.calls,
    show: s.show,
    pickFolder: async () => null,
    folderKey: "k",
    onClose: () => {},
  });
  assert.doesNotMatch(d.host.textContent!, /Make a package from 2 files/, "the Launcher's title: no count");
  assert.ok(d.host.querySelector(".choice-group"), "grouped under their folders");
  assert.deepEqual(
    [...d.host.querySelectorAll<HTMLInputElement>(".choice-row input")].map((i) => i.checked),
    [false, false],
  );
  await d.done();
});

test("installed for you says what install put in: none is a warning; no version from make, none assumed", async () => {
  for (const [put, version, title, detail, state] of [
    [
      0,
      "0.2.0",
      "mytools 0.2.0 made",
      "in /out/mytools · installed, but no app package went in · paperboat package status mytools",
      "warning",
    ],
    [undefined, undefined, "mytools made", "in /out/mytools · installed for you · 1 app package", "done"], // an app's install that says no count: the dry run's
  ] as const) {
    localStorage.setItem("app.make.folder", "/out");
    const s = stand(false, null, 0, { put, version });
    const d = await mount({
      paths: ["Valve.mo"],
      root: "/w",
      calls: s.calls,
      show: s.show,
      pickFolder: async () => null,
      folderKey: "app.make.folder",
      onMade: (m: unknown) => s.made.push(m),
      onClose: () => {},
    });
    await d.type("mytools");
    await d.click(d.key("Make package")!);
    await sleep(20);
    const last = s.toasts.at(-1)!;
    assert.equal(last.title, title);
    assert.equal(last.detail, detail);
    assert.equal(last.state, state);
    assert.equal(
      (s.made[0] as { installed: boolean }).installed,
      put !== 0,
      "nothing went in: not installed, so the app loads none",
    );
    await d.done();
  }
});

test("no files something takes (a folder of only a CSV, Malachite QA N4): the dialog opens empty, with no error", async () => {
  localStorage.clear();
  const s = stand();
  const d = await mount({
    paths: [],
    root: "/w",
    calls: s.calls,
    show: s.show,
    pickFolder: async () => null,
    folderKey: "k",
    onClose: () => {},
  });
  assert.deepEqual(s.toasts, [], 'not "Can\'t read the files": nothing was unreadable');
  assert.deepEqual(s.said, [], "make is asked nothing about no files");
  assert.ok(d.key("Add files…"), "Add files… is there");
  await d.done();
});

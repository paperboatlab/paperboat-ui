// NeedsNotice and MakePackageDialog (paperboat#259, P7), driven in jsdom. The notice: a row per need, Install all from
// two (from one where the app says, a hub's), one key per state, Details only on a refusal, × hides it, and nothing
// while every need is met. The dialog: the name focused and selected, a greyed file never chosen, Make only with a file,
// a name and a place, the taken warning, the Launcher's files under their folders, Where one radio group, and the
// switch's words a label.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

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
const out = path.join(import.meta.dirname, "../node_modules/.cache/packages-dialogs-test.mjs");
await build({
  stdin: {
    contents: 'export { NeedsNotice, MakePackageDialog, MakePackage } from "./src/packages/index.ts";',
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
const { NeedsNotice, MakePackageDialog, MakePackage } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

type Props = Record<string, unknown>;
async function mount(component: unknown, props: Props) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () => root.render(h(component as never, props as never)));
  const buttons = () => [...host.querySelectorAll<HTMLButtonElement>("button")];
  const key = (words: string) => buttons().find((b) => b.textContent?.includes(words));
  const click = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
  const rerender = (more: Props) => act(async () => root.render(h(component as never, { ...props, ...more } as never)));
  return { host, root, key, click, rerender, done: () => act(async () => root.unmount()) };
}

const need = (more: Props) => ({
  kind: "toolkit",
  name: "control",
  range: "^0.3.1",
  state: "missing",
  have: null,
  from: null,
  install: null,
  ...more,
});
const control = { package: "control", version: "0.3.1", update: false };

test("the notice: a row per need, Install all from two, and from one where the app says (a hub's)", async () => {
  const said: string[] = [];
  const two = [
    need({ install: control }),
    need({ name: "ibpsa", state: "old", have: "2.1.0", install: { package: "ibpsa", version: "3.0.1", update: true } }),
  ];
  const n = await mount(NeedsNotice, {
    title: "lift-control.pss needs 2 packages.",
    needs: two,
    onInstall: () => {},
    onInstallAll: (all: unknown[]) => said.push(`all ${all.length}`),
    onHide: () => {},
  });
  assert.equal(n.host.querySelectorAll(".needs-row").length, 2);
  assert.equal(n.host.querySelector(".needs-notice")?.getAttribute("aria-label"), "lift-control.pss needs 2 packages.");
  await n.click(n.key("Install all (2)")!);
  assert.deepEqual(said, ["all 2"]);
  await n.rerender({ needs: [two[0], need({ name: "mytools", state: "ok", have: "0.2.0" })] });
  assert.equal(n.key("Install all"), undefined, "one to install: its own key is enough");
  await n.rerender({ needs: [two[0], need({ name: "mytools", state: "ok", have: "0.2.0" })], allFrom: 1 });
  assert.ok(n.key("Install all (1)"), "a hub's notice offers it from one");
  await n.done();
});

test("the notice: one key per state; Details only on a refusal; × hides it", async () => {
  const said: string[] = [];
  const needs = [
    need({ install: control }),
    need({ name: "ibpsa", state: "old", have: "2.1.0", install: { package: "ibpsa", version: "3.0.1", update: true } }),
    need({ name: "vision", state: "unknown" }),
    need({ name: "big", state: "newer", have: "1.0.0" }),
    need({ name: "mpc", work: { state: "failed", text: "can't be installed", why: "the CLI's words" } }),
    need({
      name: "opt",
      install: { package: "opt", version: "0.2.0", update: false },
      work: { state: "working", text: "installing opt 0.2.0…" },
    }),
  ];
  const n = await mount(NeedsNotice, {
    title: "t",
    needs,
    onInstall: (r: { name: string }) => said.push(`install ${r.name}`),
    onFind: (r: { name: string }) => said.push(`find ${r.name}`),
    onDetails: (r: { name: string }) => said.push(`details ${r.name}`),
    onHide: () => said.push("hide"),
  });
  const row = (name: string) => n.host.querySelector(`.needs-row[data-need="${name}"]`)!;
  const keys = (name: string) => [...row(name).querySelectorAll("button")].map((b) => b.textContent);
  assert.deepEqual(keys("control"), ["Install control 0.3.1"]);
  assert.deepEqual(keys("ibpsa"), ["Update ibpsa to 3.0.1"]);
  assert.deepEqual(keys("vision"), ["Find in Packages…"]);
  assert.deepEqual(keys("big"), [], "a newer major: said, nothing offered");
  assert.deepEqual(keys("mpc"), ["Details"]);
  assert.deepEqual(keys("opt"), [], "at work: its words instead of the key");
  assert.match(row("opt").textContent!, /installing opt 0\.2\.0/);
  assert.match(row("mpc").className, /\bfailed\b/);
  await n.click(row("control").querySelector("button")!);
  await n.click(row("vision").querySelector("button")!);
  await n.click(row("mpc").querySelector("button")!);
  await n.click(n.host.querySelector('button[aria-label="Hide until the file opens again"]')!);
  assert.deepEqual(said, ["install control", "find vision", "details mpc", "hide"]);
  await n.done();
});

test("the notice for a shared hub's guest: no key gets anything, and the row says the host has to", async () => {
  const n = await mount(NeedsNotice, {
    title: "t",
    needs: [
      need({ install: control }),
      need({
        name: "ibpsa",
        state: "old",
        have: "2.1.0",
        install: { package: "ibpsa", version: "3.0.1", update: true },
      }),
      need({ name: "vision", state: "unknown" }),
    ],
    guest: true,
    onInstall: () => {},
    onInstallAll: () => {},
    onFind: () => {},
    onHide: () => {},
  });
  assert.equal(n.host.querySelectorAll(".needs-row button").length, 0);
  assert.equal(n.key("Install all"), undefined);
  assert.match(n.host.textContent!, /isn't installed\. The host has to install it\./);
  assert.match(n.host.textContent!, /you have 2\.1\.0, older\. The host has to update it\./);
  assert.ok(n.host.querySelector('button[aria-label="Hide until the file opens again"]'), "hiding is theirs");
  await n.done();
});

test("the notice: nothing while every need is met, and the name column one width (the words line up)", async () => {
  const n = await mount(NeedsNotice, {
    title: "t",
    needs: [need({ state: "ok", have: "0.3.1" })],
    onInstall: () => {},
    onHide: () => {},
  });
  assert.equal(n.host.innerHTML, "");
  await n.rerender({
    needs: [need({ install: control }), need({ name: "a-very-long-toolkit-name", range: "^10.20.30" })],
  });
  const what = [...n.host.querySelectorAll(".needs-what")];
  assert.equal(what.length, 2);
  assert.equal(what[1].getAttribute("title"), "a-very-long-toolkit-name ^10.20.30", "cut short, whole on hover");
  await n.done();
});

const file = (p: string, takes: string | null, chosen = true) => ({ path: p, takes, chosen });
function makeProps(more: Props = {}) {
  const said: string[] = [];
  const props: Props = {
    files: [file("level-controller.pss", "Subsystems"), file("flow.csv", null, false)],
    onToggle: (p: string) => said.push(`toggle ${p}`),
    name: "mytools",
    onName: (v: string) => said.push(`name ${v}`),
    becomes: [{ goesTo: "Subsystems · Simplicial", name: "mytools/level-controller", from: "1 .pss" }],
    licence: "CC-BY-4.0",
    onLicence: () => {},
    hub: "Pump study",
    where: "hub",
    onWhere: (w: string) => said.push(`where ${w}`),
    folder: "~/Packages",
    onPickFolder: () => {},
    installNow: true,
    onInstallNow: (on: boolean) => said.push(`now ${on}`),
    onMake: () => said.push("make"),
    onClose: () => {},
    ...more,
  };
  return { props, said };
}

test("make: the name focused and selected in the kit's well; Make only with a file, a name and a place", async () => {
  const { props, said } = makeProps();
  const d = await mount(MakePackageDialog, props);
  const name = d.host.querySelector<HTMLInputElement>("label.well input")!;
  assert.equal(document.activeElement, name, "the name first, as the mockup opens");
  assert.deepEqual([name.selectionStart, name.selectionEnd], [0, "mytools".length]);
  assert.equal(
    d.host.querySelector(".dialog h2")?.textContent,
    "Make a package from 1 file",
    "the files something takes",
  );
  // after Add files…: the files listed that something takes but not chosen aren't counted (review of julix#125)
  await d.rerender({
    files: [
      file("level-controller.pss", "Subsystems"),
      file("tank.pss", "Subsystems", false),
      file("fit.jl", "Julia package", false),
      file("flow.csv", null, false),
    ],
  });
  assert.equal(d.host.querySelector(".dialog h2")?.textContent, "Make a package from 1 file", "the chosen ones only");
  await d.rerender({ files: props.files });
  const make = () => d.key("Make package")!;
  assert.equal(make().disabled, false);
  await d.click(make());
  assert.deepEqual(said, ["make"]);
  await d.rerender({ name: "my tools" });
  assert.equal(make().disabled, true, "a name that can't be a package's");
  assert.match(d.host.querySelector("label.well")!.className, /\berror\b/);
  // what the CLI refuses, the dialog refuses first, saying why (review of paperboat#339)
  for (const no of ["My_Tools", "MyTools", "my_tools"]) {
    await d.rerender({ name: no });
    assert.equal(make().disabled, true, no);
    assert.equal(d.host.querySelector(".make-hint.error")?.textContent, `${no} isn't a package name: a-z, 0-9 and -`);
  }
  await d.rerender({ name: "my-tools" });
  assert.equal(make().disabled, false);
  assert.equal(d.host.querySelector(".make-hint.error"), null);
  // nothing typed yet: it can't be made, and nothing is wrong with it yet
  await d.rerender({ name: "" });
  assert.equal(make().disabled, true);
  assert.doesNotMatch(d.host.querySelector("label.well")!.className, /\berror\b/);
  assert.equal(name.getAttribute("aria-invalid"), "false");
  assert.equal(d.host.querySelector(".make-hint.error"), null);
  await d.rerender({ name: "my-tools" });
  await d.rerender({ files: [file("level-controller.pss", "Subsystems", false)] });
  assert.equal(make().disabled, true, "no file chosen");
  await d.rerender({ where: "folder", folder: undefined });
  assert.equal(make().disabled, true, "a folder, not picked yet");
  await d.done();
});

test("make: a file nothing takes is greyed and never chosen; the taken warning; Where is one group; the switch's words toggle it", async () => {
  const { props, said } = makeProps({ taken: "paperboat-index", name: "control" });
  const d = await mount(MakePackageDialog, props);
  const boxes = [...d.host.querySelectorAll<HTMLInputElement>(".choice-row input[type=checkbox]")];
  assert.deepEqual(
    boxes.map((b) => [b.checked, b.disabled]),
    [
      [true, false],
      [false, true],
    ],
  );
  assert.match(d.host.querySelector(".choice-row.none")!.textContent!, /nothing takes \.csv/);
  assert.match(
    d.host.querySelector(".make-taken")!.textContent!,
    /A package named control is installed.*from paperboat-index · yours would be a second control/,
  );
  const radios = [...d.host.querySelectorAll<HTMLInputElement>(".make-where input[type=radio]")];
  assert.equal(radios.length, 2);
  assert.ok(
    radios.every((r) => r.name === "make-where"),
    "one name: one tab stop, the arrows between them",
  );
  await d.click(radios[1]);
  const words = d.host.querySelector("label.make-install")!;
  await d.click(words);
  assert.deepEqual(said, ["where folder", "now false"]);
  await d.done();
});

test("make from the Launcher: no count in the title, the files under their folders, the picker above them", async () => {
  const { props } = makeProps({
    launcher: true,
    from: h("span", { className: "picker" }, "Pump study"),
    files: [
      file("lib/level-controller.pss", "Subsystems"),
      file("lib/tank.pss", "Subsystems"),
      file("src/fit.jl", "Julia package"),
      file("data/flow.csv", null, false),
    ],
  });
  const d = await mount(MakePackageDialog, props);
  assert.equal(d.host.querySelector(".dialog h2")?.textContent, "Make a package");
  assert.ok(d.host.querySelector(".make-files > .make-from .picker"), "the hub chooser first");
  const groups = [...d.host.querySelectorAll(".choice-set")].map((g) => [
    g.getAttribute("aria-label"),
    [...g.querySelectorAll(".choice-head")].map((p) => p.textContent),
  ]);
  assert.deepEqual(groups, [
    ["lib", ["level-controller.pss", "tank.pss"]],
    ["src", ["fit.jl"]],
    ["data", ["flow.csv"]],
  ]);
  await d.done();
});

test("make: what isn't the person's to do is greyed with why, and a file says why it is out", async () => {
  const { props, said } = makeProps({
    files: [
      file("level-controller.pss", "Subsystems"),
      { path: "a.runtime.toml", takes: null, chosen: false, why: "needs host permission" },
    ],
    installWhy: "Only the host can install it.",
    folderWhy: "Only the host can choose another folder.",
  });
  const d = await mount(MakePackageDialog, props);
  const install = d.host.querySelector<HTMLButtonElement>('[role="switch"]')!;
  assert.deepEqual([install.disabled, install.getAttribute("aria-checked")], [true, "false"]);
  const [hub, folder] = d.host.querySelectorAll<HTMLInputElement>('.make-where input[type="radio"]');
  assert.deepEqual([hub.disabled, folder.disabled], [false, true]);
  assert.equal(d.key("Choose…")!.disabled, true);
  for (const why of [
    "Only the host can install it.",
    "Only the host can choose another folder.",
    "needs host permission",
  ])
    assert.ok(d.host.textContent?.includes(why), why);
  await act(async () => install.click());
  assert.deepEqual(said, []);
  await d.done();
});

test("MakePackage keeps a host source slot and reruns the dry run and preview when its hub changes", async () => {
  const made: { name: string; files: string[]; dry?: boolean }[] = [];
  const calls = {
    make: async (body: { name: string; files: string[]; dry?: boolean }) => {
      made.push({ name: body.name, files: body.files, dry: body.dry });
      return {
        name: body.name,
        folder: "/packages/" + body.name,
        files: body.files.map((file) => ({
          file,
          kind: "subsystem-library",
          label: "Subsystems",
          by: "app simplicial",
        })),
        addons: body.files.map((file) => ({ kind: "subsystem-library", name: body.name + "/" + file, files: [file] })),
      };
    },
    install: async () => 1,
    pack: async () => "packed",
    openPackages: async () => {},
  };
  const n = await mount(MakePackage, {
    paths: ["tank.pss"],
    root: "/hubs/one",
    hub: "One",
    source: h("span", { className: "source-choice" }, "Hub One"),
    calls,
    show: () => 1,
    pickFolder: async () => null,
    folderKey: "test.make.folder",
    onClose: () => {},
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 280)));
  assert.equal(n.host.querySelector(".source-choice")?.textContent, "Hub One");
  assert.ok(n.host.textContent?.includes("tank.pss"), "the dry-run preview is visible");

  await n.rerender({
    paths: ["valve.pss"],
    root: "/hubs/two",
    hub: "Two",
    source: h("span", { className: "source-choice" }, "Hub Two"),
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 280)));
  assert.equal(n.host.querySelector(".source-choice")?.textContent, "Hub Two");
  assert.ok(n.host.textContent?.includes("valve.pss"), "the new source replaces old files and preview");
  assert.ok(
    made.some((x) => x.files[0] === "valve.pss" && x.dry),
    "new source starts a fresh CLI dry run",
  );
  await n.done();
});

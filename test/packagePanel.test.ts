// PackagePanel's waits (the Runtimes page's Packages tab, Julix's packages): reading the environment, searching or
// reading the registry, adding and removing each show the kit's spinner beside their words, which holds still under
// reduced motion as every spinner does. Driven in jsdom.
import assert from "node:assert/strict";
import fs from "node:fs";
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/package-panel-test.mjs");
await build({
  stdin: {
    contents:
      'export { PackagePanel } from "./src/packages/PackagePanel.tsx"; export { HostOnly } from "./src/packages/HostOnly.tsx";',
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
const { HostOnly, PackagePanel } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const registry = { title: "General", items: [], add: () => {} };

async function show(props: Record<string, unknown>) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () =>
    root.render(h(PackagePanel, { runtime: null, environment: null, registry, busy: "", ...props })),
  );
  return { host, root };
}

test("reading the environment: the spinner beside its words, not the words alone", async () => {
  const { host, root } = await show({ loading: "reading the packages" });
  const line = host.querySelector(".pk-loading")!;
  assert.ok(line.querySelector(".spinner"), "the folding paper");
  assert.equal(line.textContent?.trim(), "reading the packages…");
  await act(async () => root.unmount());
});

test("nothing to wait for: no spinner, and nothing said to wait", async () => {
  const { host, root } = await show({});
  assert.equal(host.querySelector(".spinner"), null);
  assert.equal(host.querySelector(".pk-loading")?.textContent, "Nothing reported yet.");
  await act(async () => root.unmount());
});

test("adding and removing (busy): the spinner beside what is happening, in either view", async () => {
  const environment = { packages: [{ name: "Plots", version: "1.40.0" }] };
  const { host, root } = await show({ environment, busy: "adding Optim" });
  const line = host.querySelector(".pk-busy")!;
  assert.ok(line.querySelector(".spinner"));
  assert.equal(line.textContent?.trim(), "adding Optim…");
  await act(async () => root.unmount());
  const again = await show({ environment, busy: "" });
  assert.equal(again.host.querySelector(".pk-busy"), null, "idle: nothing");
  await act(async () => again.root.unmount());
});

test("the two tabs: Installed, and Add with the app's own noun, as the key under the list that goes there", async () => {
  for (const [noun, add, none, nothing] of [
    [undefined, "Add packages", "No packages yet.", "There are no packages to add."],
    ["toolkit", "Add toolkits", "No toolkits yet.", "There are no toolkits to add."],
    ["library", "Add libraries", "No libraries yet.", "There are no libraries to add."],
  ]) {
    const { host, root } = await show({ noun, environment: { packages: [] } });
    const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    // what a person reads or hears, tips and names included
    const said = () =>
      [host, ...host.querySelectorAll("*")]
        .flatMap((e) => [e.getAttribute("title"), e.getAttribute("aria-label"), e.getAttribute("placeholder")])
        .concat(host.textContent)
        .join(" ");
    assert.deepEqual(
      tabs().map((t) => t.textContent),
      ["Installed", add],
    );
    assert.equal(host.querySelector(".pk-list")!.textContent, none);
    assert.doesNotMatch(said(), /environment|registry/i);
    const key = host.querySelector<HTMLButtonElement>(".pk-foot button")!;
    assert.equal(key.textContent, add);
    await act(async () => key.click());
    assert.deepEqual(
      tabs().map((t) => t.getAttribute("aria-selected")),
      ["false", "true"],
    );
    assert.equal(host.querySelector(".pk-results")!.textContent, nothing);
    assert.doesNotMatch(said(), /environment|registry/i);
    await act(async () => root.unmount());
  }
});

test("reduced motion: the kit's spinner holds still, as the kit says for every spinner", () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, "../src/ui.css"), "utf8");
  const rule = /@media \(prefers-reduced-motion: reduce\) \{([^}]*\{[^}]*\}[^}]*)\}/g;
  const still = [...css.matchAll(rule)].some((m) => /\.spinner i, \.spinner em[^{]*\{ animation: none; \}/.test(m[1]));
  assert.ok(still, "ui.css stops .spinner i and .spinner em under prefers-reduced-motion");
});

/** The panel in an app that adds, removes and reloads: each clears the last error, says it is busy, and `refuse` ends it
 *  with words. */
async function refusing(pickVersion = true) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const items = ["Buildings", "ThermoPower", "Physiolibrary"].map((name) => ({
    name,
    latest: "1.0",
    versions: ["1.0"],
  }));
  let app = { busy: "", error: "" };
  const draw = (next: typeof app) => {
    app = next;
    return act(async () =>
      root.render(
        h(PackagePanel, {
          runtime: null,
          environment: {
            packages: [{ name: "Modelica" }, { name: "ThermoPower" }],
            remove: () => void draw({ busy: "removing", error: "" }),
            actions: [{ label: "Reload", run: () => void draw({ busy: "reading", error: "" }) }],
          },
          registry: { items, pickVersion, add: () => void draw({ busy: "adding", error: "" }) },
          ...app,
        }),
      ),
    );
  };
  await draw(app);
  const press = (words: string) =>
    act(async () =>
      [...host.querySelectorAll("button")]
        .find((b) => (b.getAttribute("aria-label") ?? b.textContent) === words)!
        .click(),
    );
  const search = (text: string) =>
    act(async () => {
      const input = host.querySelector<HTMLInputElement>(".pk-find input")!;
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  const refuse = (error: string) => draw({ busy: "", error });
  /** Each error shown: where it stands and its words. */
  const errors = () =>
    [...host.querySelectorAll(".pk-error")].map((e) => {
      const row = e.previousElementSibling?.querySelector(".nm")?.textContent;
      const at = e.closest(".pk-card") ? `${e.closest(".pk-card")!.querySelector("b")!.textContent}'s card` : row;
      return `${e.parentElement!.classList.contains("pk") ? "foot" : at}: ${e.textContent}`;
    });
  return { press, search, refuse, errors, done: () => act(async () => root.unmount()) };
}

test("a refused add stands on its package's card, not under the next search, another card or the other tab", async () => {
  const p = await refusing();
  await p.press("Add packages");
  await p.press("Buildings");
  await p.press("Add Buildings");
  await p.refuse("no such version");
  assert.deepEqual(p.errors(), ["Buildings's card: no such version"]);
  await p.search("thermo");
  assert.deepEqual(p.errors(), [], "a new search");
  await p.press("ThermoPower");
  assert.deepEqual(p.errors(), [], "another card");
  await p.press("Installed");
  assert.deepEqual(p.errors(), [], "the other tab");
  await p.press("Add packages");
  await p.search("");
  await p.press("Buildings");
  assert.deepEqual(p.errors(), ["Buildings's card: no such version"], "its own card, opened again");
  await p.press("Add Buildings");
  assert.deepEqual(p.errors(), [], "asked again");
  await p.refuse("no such version");
  assert.deepEqual(p.errors(), ["Buildings's card: no such version"], "the same words, refused again");
  await p.done();
});

test("with no card open a refusal stands under its row: an add from the list, a remove", async () => {
  const p = await refusing(false);
  await p.press("Remove Modelica");
  await p.refuse("in use");
  assert.deepEqual(p.errors(), ["Modelica: in use"]);
  await p.press("Add packages");
  assert.deepEqual(p.errors(), []);
  await p.press("Add"); // the first row's: Buildings
  await p.refuse("no network");
  assert.deepEqual(p.errors(), ["Buildings: no network"]);
  await p.done();
});

test("a refusal that comes while its package is out of view is said at the foot, by name, until the person goes on", async () => {
  const p = await refusing();
  await p.press("Add packages");
  await p.press("Buildings");
  await p.press("Add Buildings");
  await p.search("thermo");
  await p.refuse("no such version");
  assert.deepEqual(p.errors(), ["foot: Buildings: no such version"]);
  await p.search("physio");
  assert.deepEqual(p.errors(), []);
  await p.done();
});

test("an error about no package stays at the foot, whatever is searched or opened", async () => {
  const p = await refusing();
  await p.press("Remove Modelica");
  await p.refuse("in use");
  await p.press("Reload");
  await p.refuse("not connected");
  assert.deepEqual(p.errors(), ["foot: not connected"], "a reload's own, after a refused remove");
  await p.press("Add packages");
  await p.search("thermo");
  await p.press("ThermoPower");
  assert.deepEqual(p.errors(), ["foot: not connected"]);
  await p.done();
});

test("what only the host may change: a line why, and no key to press; the panel stays the same one (#673)", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const panel = h(PackagePanel, {
    runtime: null,
    environment: { packages: [{ name: "control", version: "0.3.1" }], remove: () => {} },
    registry,
    busy: "",
  });
  const draw = (off: boolean) =>
    act(async () => root.render(h(HostOnly, { why: "Only the host can install toolkits.", off }, panel)));
  await draw(true);
  const list = host.querySelector(".pk");
  assert.equal(host.querySelector(".pb-host-only-why")?.textContent, "Only the host can install toolkits.");
  const keys = [...host.querySelectorAll("button")];
  assert.ok(keys.length > 1);
  assert.ok(keys.every((k) => k.matches(":disabled")));
  await draw(false);
  assert.equal(host.querySelector(".pb-host-only-why"), null);
  assert.ok([...host.querySelectorAll("button")].some((k) => !k.matches(":disabled")));
  assert.equal(host.querySelector(".pk"), list);
  await act(async () => root.unmount());
});

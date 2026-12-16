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
    contents: 'export { PackagePanel } from "./src/packages/PackagePanel.tsx";',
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
const { PackagePanel } = await import(pathToFileURL(out).href);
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

// File › Save as… in a hub (SaveFile): the name it writes, as the picker says it before Save is pressed. A type typed in
// capitals is saved as the app spells it; a file picked to be replaced keeps its own name. Driven in jsdom.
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
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  Element: dom.window.Element,
  Node: dom.window.Node,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  IS_REACT_ACT_ENVIRONMENT: true,
});
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
const out = path.join(import.meta.dirname, "../node_modules/.cache/hub-save-as-test.mjs");
await build({
  stdin: {
    contents: 'export { SaveFile } from "./src/hub/Hub.tsx";',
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
  loader: { ".css": "empty", ".svg": "text" },
});
const { SaveFile } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("a type typed in capitals is saved as the app spells it; a file replaced keeps its name", async () => {
  const saved: string[] = [];
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  const list = async () => [{ path: "OLD.PSF", name: "OLD.PSF", kind: "file", depth: 0 }];
  await act(async () =>
    root.render(
      h(SaveFile, {
        what: "flow",
        types: ["psf"],
        hub: { id: "lab", name: "Furuta Lab", path: "/lab", place: "local" },
        list,
        name: "",
        onSave: (p: string) => saved.push(p),
        onClose() {},
      }),
    ),
  );
  const type = async (value: string) => {
    const field = document.querySelector<HTMLInputElement>('input[aria-label="File name"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(field, value);
      field.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  };
  const key = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label);
  await type("new.PSF");
  assert.match(document.body.textContent!, /saves as new\.psf/);
  await act(async () => key("Save")!.click());
  await type("OLD.PSF");
  assert.ok(key("Replace"), "it asks to replace the file that is there");
  await act(async () => key("Replace")!.click());
  assert.deepEqual(saved, ["new.psf", "OLD.PSF"]);
  await act(async () => root.unmount());
});

test("it opens in the folder the app names, and at the top when that folder is gone", async () => {
  const saved: string[] = [];
  const entry = (path: string, kind: "file" | "folder") => ({
    path,
    name: path.split("/").at(-1)!,
    kind,
    depth: path.split("/").length - 1,
  });
  const list = async () => [
    entry("flows", "folder"),
    entry("flows/first-try.psf", "file"),
    entry("flows/swing-up", "folder"),
    entry("flows/swing-up/energy.psf", "file"),
    entry("models", "folder"),
  ];
  const text = (selector: string) => document.querySelector(selector)?.textContent;
  // the picker's crumb, the row chosen in the tree, the key's words, and where that key saves
  const opened = async (folder: string | undefined, name: string) => {
    const root = createRoot(document.getElementById("r")!);
    await act(async () =>
      root.render(
        h(SaveFile, {
          what: "flow",
          types: ["psf"],
          hub: { id: "lab", name: "Furuta Lab", path: "/lab", place: "local" },
          list,
          name,
          folder,
          onSave: (p: string) => saved.push(p),
          onClose() {},
        }),
      ),
    );
    const key = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      /^(Save|Replace)$/.test(b.textContent?.trim() ?? ""),
    )!;
    await act(async () => key.click());
    const seen = [text(".open-crumb")?.trim(), text(".file-row.on"), key.textContent, saved.pop()];
    await act(async () => root.unmount());
    return seen;
  };
  assert.deepEqual(await opened("flows/swing-up", "balance"), [
    "Furuta Lab / flows / swing-up /",
    "swing-up",
    "Save",
    "flows/swing-up/balance.psf",
  ]);
  assert.deepEqual(
    await opened("flows/swing-up", "energy"),
    ["Furuta Lab / flows / swing-up /", "energy.psf", "Replace", "flows/swing-up/energy.psf"],
    "a file of that name there is shown, and the key says what it does",
  );
  assert.deepEqual(await opened("flows/gone", "energy"), ["Furuta Lab /", undefined, "Save", "energy.psf"]);
  assert.deepEqual(await opened(undefined, "energy"), ["Furuta Lab /", undefined, "Save", "energy.psf"]);
});

test("a file with no ending is saved under the name typed, and never over a folder", async () => {
  const saved: string[] = [];
  const root = createRoot(document.getElementById("r")!);
  const list = async () => [
    { path: "LICENSE", name: "LICENSE", kind: "file", depth: 0 },
    { path: "docs", name: "docs", kind: "folder", depth: 0 },
  ];
  await act(async () =>
    root.render(
      h(SaveFile, {
        what: "the file",
        types: [""],
        hub: { id: "lab", name: "Furuta Lab", path: "/lab", place: "local" },
        list,
        name: "LICENSE",
        onSave: (p: string) => saved.push(p),
        onClose() {},
      }),
    ),
  );
  const type = async (value: string) => {
    const field = document.querySelector<HTMLInputElement>('input[aria-label="File name"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(field, value);
      field.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  };
  const key = () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      /^(Save|Replace)$/.test(b.textContent?.trim() ?? ""),
    )!;
  assert.equal(document.querySelector(".tag")?.textContent, undefined, "no type to show");
  await type("COPYING");
  assert.equal(key().textContent, "Save");
  await act(async () => key().click());
  await type("docs");
  assert.ok(key().disabled, "a folder's name");
  assert.match(document.body.textContent!, /docs is a folder there/);
  assert.equal(key().textContent, "Save");
  assert.deepEqual(saved, ["COPYING"]);
  await act(async () => root.unmount());
});

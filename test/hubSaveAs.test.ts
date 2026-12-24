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

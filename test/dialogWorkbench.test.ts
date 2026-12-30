// A workbench (paperboat-ui#173): the kit Dialog over the app's window, for work that needs the room (the image editor
// over a note). The same dialog underneath: role dialog, modal, named by its title; its head with an icon before the
// title and a note at its right; Esc and × close it, the focus goes in and comes back to what opened it. Its body takes
// the rest of the window. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><button id=opener>Edit</button><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/dialog-workbench-test.mjs");
await build({
  stdin: {
    contents: 'export { Dialog } from "./src/index.ts";',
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
const { Dialog } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");
const css = (await import("node:fs")).readFileSync(path.join(import.meta.dirname, "../src/ui.css"), "utf8");

test("a workbench: the same modal dialog with its head; Esc and × close it, the focus comes back", async () => {
  const opener = document.getElementById("opener") as HTMLButtonElement;
  opener.focus();
  const host = document.getElementById("r")!,
    root = createRoot(host);
  let closed = 0;
  const draw = (open: boolean) =>
    root.render(
      open
        ? h(
            Dialog,
            {
              title: "Edit phase.png",
              type: "workbench",
              icon: h("svg", { className: "glyph" }),
              aside: "Save writes over the file; the original goes to the trash.",
              onClose: () => {
                closed++;
              },
            },
            h("div", { className: "editor" }, h("button", { type: "button" }, "Save")),
          )
        : null,
    );
  await act(async () => draw(true));
  const scrim = host.querySelector(".dialog-scrim")!,
    box = host.querySelector<HTMLElement>(".dialog")!;
  assert.match(scrim.className, /\bworkbench\b/);
  assert.match(box.className, /\bdialog workbench\b/);
  assert.equal(box.getAttribute("role"), "dialog");
  assert.equal(box.getAttribute("aria-modal"), "true");
  assert.equal(box.getAttribute("aria-label"), "Edit phase.png");
  const head = box.querySelector(".dialog-head")!;
  assert.deepEqual(
    [...head.children].map((c) => c.getAttribute("class") || c.tagName.toLowerCase()),
    ["glyph", "h2", "grow", "dialog-aside", "dialog-keys", "remove"],
    "icon, title, then the note, the keys' place and × at the right",
  );
  assert.equal(
    head.querySelector(".dialog-aside")?.textContent,
    "Save writes over the file; the original goes to the trash.",
  );
  assert.ok(box.contains(document.activeElement), "the focus goes in");
  await act(async () => {
    document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(closed, 1, "Esc");
  await act(async () => {
    head.querySelector<HTMLElement>(".remove")!.click();
  });
  assert.equal(closed, 2, "×");
  await act(async () => draw(false));
  assert.equal(document.activeElement, opener, "back on what opened it");
  await act(async () => root.unmount());
});

test("another type has no workbench class, icon or note", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () =>
    root.render(h(Dialog, { type: "question", title: "Remove?", onClose: () => {} }, h("p", null, "Sure?"))),
  );
  assert.doesNotMatch(host.querySelector(".dialog-scrim")!.className, /workbench/);
  assert.equal(host.querySelector(".dialog-aside"), null);
  await act(async () => root.unmount());
});

test("its styles: the window under its bar (the window keys stay clear), its body taking the rest", () => {
  assert.match(css, /\.dialog-scrim\.workbench\s*\{[^}]*padding:\s*var\(--bar-height\)/);
  assert.match(css, /\.dialog\.workbench\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/);
  assert.match(css, /\.dialog\.workbench > \.dialog-body > \*\s*\{[^}]*flex:\s*1/);
});

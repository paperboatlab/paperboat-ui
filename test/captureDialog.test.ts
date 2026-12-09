// The Screenshot capture dialog (paperboat QA of 0.6.0, N5 and N9): it opens with the focus on Capture, so Enter
// captures as its key says (the focus was on ×, and Enter closed it with nothing captured); and it says the browser
// asks first only where one does, never in a Paperboat window (the Launcher, a window it opened). Driven in jsdom.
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
for (const k of ["addEventListener", "removeEventListener", "matchMedia", "getComputedStyle"] as const)
  if (dom.window[k])
    Object.assign(globalThis, { [k]: (dom.window[k] as (...a: unknown[]) => unknown).bind(dom.window) });
if (!dom.window.matchMedia)
  Object.assign(globalThis, {
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
const out = path.join(import.meta.dirname, "../node_modules/.cache/capture-dialog-test.mjs");
await build({
  stdin: {
    contents: 'export { useScreenshot } from "./src/annotate/index.ts";',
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
const { useScreenshot } = await import(pathToFileURL(out).href);
const { act, createElement: h, Fragment } = await import("react");
const { createRoot } = await import("react-dom/client");

async function ask(options: Record<string, unknown>) {
  const host = document.getElementById("r") as HTMLElement;
  const root = createRoot(host);
  let commands: { id: string; run: () => void }[] = [];
  function Harness() {
    const shot = useScreenshot({ app: "paperboat", ...options });
    commands = shot.commands;
    return h(Fragment, null, shot.element);
  }
  await act(async () => root.render(h(Harness)));
  await act(async () => commands.find((c) => c.id === "screenshot.annotate")?.run());
  const dialog = document.querySelector(".shot-ask") as HTMLElement;
  return { dialog, close: () => act(async () => root.unmount()) };
}

test("the capture dialog opens with the focus on Capture, so Enter captures", async () => {
  const { dialog, close } = await ask({ asks: true });
  assert.ok(dialog, "the dialog is open");
  const focused = document.activeElement as HTMLElement;
  assert.ok(dialog.contains(focused), "the focus is in the dialog");
  assert.match(focused.textContent ?? "", /^Capture/);
  assert.notEqual(focused.getAttribute("aria-label"), "Close");
  await close();
});

test("the capture dialog says the browser asks first only where it does", async () => {
  let { dialog, close } = await ask({ asks: true });
  assert.match(dialog.querySelector(".shot-info")?.textContent ?? "", /Your browser asks first/);
  await close();
  ({ dialog, close } = await ask({ asks: false }));
  const said = dialog.querySelector(".shot-info")?.textContent ?? "";
  assert.doesNotMatch(said, /browser asks/);
  assert.match(said, /Only this window is captured/);
  await close();
  // by default: a browser tab asks; a Paperboat window (the Launcher, a window it opened) doesn't
  ({ dialog, close } = await ask({}));
  assert.match(dialog.querySelector(".shot-info")?.textContent ?? "", /Your browser asks first/);
  await close();
  Object.assign(dom.window, { paperboatShell: {} });
  ({ dialog, close } = await ask({}));
  assert.match(dialog.querySelector(".shot-info")?.textContent ?? "", /Only this window is captured/);
  await close();
  Reflect.deleteProperty(dom.window, "paperboatShell");
});

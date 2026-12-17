// News the kit has for the window with no app code between (a setting that couldn't be saved, paperboat-ui#457):
// the window's useToasts shows it, driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import type { tellWindow as Tell } from "../src/feedback/kitNews.ts";
import type { useToasts as UseToasts } from "../src/feedback/Toasts.tsx";

const dom = new JSDOM("<!doctype html><div id=r></div>");
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const out = path.join(import.meta.dirname, "../node_modules/.cache/kit-news-test.mjs");
await build({
  stdin: {
    contents:
      'export { useToasts } from "./src/feedback/Toasts.tsx"; export { tellWindow } from "./src/feedback/kitNews.ts";',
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
const kit = await import(pathToFileURL(out).href);
const { useToasts, tellWindow }: { useToasts: typeof UseToasts; tellWindow: typeof Tell } = kit;
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("the window's useToasts shows the kit's own news, also what was told before it was there", async () => {
  tellWindow({ id: -901, title: "Told early", state: "failed" });
  let toasts!: ReturnType<typeof useToasts>;
  function Probe() {
    toasts = useToasts();
    return null;
  }
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(Probe)));
  await act(async () => tellWindow({ id: -902, title: "Told later" }));
  await act(async () => tellWindow({ id: -902, title: "Told again" }));
  assert.deepEqual(
    toasts.toasts.map((t) => t.title),
    ["Told early", "Told again"],
  );
  assert.equal(toasts.log.length, 2, "both in the bell");
  await act(async () => root.unmount());
});

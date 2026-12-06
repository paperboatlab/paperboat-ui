// The two toasts every app writes the same (paperboat-ui#174): "Couldn't do that" with the error's words, and
// "… copied" after the clipboard took a text. Pure builders, and useToasts' fail and copy driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { copiedToast, failedToast } from "../src/toast.ts";
import type { useToasts as UseToasts } from "../src/Toasts.tsx";
const dom = new JSDOM("<!doctype html><div id=r></div>");
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const out = path.join(import.meta.dirname, "../node_modules/.cache/toast-helpers-test.mjs");
await build({
  stdin: { contents: 'export { useToasts } from "./src/Toasts.tsx";', resolveDir: path.join(import.meta.dirname, ".."), loader: "ts" },
  bundle: true, format: "esm", platform: "node", packages: "external", outfile: out, jsx: "automatic", logLevel: "silent",
});
const { useToasts }: { useToasts: typeof UseToasts } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("a failure says what failed in the error's words; a copy says what was copied, cut at 80", () => {
  assert.deepEqual(failedToast(new Error("no such file")), { title: "Couldn't do that", detail: "no such file", state: "failed" });
  assert.deepEqual(failedToast("offline", "Couldn't save"), { title: "Couldn't save", detail: "offline", state: "failed" });
  assert.deepEqual(failedToast({ message: "from a server" }), { title: "Couldn't do that", detail: "from a server", state: "failed" });
  assert.deepEqual(copiedToast("notes/a.md", "Path"), { title: "Path copied", detail: "notes/a.md", state: "done" });
  assert.equal(copiedToast("x".repeat(100), "Link").detail, `${"x".repeat(80)}…`);
});

test("useToasts' fail and copy show those toasts; a clipboard that refuses fails", async () => {
  let toasts!: ReturnType<typeof useToasts>;
  function Probe() { toasts = useToasts(); return null; }
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(Probe)));
  const written: string[] = [];
  let refuse = false;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: async (t: string) => { if (refuse) throw new Error("not allowed"); written.push(t); } } } });
  await act(async () => { toasts.fail(new Error("boom")); });
  await act(async () => { await toasts.copy("~/lab/a.psf", "Path"); });
  refuse = true;
  await act(async () => { await toasts.copy("x", "Link"); });
  // outside a secure context there is no clipboard: a failed toast, never a throw
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
  await act(async () => { await toasts.copy("y", "Link"); });
  assert.deepEqual(written, ["~/lab/a.psf"]);
  assert.deepEqual(toasts.toasts.map((t) => [t.title, t.detail, t.state]), [["Couldn't do that", "boom", "failed"], ["Path copied", "~/lab/a.psf", "done"], ["Couldn't do that", "not allowed", "failed"], ["Couldn't do that", "Cannot read properties of undefined (reading 'writeText')", "failed"]]);
  await act(async () => root.unmount());
});

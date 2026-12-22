// DraftKeys: what was typed can be taken out of a live file while it isn't saved there. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const taken: { name: string; data: Blob }[] = [];
const blobs = new Map<string, Blob>();
URL.createObjectURL = (data: Blob) => {
  const url = `blob:${blobs.size}`;
  blobs.set(url, data);
  return url;
};
URL.revokeObjectURL = () => {};
dom.window.HTMLAnchorElement.prototype.click = function () {
  taken.push({ name: this.download, data: blobs.get(this.href)! });
};
const out = path.join(import.meta.dirname, "../node_modules/.cache/draft-keys-test.mjs");
await build({
  stdin: {
    contents: 'export { DraftKeys } from "./src/index.ts";',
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
const { DraftKeys } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("Download copy while unsaved, and each recovery copy, under the file's name", async () => {
  const root = createRoot(document.getElementById("r")!);
  let head = "saved",
    joined = true;
  const session = { path: "models/arm.mo", text: "model Arm end Arm;", status: () => ({ joined, head }) };
  const show = async (recovery: string[], name?: string) => {
    await act(async () => root.render(h(DraftKeys, { session, recovery: new Set(recovery), name })));
    return [...document.querySelectorAll("button")];
  };
  assert.equal((await show([])).length, 0, "saved and nothing kept: no keys");
  head = "not saved";
  joined = false;
  assert.equal((await show([])).length, 0, "not yet joined: nothing of this window's");
  joined = true;
  const keys = await show(["old one", "old two"]);
  assert.deepEqual(
    keys.map((k) => k.textContent),
    ["Download copy", "Download recovery 1", "Download recovery 2"],
  );
  for (const k of keys) await act(async () => k.click());
  assert.deepEqual(await Promise.all(taken.map(async (t) => [t.name, await t.data.text()])), [
    ["arm.mo", "model Arm end Arm;"],
    ["arm.mo", "old one"],
    ["arm.mo", "old two"],
  ]);
  head = "saved";
  const [kept] = await show(["old one"], "board.json");
  await act(async () => kept.click());
  assert.equal(taken.at(-1)?.name, "board.json");
  act(() => root.unmount());
});

// A .pst (a station package) is an archive: the registry gives it file-zip, not the flow's mark. FileIcon, the mark
// of a file or folder wherever one is listed, is the kit's to share (paperboat-ui#105).
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { fileIconFor } from "../src/icons/fileTypes.ts";
import { ICONS, type IconName } from "../src/icons/iconSet.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/file-pst-test.mjs");
await build({
  stdin: {
    contents: 'export { FileIcon } from "./src/files/index.ts";',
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
  loader: { ".css": "empty", ".webp": "file" },
});
const mod = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const drawn = (svg: Element | null | undefined, name: IconName) => {
  const probe = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  probe.innerHTML = ICONS[name][1];
  return !!svg && svg.getAttribute("viewBox") === ICONS[name][0] && svg.innerHTML === probe.innerHTML;
};

test("a .pst is an archive (file-zip) in the Simplicial tone; a .psf keeps the flow's mark", () => {
  assert.deepEqual(fileIconFor("stations/tank-rig-0.2.0.pst", "file"), { icon: "file-zip", tone: "simplicial" });
  assert.deepEqual(fileIconFor("TANK.PST", "file"), { icon: "file-zip", tone: "simplicial" });
  assert.deepEqual(fileIconFor("flows/level-loop.psf", "file"), { icon: "mark-simplicial", tone: "simplicial" });
  assert.equal(fileIconFor("models/pb.fmu", "file").icon, "file-zip", "as the other archives");
});

test("FileIcon draws a .pst with file-zip in the Simplicial tone, a flow with its mark, a folder as a folder", async () => {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  const glyph = async (p: string, kind: "file" | "folder") => {
    await act(async () => root.render(h(mod.FileIcon, { name: p, kind, className: "ws-glyph" })));
    return host.querySelector<HTMLElement>(".ws-glyph")!;
  };
  const pst = await glyph("stations/tank-rig-0.2.0.pst", "file");
  assert.ok(drawn(pst.querySelector("svg"), "file-zip"));
  assert.equal(pst.style.color, "var(--file-simplicial)");
  assert.ok(drawn((await glyph("flows/level-loop.psf", "file")).querySelector("svg"), "mark-simplicial"));
  assert.ok(drawn((await glyph("stations", "folder")).querySelector("svg"), "folder"));
  // its own glyph goes in the type icon's place, without the type's tone; without a class the span fits the icon
  await act(async () => root.render(h(mod.FileIcon, { name: "a.pst" }, h("b", null, "lock"))));
  const own = host.querySelector("span")!;
  assert.equal(own.textContent, "lock");
  assert.equal(own.style.color, "");
  assert.equal(own.style.display, "inline-flex");
  await act(async () => root.unmount());
});

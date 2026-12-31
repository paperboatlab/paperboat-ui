// What somebody reads who the host took out of a hub (paperboat-ui#822): one pair of sentences, for the kit's pages
// (`HubGone`, what a refused request says) and for a server's page, whose Node loads them from node_modules.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { goneBy } from "../src/hub/goneWords.js";
import { hubPeople, HubRefusal } from "../src/hub/hubPeople.ts";

const root = path.join(import.meta.dirname, "..");
const SENTENCES = ["Mika has taken you out of this hub.", "To come back, ask for a new invitation."];

test("the two sentences, each in a line of its own", async () => {
  const out = path.join(root, "node_modules/.cache/hub-gone-test.mjs");
  await build({
    stdin: { contents: 'export { HubGone } from "./src/hub/HubGone.tsx";', resolveDir: root, loader: "ts" },
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    external: ["react", "react-dom"],
    outfile: out,
  });
  const { HubGone } = await import(pathToFileURL(out).href);
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  assert.equal(
    renderToStaticMarkup(createElement(HubGone, { by: "Mika" })),
    SENTENCES.map((words) => `<p>${words}</p>`).join(""),
  );
});

test("a page reads who took its person out from the answer the hub refuses it with", () => {
  assert.equal(goneBy(401, { gone: { by: "Mika" } }), "Mika");
  // signed out, or shared anew; another refusal; an answer with no JSON, or with something else there
  for (const [status, body] of [
    [401, {}],
    [401, undefined],
    [401, null],
    [401, "gone"],
    [401, { gone: {} }],
    [401, { gone: { by: 3 } }],
    [403, { gone: { by: "Mika" } }],
    [200, { gone: { by: "Mika" } }],
  ] as const)
    assert.equal(goneBy(status, body), undefined, `${status} ${JSON.stringify(body)}`);
});

test("a request the hub refuses for it says the first", async () => {
  const fetcher = async () => new Response(JSON.stringify({ gone: { by: "Mika" } }), { status: 401 });
  await assert.rejects(
    hubPeople("/h/x/", fetcher).list(),
    (e) => e instanceof HubRefusal && e.message === SENTENCES[0] && e.gone?.by === "Mika",
  );
});

test("a server's Node loads them from the installed kit", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  fs.mkdirSync(path.join(root, "node_modules/.cache"), { recursive: true });
  const base = fs.mkdtempSync(path.join(root, "node_modules/.cache/gone-words-"));
  try {
    const kit = path.join(base, "node_modules/@paperboatlab/ui");
    fs.mkdirSync(path.join(kit, "src/hub"), { recursive: true });
    fs.writeFileSync(
      path.join(kit, "package.json"),
      JSON.stringify({ type: "module", exports: { "./gone-words": pkg.exports["./gone-words"] } }),
    );
    fs.copyFileSync(path.join(root, "src/hub/goneWords.js"), path.join(kit, "src/hub/goneWords.js"));
    const script =
      'import { hubGoneWords } from "@paperboatlab/ui/gone-words"; console.log(JSON.stringify(hubGoneWords("Mika")))';
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd: base, encoding: "utf8" });
    assert.deepEqual(JSON.parse(out), SENTENCES);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

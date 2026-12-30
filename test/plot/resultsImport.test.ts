// Where the plot's More › Import sends its file while no run of the service is shown (none yet, or a live one): to the
// client the app gives, so that a page under a shared hub's address (`/h/<id>/<app>/`) reaches its own app's relay.
// Without a client it goes to the relay at the server's root, as before. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import type { PbrClient } from "../../src/pbr/client.ts";
import { pbrClient } from "../../src/pbr/client.ts";
import type { useResultsExport as UseResultsExport } from "../../src/plot/ResultsExport.tsx";

const dom = new JSDOM("<!doctype html><div id=r></div>");
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const out = path.join(import.meta.dirname, "../../node_modules/.cache/results-import-test.mjs");
await build({
  entryPoints: [path.join(import.meta.dirname, "../../src/plot/ResultsExport.tsx")],
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  loader: { ".css": "empty" },
  logLevel: "silent",
});
const { useResultsExport }: { useResultsExport: typeof UseResultsExport } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

/** Imports a CSV with no run shown; the addresses asked, and what the plot told the app. */
async function imported(client: (asked: typeof fetch) => PbrClient | undefined) {
  const asked: string[] = [];
  const said: string[] = [];
  const answer = (async (url: string | URL | Request) => {
    asked.push(String(url));
    return Response.json({ error: { code: "refused", message: "not here" } }, { status: 403 });
  }) as typeof fetch;
  const page = globalThis.fetch;
  globalThis.fetch = answer;
  let exports!: ReturnType<typeof UseResultsExport>;
  const given = client(answer);
  function Probe() {
    exports = useResultsExport(
      {
        results: undefined,
        drawn: () => [],
        visible: () => null,
        figure: () => null,
        size: () => [0, 0],
        element: () => null,
      },
      { onImport: () => {}, onNotice: (text) => said.push(text), client: given },
    );
    return exports.element;
  }
  const root = createRoot(document.getElementById("r")!);
  try {
    await act(async () => root.render(h(Probe)));
    const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
    Object.defineProperty(input, "files", { value: [new File(["t,y\n0,1\n"], "bench 1.csv")] });
    await act(async () => {
      input.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
      while (!said.length) await new Promise((r) => setTimeout(r, 5));
    });
  } finally {
    globalThis.fetch = page;
    await act(async () => root.unmount());
  }
  return { asked: asked.map((u) => u.split("?")[0]), said };
}

test("Import with no run of the service shown goes to the client the app gives", async () => {
  const base = "/h/3/julix/__paperboat/pbr";
  const { asked, said } = await imported((fetch) => pbrClient({ base, fetch }));
  assert.deepEqual(asked, [`${base}/import`]);
  assert.match(said[0], /^Import CSV: not here/);
});

test("without a client, Import goes to the relay at the server's root", async () => {
  assert.deepEqual((await imported(() => undefined)).asked, ["/__paperboat/pbr/import"]);
});

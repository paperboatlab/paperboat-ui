// What a page bundles of the pbr library (paperboat-ui#367): the client, the live source, the pictures and the text
// forms, and never the zip, the container's reader and writer or the results' (the pbr service's work; a Node tool takes
// them from @paperboatlab/ui/pbr/node).
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { build } from "esbuild";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** The kit's sources a page's bundle holds code of, when it uses `entry`. */
async function bundled(entry: string): Promise<string[]> {
  const out = await build({
    stdin: { contents: entry, resolveDir: ROOT, loader: "ts" },
    absWorkingDir: ROOT,
    bundle: true,
    format: "esm",
    platform: "browser",
    jsx: "automatic",
    outdir: "out",
    write: false,
    metafile: true,
    logLevel: "silent",
    loader: { ".woff2": "empty", ".woff": "empty", ".ttf": "empty" },
    external: ["react", "react-dom", "@paperboatlab/collab"],
  });
  return Object.values(out.metafile.outputs).flatMap((o) =>
    Object.entries(o.inputs)
      .filter(([path, i]) => path.startsWith("src/") && i.bytesInOutput > 0)
      .map(([path]) => path),
  );
}

const NOT_IN_A_PAGE = [
  "src/pbr/bytes.ts",
  "src/pbr/container.ts",
  "src/pbr/paths.ts",
  "src/pbr/sha256.ts",
  "src/pbr/write.ts",
  "src/pbr/zip.ts",
  "src/results/csvImport.ts",
  "src/results/dsres.ts",
  "src/results/resultsExport.ts",
  "src/results/resultsRead.ts",
  "src/results/resultsWrite.ts",
];

test("a page's bundle carries no zip, reader or writer", async () => {
  const sources = await bundled(`
    import * as pbr from "./src/pbr/index.ts";
    import * as results from "./src/results/index.ts";
    import * as plot from "./src/plot/index.ts";
    globalThis.kit = [pbr, results, plot];
  `);
  for (const path of ["src/pbr/client.ts", "src/results/resultsRemote.ts", "src/plot/ResultsPlot.tsx"])
    assert.ok(sources.includes(path), `${path} is in the bundle`);
  assert.deepEqual(
    sources.filter((p) => NOT_IN_A_PAGE.includes(p)),
    [],
  );
});

test("@paperboatlab/ui/pbr/node has the reader and the writer", async () => {
  const node = await import("../../src/pbr/node.ts");
  for (const name of ["readPbr", "pbrHead", "PbrWriter", "rewritePbr", "writeZip", "readResults", "ResultsWriter"])
    assert.equal(typeof (node as Record<string, unknown>)[name], "function", name);
  for (const name of ["pbrClient", "openResults", "csvResults", "dsresResults", "resultsSubset", "resultsSvg"])
    assert.equal(typeof (node as Record<string, unknown>)[name], "function", name);
});

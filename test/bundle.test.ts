import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

// what an app's start holds when it takes the kit, its editor (with live preview) and a plot, bundled as the apps
// bundle (esbuild, split): KaTeX must wait for the first math, in a chunk of its own
test("KaTeX is not in an app's start: it loads with the first math", async () => {
  const r = await build({
    stdin: {
      contents:
        'import { Key, mathHtml } from "./src/index.ts"; import { Editor, livePreview } from "./src/editor/index.ts"; import { Plot2D, TexText } from "./src/plot/index.ts"; console.log(Key, mathHtml, Editor, livePreview, Plot2D, TexText);',
      resolveDir: process.cwd(),
      loader: "ts",
    },
    bundle: true,
    splitting: true,
    format: "esm",
    outdir: "out",
    write: false,
    metafile: true,
    minify: true,
    jsx: "automatic",
    loader: { ".woff2": "file", ".woff": "file", ".ttf": "file" },
    external: ["react", "react-dom", "@xyflow/react"],
    logLevel: "silent",
  });
  const outputs = Object.entries(r.metafile.outputs);
  const entry = outputs.find(([, o]) => o.entryPoint)!;
  // the entry and every chunk it imports statically
  const start = new Set<string>(),
    todo = [entry[0]];
  while (todo.length) {
    const f = todo.pop()!;
    if (start.has(f)) continue;
    start.add(f);
    for (const i of r.metafile.outputs[f].imports) if (i.kind === "import-statement" && !i.external) todo.push(i.path);
  }
  const katexIn = (f: string) =>
    Object.keys(r.metafile.outputs[f].inputs).some((i) => i.includes("node_modules/katex/"));
  assert.deepEqual([...start].filter(katexIn), []);
  assert.ok(
    outputs.some(([f]) => !start.has(f) && katexIn(f)),
    "KaTeX is a chunk loaded later",
  );
});

// Mesh files are read by mesh-worker.js, a bundle of its own: a page with a 3D view carries only what draws them. An
// import() of the loaders would not do: they use more of three.js, which the page would share from its start.
test("a page with the 3D stage carries none of the mesh loaders, and little to draw their files", async () => {
  const { metafile } = await build({
    stdin: {
      contents: 'import { SceneView, meshFiles } from "./src/stage/index.ts"; console.log(SceneView, meshFiles);',
      resolveDir: process.cwd(),
      loader: "ts",
    },
    bundle: true,
    splitting: true,
    format: "esm",
    outdir: "out",
    write: false,
    metafile: true,
    minify: true,
    jsx: "automatic",
    external: ["react", "react-dom"],
    logLevel: "silent",
  });
  const inputs = Object.values(metafile.outputs).flatMap((o) => Object.entries(o.inputs));
  const loaders = /three\/examples\/jsm\/loaders|mesh\/(readMesh|check|worker)/;
  assert.deepEqual(
    inputs.map(([f]) => f).filter((f) => loaders.test(f)),
    [],
  );
  const ours = inputs.filter(([f]) => /src\/stage\/(mesh\/|scene\/fileMeshes)/.test(f));
  const bytes = ours.reduce((sum, [, i]) => sum + i.bytesInOutput, 0);
  assert.ok(ours.length > 2 && bytes < 9000, `${bytes} bytes`);
});

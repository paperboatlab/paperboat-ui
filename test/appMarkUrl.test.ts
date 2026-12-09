// An app's mark loads from beside its page (each app copies marks/<app>/ next to its index.html), wherever the app's
// bundler puts the kit's code. Bundled as the apps bundle (esbuild, split into chunks/), AppMark lands in a shared chunk,
// and a URL resolved against that chunk asked for /chunks/marks/<app>/rest.webp, a 404 (Simplicial QA B5, Julix J1).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

test("AppMark's frames resolve beside the page, not beside the chunk that holds it", async () => {
  const out = path.resolve("node_modules/.cache/appmark-url-test");
  fs.rmSync(out, { recursive: true, force: true });
  const entry = (name: string) => {
    const f = path.join(out, "src", `${name}.ts`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(
      f,
      `export { markUrl, setMarkBase } from ${JSON.stringify(path.resolve("src/icons/AppMark.tsx"))};\n`,
    );
    return f;
  };
  // two entries that both take AppMark: esbuild puts it in a shared chunk, as in an app's page
  await build({
    entryPoints: { main: entry("main"), other: entry("other") },
    bundle: true,
    splitting: true,
    format: "esm",
    chunkNames: "chunks/[name]-[hash]",
    outdir: path.join(out, "dist"),
    jsx: "automatic",
    external: ["react", "react-dom", "react/jsx-runtime"],
    logLevel: "silent",
  });
  assert.ok(fs.readdirSync(path.join(out, "dist/chunks")).length > 0, "AppMark is in a shared chunk");
  const page = "http://127.0.0.1:4781/";
  Object.assign(globalThis, { document: { baseURI: page } });
  try {
    const { markUrl } = await import(pathToFileURL(path.join(out, "dist/main.js")).href);
    assert.equal(markUrl("simplicial", 99), `${page}marks/simplicial/rest.webp`);
    assert.equal(markUrl("julix", 1), `${page}marks/julix/01.webp`);
    // a script on another site's page says where its marks are
    const { setMarkBase } = await import(pathToFileURL(path.join(out, "dist/main.js")).href);
    setMarkBase("https://docs.example.org/guide/reader/");
    assert.equal(markUrl("malachite", 99), "https://docs.example.org/guide/reader/marks/malachite/rest.webp");
    setMarkBase(null);
    assert.equal(markUrl("malachite", 99), `${page}marks/malachite/rest.webp`);
  } finally {
    delete (globalThis as { document?: unknown }).document;
    fs.rmSync(out, { recursive: true, force: true });
  }
});

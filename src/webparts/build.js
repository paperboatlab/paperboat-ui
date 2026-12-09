// Build code, Node only, in plain JavaScript (as app-server.js; its types are build.d.ts): an app's build script uses
// it, never a page (`@paperboatlab/ui/webparts/build`). The modules a page shares with the web parts it loads
// (`@paperboatlab/ui/webparts`, simplicial#400): a part's bundle keeps React and the kit external, so the page serves
// each one as a module of its own that re-exports the page's copy, and maps the bare name to it in an import map.
//
// Each shared module is an esbuild entry, `shared/<specifier>.js`, in the page's own build with code splitting on, so
// it and the page import one copy, from a chunk they share. An ES module's names come from `export *`; a CommonJS
// one's (React) can't, so they are read at build time from the module itself and re-exported by name.
import { createRequire } from "node:module";
import path from "node:path";
import { WEB_PART_SHARED } from "./shared.js";

export { WEB_PART_SHARED };

const NS = "paperboat-shared";
const IDENT = /^[A-Za-z_$][\w$]*$/;

/** The names an ES module exports, as esbuild sees them (none for a CommonJS module). */
async function esmNames(esbuild, specifier, resolveDir, contents = `export * from ${JSON.stringify(specifier)};`) {
  const r = await esbuild.build({
    stdin: { contents, resolveDir, loader: "js" },
    bundle: true,
    format: "esm",
    write: false,
    metafile: true,
    outdir: "out",
    jsx: "automatic",
    logLevel: "silent",
    platform: "browser",
    loader: {
      ".css": "empty",
      ".woff2": "empty",
      ".woff": "empty",
      ".ttf": "empty",
      ".svg": "empty",
      ".png": "empty",
      ".webp": "empty",
    },
  });
  const out = Object.values(r.metafile.outputs).find((o) => o.entryPoint);
  return out?.exports ?? [];
}

/** The source of the entry that re-exports `specifier`. */
async function entrySource(esbuild, specifier, resolveDir) {
  const from = JSON.stringify(specifier);
  let names;
  try {
    names = await esmNames(esbuild, specifier, resolveDir);
  } catch (e) {
    throw new Error(`webparts: can't share "${specifier}": ${e instanceof Error ? e.message.split("\n")[0] : e}`);
  }
  if (names.length) {
    // `export *` leaves the default out: re-export it too when there is one
    const withDefault = await esmNames(esbuild, specifier, resolveDir, `export { default } from ${from};`).then(
      () => true,
      () => false,
    );
    return `export * from ${from};\n` + (withDefault ? `export { default } from ${from};\n` : "");
  }
  // CommonJS: its exports, read now
  let mod;
  try {
    mod = createRequire(path.join(resolveDir, "noop.js"))(specifier);
  } catch (e) {
    throw new Error(`webparts: can't share "${specifier}": ${e instanceof Error ? e.message.split("\n")[0] : e}`);
  }
  const own = Object.keys(mod ?? {}).filter((n) => IDENT.test(n) && n !== "default" && n !== "__esModule");
  if (!own.length) throw new Error(`webparts: "${specifier}" exports nothing to share`);
  return `export { ${own.join(", ")} } from ${from};\nexport { default } from ${from};\n`;
}

/**
 * The shared modules of a page's build: `entryPoints` and `plugin` to add to its esbuild options (with
 * `splitting: true`, `format: "esm"`), and the import map that names them, `importMapTag` to put in index.html before
 * the page's own script. `specifiers` defaults to WEB_PART_SHARED; `base` is where the page's server serves the build's `shared/` folder ("/shared/").
 */
export async function sharedModules({ esbuild, specifiers = WEB_PART_SHARED, resolveDir, base = "/shared/" }) {
  const entryPoints = {},
    imports = {},
    sources = new Map();
  for (const s of specifiers) {
    const file = `shared/${s.replace(/^[./]+/, "")}`;
    sources.set(s, await entrySource(esbuild, s, resolveDir));
    entryPoints[file] = `${NS}:${s}`;
    imports[s] = `${base}${file.slice("shared/".length)}.js`;
  }
  const plugin = {
    name: NS,
    setup(build) {
      build.onResolve({ filter: new RegExp(`^${NS}:`) }, (a) => ({ path: a.path.slice(NS.length + 1), namespace: NS }));
      build.onLoad({ filter: /.*/, namespace: NS }, (a) => ({
        contents: sources.get(a.path),
        resolveDir,
        loader: "js",
      }));
    },
  };
  const importMap = { imports };
  // `<` escaped: the map is in a <script>
  const importMapTag = `<script type="importmap">${JSON.stringify(importMap).replace(/</g, "\\u003c")}</script>`;
  return { entryPoints, plugin, importMap, importMapTag };
}

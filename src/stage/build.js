// Build code, Node only, in plain JavaScript (as webparts/build.js; its types are build.d.ts): an app's build script uses
// it, never a page (`@paperboatlab/ui/stage/build`).
import { fileURLToPath } from "node:url";

/**
 * Makes mesh-worker.js, which reads mesh files for the stage: `outfile` goes beside the app's page. It is a bundle of its
 * own, not a late part of the page's: three.js's loaders use more of three.js than the drawing does, and a shared copy
 * would make every page that draws larger. Any other of esbuild's options may be given; its result comes back.
 */
export function meshWorker({ esbuild, ...options }) {
  return esbuild.build({
    entryPoints: [fileURLToPath(new URL("./mesh/worker.ts", import.meta.url))],
    bundle: true,
    format: "iife",
    target: "es2022",
    minify: true,
    logLevel: "warning",
    plugins: [{ name: "three-core", setup: threeCore }],
    ...options,
  });
}

/** The loaders need three.js's shapes, not its renderer: without it the file is little more than half the size. */
function threeCore(build) {
  build.onResolve({ filter: /^three$/ }, ({ kind, resolveDir }) =>
    build.resolve("three/src/Three.Core.js", { kind, resolveDir }),
  );
}

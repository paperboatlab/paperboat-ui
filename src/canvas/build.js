// Build code, Node only, in plain JavaScript (as stage/build.js; its types are build.d.ts): an app's build script uses
// it, never a page (`@paperboatlab/ui/canvas/build`).
import { fileURLToPath } from "node:url";

/**
 * Makes arrange-worker.js, which arranges a drawing off the page's main thread (arrangeOff): `outfile` goes beside the
 * app's page. Any other of esbuild's options may be given; its result comes back.
 */
export function arrangeWorker({ esbuild, ...options }) {
  return esbuild.build({
    entryPoints: [fileURLToPath(new URL("./arrangeWorker.ts", import.meta.url))],
    bundle: true,
    format: "iife",
    target: "es2022",
    minify: true,
    logLevel: "warning",
    ...options,
  });
}

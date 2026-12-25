// The page meshFilesBrowser.test.ts drives: mesh files read by mesh-worker.js, beside the page as in an app.
// window.read(name, files) reads one from the sample files, or from `files` in their place (text, or base64 after
// "base64:"; "250 MB": the app refuses it by its size; null: the app says no); its answer is short enough to come back over DevTools. window.asked is what the
// app was asked for, window.longest how long the page stood still at most, in ms.
import { checkMeshSize, MESH_LIMITS, meshFiles, type MeshError } from "../../src/stage/index.ts";
import { largeStl, meshSamples } from "../fixtures/meshSamples.ts";

type Given = Record<string, string | null>;
declare global {
  interface Window {
    read: (name: string, files?: Given, worker?: string) => Promise<object>;
    asked: [name: string, askedBy?: string][];
    longest: number;
    limitSeconds: (seconds: number) => void;
  }
}

const samples: Record<string, Uint8Array<ArrayBuffer>> = meshSamples();
window.asked = [];
window.longest = 0;
window.limitSeconds = (seconds) => Object.assign(MESH_LIMITS, { seconds });
let last = performance.now();
(function frame() {
  const now = performance.now();
  window.longest = Math.max(window.longest, now - last);
  last = now;
  setTimeout(frame, 0);
})();

let given: Given = {};
const bytes = (text: string) =>
  text.startsWith("base64:")
    ? Uint8Array.from(atob(text.slice(7)), (c) => c.charCodeAt(0))
    : new TextEncoder().encode(text);
const bring = (name: string, askedBy?: string) => {
  window.asked.push(askedBy === undefined ? [name] : [name, askedBy]);
  if (name === "ball.stl") samples[name] ??= largeStl(300);
  if (given[name] === "250 MB") checkMeshSize(name, 250e6);
  if (name in given) return given[name] === null ? null : bytes(given[name]!);
  return samples[name] ?? null;
};
const stores = new Map<string, ReturnType<typeof meshFiles>>();
window.read = async (name, files = {}, worker = "") => {
  given = files;
  window.asked = [];
  if (!stores.has(worker))
    stores.set(
      worker,
      meshFiles({ bring, ...(worker ? { worker: () => new Worker(new URL(worker, location.href)) } : {}) }),
    );
  if (name === "ball.stl") bring(name);
  await new Promise((r) => setTimeout(r, 50));
  window.longest = 0;
  const from = performance.now();
  return stores
    .get(worker)!
    .read(name)
    .then(
      ({ parts, bounds, unit, missing }) => ({
        ms: performance.now() - from,
        triangles: parts.reduce((n, p) => n + p.triangles.length / 3, 0),
        looks: parts.map((p) => [p.color ?? null, p.texture ? p.texture.image.width : 0]),
        height: bounds.max[2] - bounds.min[2],
        unit,
        missing,
      }),
      (e: MeshError) => ({ ms: performance.now() - from, trouble: e.trouble, message: e.message }),
    );
};

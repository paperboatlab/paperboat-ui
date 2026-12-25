// mesh-worker.js: reads mesh files off the page's main thread, one at a time. It is a file of its own, which an app's
// build script makes (build.js) and the page starts when it first shows a mesh file (meshFiles.ts). A file that takes too
// long or never ends costs only this worker: the page stops it and goes on.
import { MeshError, meshErrors } from "./types.ts";
import { type ReadMesh, readMesh } from "./readMesh.ts";

/** From the page: a file to read, or the one asked for (null: it has none, or says no). */
export type ToWorker = { read: string; bytes: Blob } | { side: Blob | null };
/** To the page: a file the one being read names, or how the reading ended. */
export type FromWorker = { ask: string } | { mesh: ReadMesh } | { trouble: MeshError["trouble"]; message: string };

const self = globalThis as unknown as {
  fetch: typeof fetch;
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
  postMessage: (message: FromWorker, transfer?: Transferable[]) => void;
};

// The loaders are given nothing to load from (readMesh.ts). Should one try all the same, it gets no further than here.
const real = self.fetch.bind(globalThis);
self.fetch = (what, how) =>
  /^(data|blob):/i.test(what instanceof Request ? what.url : String(what))
    ? real(what, how)
    : Promise.reject(new TypeError("a mesh file loads nothing"));
// three.js tells the console about every odd line of a file, millions of times for a bad one
Object.assign(console, { log() {}, warn() {}, error() {} });

let answer: (side: Blob | null) => void = () => {};
const ask = (name: string) =>
  new Promise<Blob | null>((done) => {
    answer = done;
    self.postMessage({ ask: name });
  });

self.onmessage = async ({ data }) => {
  if ("side" in data) return answer(data.side);
  try {
    const mesh = await readMesh(data.read, new Uint8Array(await data.bytes.arrayBuffer()), oneByOne(ask));
    const buffers = mesh.parts.flatMap((p) => [p.vertices, p.triangles, p.normals, p.colors, p.texture?.uvs]);
    self.postMessage(
      { mesh },
      buffers.flatMap((b) => (b ? [b.buffer as ArrayBuffer] : [])),
    );
  } catch (e) {
    const { trouble, message } = e instanceof MeshError ? e : meshErrors.broken(data.read);
    self.postMessage({ trouble, message });
  }
};

/** The glTF loader asks for several files at once; the page answers one question at a time. */
function oneByOne<A, B>(ask: (a: A) => Promise<B>): (a: A) => Promise<B> {
  let last: Promise<unknown> = Promise.resolve();
  return (a) => {
    const mine = last.then(() => ask(a));
    last = mine;
    return mine;
  };
}

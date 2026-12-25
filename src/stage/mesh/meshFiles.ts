// The mesh files of one place (a station, a hub, a note): the app says how a file's bytes come, and gets the shapes.
// The reading is done by mesh-worker.js (worker.ts), so a large file doesn't hold up the page, and a bad one that would
// never end is stopped.
import type { FromWorker, ToWorker } from "./worker.ts";
import type { ReadMesh } from "./readMesh.ts";
import { checkMeshSize, MESH_LIMITS, MeshError, type MeshBytes, type MeshFile, meshErrors, meshKind } from "./types.ts";

/**
 * The app's function that gives a file's bytes, or null when it has none or won't. `askedBy` is the mesh file that names
 * it (its .bin, its materials, a picture); absent, it is the mesh file itself. A mesh file may come from anybody: the
 * kit passes on no address, no path from the root and none that climbs out of the folder `askedBy`'s own name starts in,
 * but whether a file may be read is for the app to say. A MeshError it throws (`checkMeshSize`'s) is what the person
 * reads; any other error says the file couldn't be opened, or that one the mesh file names isn't there.
 */
export type Bring = (name: string, askedBy?: string) => Promise<MeshBytes | null> | MeshBytes | null;

export type MeshFiles = {
  /** Reads a file: its shapes as triangles, its bounds and its unit. Fails with a MeshError, its message a sentence
   *  for the user. */
  read: (name: string) => Promise<MeshFile>;
  /** A file kept for whoever draws it: read once and in memory once, however many hold it (SceneView does). */
  hold: (name: string) => HeldMesh;
};

export type HeldMesh = {
  /** The file once it is read, or why it can't be. Neither: it is being read. */
  readonly now: { file?: MeshFile; error?: MeshError };
  /** Settles when `now` has one of them; never fails. */
  ready: Promise<void>;
  /** Not drawn any more: the last to let go frees it, and the next to hold it reads it again. */
  release: () => void;
};

/** Starts mesh-worker.js, which the app's build puts beside its page (`meshWorker` in `@paperboatlab/ui/stage/build`). */
const besidePage = () => new Worker(new URL("mesh-worker.js", document.baseURI));

/**
 * The mesh files `bring` gives. Make one and keep it as long as its files are the same: a new one reads them again.
 * `worker` starts the reader when mesh-worker.js isn't beside the page (a page that is one file).
 */
export function meshFiles({ bring, worker = besidePage }: { bring: Bring; worker?: () => Worker }): MeshFiles {
  let running: Worker | null = null;
  let rest: ReturnType<typeof setTimeout>;
  let last: Promise<unknown> = Promise.resolve();

  const fetched = async (name: string, askedBy?: string) => {
    const bytes = await bring(name, askedBy);
    return bytes === null || bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart]);
  };

  /** One file through the worker, which reads one at a time. */
  const work = (name: string, bytes: Blob) =>
    new Promise<ReadMesh>((done, fail) => {
      clearTimeout(rest);
      let clock: ReturnType<typeof setTimeout>;
      let size = bytes.size;
      const end = () => {
        clearTimeout(clock);
        rest = setTimeout(stop, 10_000); // a robot's next link comes at once; then the memory goes back
      };
      const stop = () => {
        running?.terminate();
        running = null;
      };
      const give = (e: MeshError) => {
        end();
        stop();
        fail(e);
      };
      try {
        running ??= worker();
      } catch {
        return give(meshErrors.window());
      }
      const w = running;
      const send = (message: ToWorker) => {
        clock = setTimeout(() => give(meshErrors.slow(name)), MESH_LIMITS.seconds * 1000);
        w.postMessage(message);
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        give(meshErrors.window());
      };
      w.onmessage = async ({ data }: MessageEvent<FromWorker>) => {
        clearTimeout(clock); // the time the app takes to bring a file isn't the reader's
        if ("ask" in data) {
          let side: Blob | null;
          try {
            side = await fetched(data.ask, name);
          } catch (e) {
            if (e instanceof MeshError) return give(e);
            side = null;
          }
          size += side?.size ?? 0;
          if (size > MESH_LIMITS.bytes) give(meshErrors.bytes(name, size));
          else send({ side });
          return;
        }
        end();
        if ("mesh" in data) done(data.mesh);
        else fail(new MeshError(data.trouble, data.message));
      };
      send({ read: name, bytes });
    });

  const read = async (name: string) => {
    if (!meshKind(name)) throw meshErrors.kind(name);
    const bytes = await fetched(name).catch((e: unknown) => {
      if (e instanceof MeshError) throw e;
      throw meshErrors.absent(name, e instanceof Error ? e.message : String(e));
    });
    if (!bytes) throw meshErrors.absent(name);
    checkMeshSize(name, bytes.size);
    const mine = last.then(() => work(name, bytes));
    last = mine.catch(() => {});
    return withPictures(await mine);
  };

  const kept = new Map<
    string,
    { reading: Promise<MeshFile>; ready: Promise<void>; now: HeldMesh["now"]; holders: number }
  >();

  return {
    read: (name) => kept.get(name)?.reading ?? read(name),
    hold(name) {
      let one = kept.get(name);
      if (!one) {
        const now: HeldMesh["now"] = {};
        const reading = read(name);
        const ready = reading.then(
          (file) => void (now.file = file),
          (error: MeshError) => void (now.error = error),
        );
        kept.set(name, (one = { reading, ready, now, holders: 0 }));
      }
      const mine = one;
      mine.holders++;
      let held = true;
      return {
        now: mine.now,
        ready: mine.ready,
        release() {
          if (held) mine.holders--;
          held = false;
          // a view that is built anew (another theme, the next run) holds it again in a moment
          setTimeout(() => !mine.holders && kept.get(name) === mine && kept.delete(name), 1000);
        },
      };
    },
  };
}

/** The pictures opened, those that can't be left out and named. */
async function withPictures({ parts, pictures, ...mesh }: ReadMesh): Promise<MeshFile> {
  const images = await Promise.all(pictures.map((p) => opened(p.bytes)));
  return {
    ...mesh,
    parts: parts.map(({ texture, ...part }) => {
      const image = texture && images[texture.picture];
      return image ? { ...part, texture: { image, uvs: texture.uvs, wrap: texture.wrap } } : part;
    }),
    missing: [...mesh.missing, ...pictures.flatMap((p, i) => (images[i] ? [] : [p.name]))],
  };
}

/** A picture file as an image; null when it isn't one, or is larger than a graphics card takes. */
async function opened(bytes: Blob): Promise<ImageBitmap | null> {
  const url = URL.createObjectURL(bytes);
  try {
    // an <img> knows its size before its pixels are made: a small file can hold a picture of gigabytes
    const img = new Image();
    await new Promise((done, fail) => {
      img.onload = done;
      img.onerror = fail;
      img.src = url;
    });
    if (img.naturalWidth * img.naturalHeight > MESH_LIMITS.pixels) return null;
    return await createImageBitmap(bytes, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

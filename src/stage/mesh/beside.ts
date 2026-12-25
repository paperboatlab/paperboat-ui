// The files a mesh file needs beside it (`@paperboatlab/ui/stage/beside`), for an app that takes a mesh somewhere else:
// into an exported site, a page that is one file, a package. They are the files the reader asks for (readMesh.ts), found
// without three.js, so a server or a build script can ask too.
import { besideName, unescaped } from "./names.ts";
import { meshKind } from "./types.ts";

/** A file's bytes by its name, or null: there is none, or it may not be read. */
export type ReadFile = (name: string) => Uint8Array | null;

/**
 * The files `name` is drawn with, each once: an OBJ's materials and their pictures, a glTF's or GLB's .bin and its
 * colour pictures. Names as the reader's `bring` gets them: beneath the folder `name` starts in, never an address; one
 * that leads elsewhere is left out. A glTF that can't be read names none.
 */
export function besideMesh(name: string, read: ReadFile): string[] {
  const kind = meshKind(name);
  if (kind !== "obj" && kind !== "gltf" && kind !== "glb") return [];
  const bytes = read(name);
  if (!bytes) return [];
  const found = kind === "obj" ? ofObj(name, bytes, read) : ofGltf(bytes).map((uri) => besideName(name, uri));
  return [...new Set(found)].filter((n) => n !== null);
}

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

function ofObj(name: string, bytes: Uint8Array, read: ReadFile): (string | null)[] {
  return [...text(bytes).matchAll(/^[ \t]*mtllib (.+)$/gm)].flatMap(([, file]) => {
    const library = besideName(name, file!);
    const materials = library && read(library);
    if (!materials) return [library];
    const maps = text(materials).matchAll(/^[ \t]*map_kd (.+)$/gim);
    return [library, ...[...maps].map(([, map]) => besideName(library, picture(map!)))];
  });
}

/** A map's file, without the options three.js's MTLLoader takes from before it, each with that many numbers. */
function picture(map: string): string {
  const words = map.trim().split(/\s+/);
  for (const [option, numbers] of [
    ["-bm", 1],
    ["-mm", 2],
    ["-s", 3],
    ["-o", 3],
  ] as const) {
    const at = words.indexOf(option);
    if (at >= 0) words.splice(at, 1 + numbers);
  }
  return words.join(" ");
}

type Gltf = {
  buffers?: { uri?: string }[];
  images?: { uri?: string }[];
  textures?: { source?: number; extensions?: Record<string, { source?: number }> }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: { index: number } } }[];
};

/** What a glTF or a GLB (its first piece is the glTF) names: its buffers, and the pictures of its colours. */
function ofGltf(bytes: Uint8Array): string[] {
  try {
    const glb = text(bytes.subarray(0, 4)) === "glTF";
    const size = glb ? new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true) : 0;
    const json = JSON.parse(text(glb ? bytes.subarray(20, 20 + size) : bytes)) as Gltf;
    const pictures = (json.materials ?? []).flatMap((m) => {
      const { source, extensions = {} } = json.textures?.[m.pbrMetallicRoughness?.baseColorTexture?.index ?? -1] ?? {};
      const { KHR_texture_basisu: _, ...forms } = extensions; // a form for graphics cards, which isn't drawn
      return [source, ...Object.values(forms).map((f) => f.source)].map((i) => json.images?.[i ?? -1]?.uri);
    });
    return [...(json.buffers ?? []).map((b) => b.uri), ...pictures].flatMap((uri) =>
      typeof uri === "string" ? [unescaped(uri)] : [],
    );
  } catch {
    return [];
  }
}

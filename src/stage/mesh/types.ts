// A mesh file as the stage's reader gives it (STL, OBJ, PLY, GLB, glTF), what may go wrong, and how large one may be.
// No three.js here: an app's page takes these with the store (meshFiles.ts), the worker with the loaders (readMesh.ts).
import { extOf, MESH_EXTS } from "../../icons/fileTypes.ts";
import type { Vec3 } from "../types.ts";

/** A file's bytes, as an app hands them over. */
export type MeshBytes = ArrayBuffer | Uint8Array | Blob;

/** What one look covers of a mesh file. Every shape of the file with that look is in it, where the file puts it. */
export type MeshPart = {
  /** x, y, z of each corner, in the file's own unit and frame. */
  vertices: Float32Array;
  /** Three corners a triangle, counter-clockwise seen from outside. */
  triangles: Uint32Array;
  /** One a corner, of length 1: the file's own, or worked out where it has none. */
  normals: Float32Array;
  /** The file's own colour, "#rrggbb"; absent: it gives none. */
  color?: string;
  /** Below 1: see-through. */
  opacity?: number;
  /** A colour a corner: linear red, green and blue, 0 to 1. */
  colors?: Float32Array;
  /** The picture over it, `uvs` its place at each corner (0, 0: the picture's first row and column). */
  texture?: { image: ImageBitmap; uvs: Float32Array; wrap: [number, number] };
};

/** The box round it, in the file's own unit and frame. */
export type MeshBounds = { min: Vec3; max: Vec3 };

export type MeshFile = {
  parts: MeshPart[];
  bounds: MeshBounds;
  /** The unit the file is in: metres for GLB and glTF, by their standard; null for STL, OBJ and PLY, which don't say. */
  unit: "m" | null;
  /** What the file names and it is drawn without: colours or pictures the app didn't bring, or that can't be read. */
  missing: string[];
};

/**
 * How large a mesh file may be, together with the files it names. The numbers are what a browser reads and draws without
 * running out of memory: an OBJ of 190 MB and a text PLY of three million triangles each took 15 to 20 seconds and 2 GB
 * of the 4 GB its scripts may have. A triangle then takes some 100 bytes on the page and as many on the graphics card.
 */
export const MESH_LIMITS = {
  /** 200 MB. An app can ask before it brings a file. */
  bytes: 200_000_000,
  triangles: 3_000_000,
  /** A picture's width times its height: 8192 × 8192, what every graphics card takes. */
  pixels: 8192 * 8192,
  /** How long reading one file may take before it is stopped. */
  seconds: 60,
} as const;

/** Why a mesh file can't be shown. */
export type MeshTrouble =
  /** The app didn't bring it. */
  | "absent"
  /** Not one of the kinds the reader takes. */
  | "kind"
  | "empty"
  /** Damaged, cut off, or not what its name says. */
  | "broken"
  /** Points or lines, and no triangles. */
  | "bare"
  | "large"
  | "slow"
  /** Saved in a way the reader doesn't take: compressed, or with faces of many corners. */
  | "form"
  /** A file it can't do without, which the app didn't bring. */
  | "needs"
  /** The window can't read any: the app's page has no mesh-worker.js, or no worker starts. */
  | "window";

/** A mesh file that can't be shown: `message` is one plain sentence for the person using the app. */
export class MeshError extends Error {
  readonly trouble: MeshTrouble;
  constructor(trouble: MeshTrouble, message: string) {
    super(message);
    this.name = "MeshError";
    this.trouble = trouble;
  }
}

/** The file's own name, without its folders. */
export const fileName = (name: string) => name.slice(Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\")) + 1);

export type MeshKind = "stl" | "obj" | "ply" | "glb" | "gltf";

/** The kind of mesh file a name says it is; null for any other file. */
export function meshKind(name: string): MeshKind | null {
  const end = extOf(name);
  return MESH_EXTS.has(end) ? (end as MeshKind) : null;
}

const mb = (bytes: number) => `${Math.ceil(bytes / 1e6)} MB`;
const millions = (n: number) => `${(Math.ceil(n / 1e5) / 10).toLocaleString("en")} million`;

/** The words for each trouble, `name` the file's. */
export const meshErrors = {
  absent: (name: string, why?: string) =>
    new MeshError("absent", why ? `${fileName(name)} can't be opened: ${why}` : `${fileName(name)} isn't there.`),
  kind: (name: string) =>
    new MeshError("kind", `${fileName(name)} isn't a 3D file of a kind shown here: STL, OBJ, PLY, GLB or glTF.`),
  empty: (name: string) => new MeshError("empty", `${fileName(name)} is empty.`),
  broken: (name: string) => new MeshError("broken", `${fileName(name)} is damaged or cut off.`),
  bare: (name: string) => new MeshError("bare", `${fileName(name)} has no triangles to show.`),
  bytes: (name: string, bytes: number) =>
    new MeshError(
      "large",
      `${fileName(name)} is too large to show: ${mb(bytes)}, and the limit is ${mb(MESH_LIMITS.bytes)}.`,
    ),
  triangles: (name: string, triangles: number) =>
    new MeshError(
      "large",
      `${fileName(name)} is too large to show: ${millions(triangles)} triangles, and the limit is ${millions(MESH_LIMITS.triangles)}.`,
    ),
  slow: (name: string) =>
    new MeshError("slow", `${fileName(name)} took longer than ${MESH_LIMITS.seconds} seconds to read.`),
  packed: (name: string, how: string) =>
    new MeshError("form", `${fileName(name)} is compressed with ${how}: save it without compression to show it.`),
  polygons: (name: string) =>
    new MeshError("form", `${fileName(name)} has faces with more than four corners: save it as triangles to show it.`),
  needs: (name: string, side: string) =>
    new MeshError("needs", `${fileName(name)} needs ${fileName(side)}, which isn't there.`),
  window: () => new MeshError("window", "3D files can't be read in this window."),
};

/** Throws the kit's "too large to show" for a file whose size is known before it is brought. */
export function checkMeshSize(name: string, bytes: number): void {
  if (bytes > MESH_LIMITS.bytes) throw meshErrors.bytes(name, bytes);
}

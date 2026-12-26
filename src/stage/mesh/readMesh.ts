// A mesh file's bytes as parts, bounds and unit, by three.js's own loaders. Only the worker imports this (worker.ts):
// the loaders use more of three.js than a page that draws, and a page that never shows a mesh file must not carry it.
//
// The file may come from anybody. What it claims to hold is checked first (check.ts); what it names beside itself is
// asked for through `ask` alone, never loaded: the glTF loader is given our two loaders in place of its own, and the
// OBJ's materials get their pictures' names, not the pictures.
import * as THREE from "three";
import { GLTFLoader, type GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { PLYLoader } from "three/addons/loaders/PLYLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { creaseNormals } from "../crease.ts";
import { checkGltf, checkObj, checkPly, checkStl, type Gltf } from "./check.ts";
import { besideName, unescaped } from "./names.ts";
import { MeshError, type MeshFile, type MeshPart, meshErrors, meshKind } from "./types.ts";

/** A file as the worker reads it: as MeshFile, its pictures still the bytes of their files, for the page to open. */
export type ReadMesh = Omit<MeshFile, "parts"> & {
  parts: (Omit<MeshPart, "texture"> & { texture?: Picture })[];
  pictures: { name: string; bytes: Blob }[];
};
type Picture = { picture: number; uvs: Float32Array; wrap: [number, number] };

/** Asks the app for a file by its name (names.ts); null: it has none, or says no. */
export type Ask = (name: string) => Promise<Blob | null>;

/** How a piece looks: pieces of one look become one part. */
type Look = { color?: string; opacity?: number; texture?: THREE.Texture };
/** Some corners of a mesh, and where the file puts them. */
type Piece = { mesh: THREE.Mesh; matrix?: THREE.Matrix4; look: Look } & Range;
type Range = { start: number; count: number };

/** Reads the file `name`. Fails with a MeshError, whose message is a sentence for the user. */
export async function readMesh(name: string, bytes: Uint8Array<ArrayBuffer>, ask: Ask): Promise<ReadMesh> {
  const kind = meshKind(name);
  if (!kind) throw meshErrors.kind(name);
  if (!bytes.length) throw meshErrors.empty(name);
  const missing = new Set<string>();
  const brought = new Map<string, Promise<Blob | null>>();
  const names = new Map<Blob, string>();
  /** What the file `of` names: null, and kept as missing, when it may not be asked for or doesn't come. */
  const side = async (of: string, beside: string) => {
    const at = besideName(of, beside);
    if (at && !brought.has(at)) brought.set(at, ask(at));
    const found = at ? await brought.get(at)! : null;
    if (at && found) names.set(found, at);
    else missing.add(at ?? beside);
    return found && at ? { name: at, bytes: found } : null;
  };
  try {
    const pieces =
      kind === "stl"
        ? stl(name, bytes)
        : kind === "ply"
          ? ply(name, bytes)
          : kind === "obj"
            ? await obj(name, bytes, side)
            : await gltf(name, bytes, side);
    const read = joined(pieces, names);
    if (!read.parts.length) throw meshErrors.bare(name);
    return { ...read, unit: kind === "glb" || kind === "gltf" ? "m" : null, missing: [...missing] };
  } catch (e) {
    throw e instanceof MeshError ? e : meshErrors.broken(name); // a loader's own error is about its code, not the file
  }
}

type Side = (of: string, beside: string) => Promise<{ name: string; bytes: Blob } | null>;

const whole = (geometry: THREE.BufferGeometry): Range => ({
  start: 0,
  count: (geometry.index ?? geometry.getAttribute("position"))?.count ?? 0,
});

const plain = (geometry: THREE.BufferGeometry): Piece[] => [
  { mesh: new THREE.Mesh(geometry), look: {}, ...whole(geometry) },
];

function stl(name: string, bytes: Uint8Array<ArrayBuffer>): Piece[] {
  const triangles = checkStl(name, bytes);
  const geometry = new STLLoader().parse(own(bytes));
  if (geometry.getAttribute("position").count !== triangles * 3) throw meshErrors.broken(name);
  // many programs write 0 0 0, or a direction that is not the corners': the faces' own, flat, is always right
  geometry.deleteAttribute("normal");
  geometry.computeVertexNormals();
  return plain(geometry);
}

function ply(name: string, bytes: Uint8Array<ArrayBuffer>): Piece[] {
  if (!checkPly(name, bytes)) return []; // points, with no faces between them
  return plain(new PLYLoader().parse(own(bytes)));
}

async function obj(name: string, bytes: Uint8Array<ArrayBuffer>, side: Side): Promise<Piece[]> {
  checkObj(name, bytes);
  const text = new TextDecoder().decode(bytes);
  const group = new OBJLoader().parse(text) as THREE.Group & { materialLibraries: string[] };
  // the loader gives a face its own direction where the file names none: with no `vn` at all, none of them is the file's
  const directed = /^[ \t]*vn[ \t]/m.test(text);
  const libraries: MTLLoader.MaterialCreator[] = [];
  for (const file of new Set(group.materialLibraries)) {
    const found = await side(name, file);
    if (!found) continue;
    const library = new MTLLoader().parse(await found.bytes.text(), "");
    library.loadTexture = (picture) =>
      Object.assign(new THREE.Texture(), { name: picture, userData: { of: found.name } });
    libraries.push(library);
  }
  const looks = new Map<string, Promise<Look>>();
  const lookOf = async (material: string): Promise<Look> => {
    const library = libraries.find((l) => Object.hasOwn(l.materialsInfo, material));
    if (!library) return {};
    const made = library.create(material) as THREE.MeshPhongMaterial;
    const look = looksOf(made);
    if (!made.map) return look;
    const picture = await side(made.map.userData.of, made.map.name);
    if (picture) look.texture = Object.assign(made.map, { image: picture.bytes });
    return look;
  };
  const pieces: Piece[] = [];
  for (const mesh of group.children) {
    if (!(mesh instanceof THREE.Mesh)) continue;
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const materials = [mesh.material].flat() as THREE.MeshPhongMaterial[];
    // ("s off" says the faces are flat: then the loader's are what the file means)
    if (!directed && !materials.every((m) => m.flatShading)) geometry.deleteAttribute("normal");
    for (const range of geometry.groups.length ? geometry.groups : [{ ...whole(geometry), materialIndex: 0 }]) {
      const material = materials[range.materialIndex ?? 0]!.name;
      if (!looks.has(material)) looks.set(material, lookOf(material));
      pieces.push({ mesh, look: await looks.get(material)!, start: range.start, count: range.count });
    }
  }
  return pieces;
}

async function gltf(name: string, bytes: Uint8Array<ArrayBuffer>, side: Side): Promise<Piece[]> {
  // a GLB says its own size; the loader goes on without the end of one that was cut off
  const glb = new TextDecoder("latin1").decode(bytes.subarray(0, 4)) === "glTF";
  if (glb && new DataView(bytes.buffer, bytes.byteOffset).getUint32(8, true) > bytes.length)
    throw meshErrors.broken(name);
  const loader = new GLTFLoader();
  let needed: string | null = null;
  // what is inside the file: written in it as a data: address, or cut out of it by the loader as a blob:
  const inside = async (uri: string) => (/^(data|blob):/i.test(uri) ? (await fetch(uri)).blob() : null);
  const beside = (uri: string) => side(name, unescaped(uri));
  loader.register((parser) => {
    const json = parser.json as Gltf;
    checkGltf(name, json);
    keepWhatIsDrawn(json);
    const instead = parser as unknown as { fileLoader: object; textureLoader: object };
    instead.fileLoader = {
      load: async (uri: string, done: (bytes: ArrayBuffer) => void, _: unknown, fail: (e: unknown) => void) => {
        const got = await inside(uri).catch(() => null);
        const found = got ?? (/^(data|blob):/i.test(uri) ? null : (await beside(uri))?.bytes);
        if (!found && !needed) needed = uri;
        if (found) done(await found.arrayBuffer());
        else fail(new Error(uri));
      },
    };
    instead.textureLoader = {
      isImageBitmapLoader: true, // the loader then makes the texture itself, round what `done` gets
      load: async (uri: string, done: (picture: Blob) => void, _: unknown, fail: (e: unknown) => void) => {
        const found = (await inside(uri).catch(() => null)) ?? (await beside(uri))?.bytes;
        if (found) done(found);
        else fail(new Error(uri));
      },
    };
    return { name: "paperboat" };
  });
  const read = await loader.parseAsync(own(bytes), "").catch((e: unknown) => {
    if (needed && !(e instanceof MeshError) && !/^(data|blob):/i.test(needed))
      throw meshErrors.needs(name, unescaped(needed));
    throw e;
  });
  const pieces: Piece[] = [];
  read.scene?.updateMatrixWorld(true);
  const flat = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  read.scene?.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    const geometry = mesh.geometry as THREE.BufferGeometry;
    // glTF: a mesh with no directions of its own has flat faces, not rounded ones
    if (!geometry.hasAttribute("normal")) {
      if (!flat.has(geometry)) {
        const own = geometry.index ? geometry.toNonIndexed() : geometry;
        own.computeVertexNormals();
        flat.set(geometry, own);
      }
      mesh.geometry = flat.get(geometry)!;
    }
    const material = mesh.material as THREE.MeshStandardMaterial;
    // the loader's own material, for a shape the file gives none, says nothing about its colour
    const look = (read.parser as GLTFParser).associations.get(material) ? looksOf(material) : {};
    if (material.map) look.texture = material.map;
    const base = { mesh, look, ...whole(mesh.geometry) };
    if (!(mesh instanceof THREE.InstancedMesh)) pieces.push({ ...base, matrix: mesh.matrixWorld });
    else
      for (let i = 0; i < mesh.count; i++) {
        const matrix = new THREE.Matrix4();
        mesh.getMatrixAt(i, matrix);
        pieces.push({ ...base, matrix: matrix.premultiply(mesh.matrixWorld) });
      }
  });
  return pieces;
}

/** Takes out of a glTF what the stage doesn't draw, so the app isn't asked for its pictures: every map but the colour,
 *  movement and changing shapes. */
function keepWhatIsDrawn(json: Gltf) {
  delete json.animations;
  for (const { primitives } of json.meshes ?? []) for (const p of primitives) delete p.targets;
  for (const m of json.materials ?? []) {
    for (const map of ["normalTexture", "occlusionTexture", "emissiveTexture", "extensions"]) delete m[map];
    const pbr = m.pbrMetallicRoughness as { metallicRoughnessTexture?: unknown; baseColorTexture?: { index: number } };
    if (!pbr) continue;
    delete pbr.metallicRoughnessTexture;
    const texture = pbr.baseColorTexture && json.textures?.[pbr.baseColorTexture.index];
    // a picture only in a form for graphics cards (KTX2): the mesh is drawn without it
    if (texture && texture.source === undefined && texture.extensions?.KHR_texture_basisu) delete pbr.baseColorTexture;
  }
}

const looksOf = (m: THREE.MeshPhongMaterial | THREE.MeshStandardMaterial): Look => ({
  color: `#${m.color.getHexString()}`,
  ...(m.transparent && m.opacity < 1 ? { opacity: m.opacity } : {}),
});

/** The bytes in a buffer of their own, as the loaders take them. */
const own = (bytes: Uint8Array<ArrayBuffer>) =>
  bytes.length === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;

/** The pieces as parts, one a look, each piece where the file puts it. */
function joined(pieces: Piece[], names: Map<Blob, string>): Pick<ReadMesh, "parts" | "pictures" | "bounds"> {
  const looks = new Map<string, Piece[]>();
  const pictures = new Map<Blob, number>();
  for (const p of pieces) {
    p.count -= p.count % 3;
    if (!p.count) continue;
    const { texture, ...rest } = p.look;
    const { image, wrapS, wrapT } = texture ?? {};
    const picture = image as unknown as Blob;
    if (texture && !pictures.has(picture)) pictures.set(picture, pictures.size);
    const key = JSON.stringify([rest, texture && pictures.get(picture), wrapS, wrapT, hasColors(p.mesh.geometry)]);
    const same = looks.get(key);
    if (same) same.push(p);
    else looks.set(key, [p]);
  }
  // directions for what brings none, before the corners are counted: a sharp edge of an indexed mesh adds some
  for (const geometry of new Set(pieces.map((p) => p.mesh.geometry as THREE.BufferGeometry)))
    if (!goodNormals(geometry)) creaseNormals(geometry);
  const box = new THREE.Box3();
  const parts = [...looks.values()].map((of) => part(of, pictures, box));
  return {
    parts,
    pictures: [...pictures.keys()].map((bytes) => ({ name: names.get(bytes) ?? "a picture inside it", bytes })),
    bounds: { min: box.min.toArray(), max: box.max.toArray() },
  };
}

/** A colour at every corner (an OBJ may give one to some of them only: then none counts). */
const hasColors = (g: THREE.BufferGeometry) =>
  g.hasAttribute("color") && g.getAttribute("color").count === g.getAttribute("position").count;

function part(of: Piece[], pictures: Map<Blob, number>, box: THREE.Box3): ReadMesh["parts"][number] {
  const { texture, ...look } = of[0]!.look;
  // a piece's corners: all of its geometry's when it has an index, else only its own
  const span = (p: Piece): Range =>
    p.mesh.geometry.index ? { start: 0, count: p.mesh.geometry.getAttribute("position").count } : p;
  const corners = of.reduce((n, p) => n + span(p).count, 0);
  const vertices = new Float32Array(corners * 3);
  const normals = new Float32Array(corners * 3);
  const triangles = new Uint32Array(of.reduce((n, p) => n + p.count, 0));
  const colors = hasColors(of[0]!.mesh.geometry) ? new Float32Array(corners * 3) : undefined;
  const uvs = texture ? new Float32Array(corners * 2) : undefined;
  const at = new THREE.Vector3();
  const uv = new THREE.Vector2();
  const turn = new THREE.Matrix3();
  let corner = 0;
  let index = 0;
  for (const p of of) {
    const { mesh, matrix } = p;
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const { start, count } = span(p);
    const [normal, color] = [geometry.getAttribute("normal"), geometry.getAttribute("color")];
    if (matrix) turn.getNormalMatrix(matrix);
    for (let i = 0; i < count; i++) {
      const to = (corner + i) * 3;
      mesh.getVertexPosition(start + i, at); // where a skin's bones stand at rest, too
      if (matrix) at.applyMatrix4(matrix);
      if (!Number.isFinite(at.x + at.y + at.z)) throw new Error("a corner that is nowhere");
      box.expandByPoint(at);
      write(vertices, to, at);
      at.fromBufferAttribute(normal, start + i);
      write(normals, to, matrix ? at.applyNormalMatrix(turn) : at.normalize());
      if (colors) write(colors, to, at.fromBufferAttribute(color, start + i));
    }
    if (texture && uvs) {
      const places = geometry.getAttribute(texture.channel ? `uv${texture.channel}` : "uv");
      const own = p.look.texture!;
      own.updateMatrix();
      for (let i = 0; places && i < count; i++) {
        uv.fromBufferAttribute(places as THREE.BufferAttribute, start + i).applyMatrix3(own.matrix);
        uvs[(corner + i) * 2] = uv.x;
        uvs[(corner + i) * 2 + 1] = own.flipY ? 1 - uv.y : uv.y;
      }
    }
    // a mirrored piece is turned inside out: its corners go the other way round
    const [b, c] = matrix && matrix.determinant() < 0 ? [2, 1] : [1, 2];
    const list = geometry.index;
    for (let i = 0; i < p.count; i += 3)
      for (const k of [0, b, c]) {
        const v = list ? list.getX(p.start + i + k) : i + k;
        if (!(v < count)) throw new Error("a triangle with a corner that isn't there");
        triangles[index++] = corner + v;
      }
    corner += count;
  }
  return {
    vertices,
    triangles,
    normals,
    ...look,
    ...(colors?.every(Number.isFinite) ? { colors } : {}),
    ...(texture && uvs
      ? {
          texture: {
            picture: pictures.get(texture.image as unknown as Blob)!,
            uvs,
            wrap: [texture.wrapS, texture.wrapT] as [number, number],
          },
        }
      : {}),
  };
}

/** Vector3's own toArray takes a second longer over a million corners. */
const write = (list: Float32Array, at: number, { x, y, z }: THREE.Vector3) => {
  list[at] = x;
  list[at + 1] = y;
  list[at + 2] = z;
};

/** The file gives a direction at every corner, and none is empty (0 0 0 is drawn black). */
function goodNormals(g: THREE.BufferGeometry) {
  if (!g.hasAttribute("normal")) return false;
  const n = g.getAttribute("normal");
  if (n.count !== g.getAttribute("position").count) return false;
  for (let i = 0; i < n.count; i++)
    if (!(Math.abs(n.getX(i)) + Math.abs(n.getY(i)) + Math.abs(n.getZ(i)) > 0)) return false;
  return true;
}

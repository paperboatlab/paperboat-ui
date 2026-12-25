// What is looked at before three.js's loaders get a mesh file's bytes: how much the file says it holds, against what it
// has. The loaders trust those numbers: a few bytes can claim four billion triangles and take all the memory, and a
// text file that was cut off gives a mesh with a piece missing and no word about it. Nothing here reads a shape.
import { MESH_LIMITS, meshErrors } from "./types.ts";

const text = new TextDecoder("latin1");

/** How often a word stands in the bytes. */
function count(bytes: Uint8Array, word: string): number {
  const w = new TextEncoder().encode(word);
  let n = 0;
  for (let at = bytes.indexOf(w[0]!); at >= 0; at = bytes.indexOf(w[0]!, at + 1))
    if (w.every((c, i) => bytes[at + i] === c)) n++;
  return n;
}

/** A count within the limit, given back. One that is no number at all is a damaged file's. */
function few(name: string, triangles: number): number {
  if (!(triangles >= 0)) throw meshErrors.broken(name);
  if (triangles > MESH_LIMITS.triangles) throw meshErrors.triangles(name, triangles);
  return triangles;
}

/** STL, either kind: how many triangles it must give. */
export function checkStl(name: string, bytes: Uint8Array): number {
  // the test STLLoader makes: the size the binary form's count asks for, else "solid" near the start is the text form
  const said = bytes.length >= 84 ? new DataView(bytes.buffer, bytes.byteOffset).getUint32(80, true) : -1;
  if (bytes.length === 84 + said * 50) return few(name, said);
  if (/^.{0,4}solid/s.test(text.decode(bytes.subarray(0, 9)))) {
    if (!count(bytes, "endsolid")) throw meshErrors.broken(name);
    const facets = few(name, count(bytes, "endfacet"));
    if (count(bytes, "vertex") !== facets * 3) throw meshErrors.broken(name);
    return facets;
  }
  if (said < 0 || bytes.length < 84 + said * 50) throw meshErrors.broken(name);
  return few(name, said);
}

/** OBJ: the triangles its faces make, and the corners it lists. */
export function checkObj(name: string, bytes: Uint8Array) {
  const [NL, CR, SPACE, TAB, F, V, BACK] = [10, 13, 32, 9, 102, 118, 92];
  let triangles = 0;
  let corners = 0;
  for (let at = 0; at < bytes.length; at++) {
    while (bytes[at] === SPACE || bytes[at] === TAB) at++;
    const first = bytes[at];
    const face = first === F;
    if (first === V) corners++;
    let words = 0;
    let gap = false;
    // to the end of the line; a "\" before it joins the next one
    for (; at < bytes.length && !(bytes[at] === NL && bytes[at - 1] !== BACK); at++) {
      if (!face) continue;
      const c = bytes[at];
      const blank = c === SPACE || c === TAB || c === CR || c === NL || c === BACK;
      if (gap && !blank) words++;
      gap = blank;
    }
    if (words > 2) triangles += words - 2;
  }
  few(name, triangles);
  few(name, corners / 3);
}

const SIZES: Record<string, number> = {
  char: 1,
  int8: 1,
  uchar: 1,
  uint8: 1,
  short: 2,
  int16: 2,
  ushort: 2,
  uint16: 2,
  int: 4,
  int32: 4,
  uint: 4,
  uint32: 4,
  float: 4,
  float32: 4,
  double: 8,
  float64: 8,
};
type PlyProperty = { name: string; type: string; count?: string };
type PlyElement = { name: string; count: number; properties: PlyProperty[] };

/** PLY: that every corner and face it announces is there, and that none has more corners than PLYLoader takes (it
 *  leaves out a face of five or more and says nothing). How many faces there are. */
export function checkPly(name: string, bytes: Uint8Array): number {
  const start = text.decode(bytes.subarray(0, 1 << 16));
  const end = start.startsWith("ply\r\n") ? /[\r\n]end_header(\r\n|$)/ : /[\r\n]end_header([\r\n]|$)/;
  const at = /^ply[\r\n]/.test(start) ? end.exec(start) : null;
  const head = at && start.slice(0, at.index + at[0].length);
  if (!head) throw meshErrors.broken(name);
  const elements: PlyElement[] = [];
  let format = "";
  for (const line of head.split(/[\r\n]+/)) {
    const [word, a = "", b = "", c = "", d = ""] = line.trim().split(/\s+/);
    if (word === "format") format = a;
    if (word === "element") elements.push({ name: a, count: Number(b), properties: [] });
    if (word === "property")
      elements.at(-1)?.properties.push(a === "list" ? { name: d, type: c, count: b } : { name: b, type: a });
  }
  for (const e of elements) few(name, e.name === "vertex" ? e.count / 3 : e.count);

  // a walk over the elements: only how many corners a face has is read, the rest is stepped over
  const next = format === "ascii" ? words(name, bytes, head.length) : numbers(name, bytes, head.length, format);
  for (const e of elements)
    for (let i = 0; i < e.count; i++)
      for (const p of e.properties) {
        if (!p.count) next(p.type, 1, false);
        else {
          const n = next(p.count, 1, true);
          if (e.name === "face" && /^vertex_ind(ex|ices)$/.test(p.name) && n > 4) throw meshErrors.polygons(name);
          next(p.type, n, false);
        }
      }
  return elements.find((e) => e.name === "face")?.count ?? 0;
}

/** Steps over `n` values of a type and gives the last one, if it is asked for; fails where the file ends too early. */
type Next = (type: string, n: number, value: boolean) => number;

function numbers(name: string, bytes: Uint8Array, at: number, format: string): Next {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const little = format === "binary_little_endian";
  return (type, n, value) => {
    const size = SIZES[type] ?? Number.NaN;
    const from = at;
    at += size * n;
    if (!(at <= bytes.length)) throw meshErrors.broken(name);
    if (!value) return 0;
    if (size === 1) return view.getUint8(from);
    return size === 2 ? view.getUint16(from, little) : view.getUint32(from, little);
  };
}

function words(name: string, bytes: Uint8Array, at: number): Next {
  const blank = (c: number | undefined) => c === 32 || (c !== undefined && c >= 9 && c <= 13);
  return (_, n, value) => {
    let from = at;
    for (let i = 0; i < n; i++) {
      while (blank(bytes[at])) at++;
      from = at;
      while (at < bytes.length && !blank(bytes[at])) at++;
      if (from === at) throw meshErrors.broken(name);
    }
    return value ? Number.parseInt(text.decode(bytes.subarray(from, at)), 10) : 0;
  };
}

/** The parts of a glTF's JSON that are looked at here. Any of it may be missing or wrong: a mistake throws. */
export type Gltf = {
  scenes?: { nodes?: number[] }[];
  nodes?: {
    mesh?: number;
    children?: number[];
    extensions?: Record<string, { attributes?: Record<string, number> }>;
  }[];
  meshes?: { primitives: GltfPrimitive[] }[];
  accessors?: { count: number; bufferView?: number }[];
  bufferViews?: { byteLength: number }[];
  materials?: GltfMaterial[];
  textures?: { source?: number; extensions?: Record<string, { source?: number }> }[];
  images?: { uri?: string; name?: string }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  animations?: unknown;
};
type GltfPrimitive = {
  mode?: number;
  indices?: number;
  attributes: Record<string, number>;
  targets?: unknown;
  extensions?: Record<string, unknown>;
};
type GltfMaterial = {
  pbrMetallicRoughness?: { baseColorTexture?: { index: number } };
  [other: string]: unknown;
};

/** glTF: what it unfolds to. A few lines can place one large mesh a thousand times, or list one block of bytes again
 *  and again. */
export function checkGltf(name: string, json: Gltf) {
  const packed = new Set(json.extensionsRequired);
  for (const { primitives } of json.meshes ?? [])
    for (const p of primitives) if (p.extensions?.KHR_draco_mesh_compression) packed.add("KHR_draco_mesh_compression");
  for (const one of packed) {
    if (one === "KHR_draco_mesh_compression") throw meshErrors.packed(name, "Draco");
    if (/_meshopt_compression$/.test(one)) throw meshErrors.packed(name, "Meshopt");
  }

  const count = (accessor: number | undefined) => (accessor === undefined ? 0 : json.accessors![accessor]!.count);
  const made = (json.meshes ?? []).map(({ primitives }) =>
    primitives.reduce((sum, { mode = 4, indices, attributes }) => {
      const corners = count(indices ?? attributes.POSITION);
      return sum + (mode === 4 ? corners / 3 : mode > 4 ? corners : 0);
    }, 0),
  );
  let triangles = 0;
  for (const node of json.nodes ?? []) {
    if (node.mesh === undefined) continue;
    const often = Object.values(node.extensions?.EXT_mesh_gpu_instancing?.attributes ?? {})[0];
    triangles += made[node.mesh]! * (often === undefined ? 1 : count(often));
  }
  few(name, triangles);
  // numbers with no bytes behind them stand for zeros: they cost memory all the same
  few(name, sum(json.accessors?.filter((a) => a.bufferView === undefined).map((a) => a.count)) / 3);
  const bytes = sum(json.bufferViews?.map((v) => v.byteLength));
  if (!(bytes >= 0)) throw meshErrors.broken(name);
  if (bytes > MESH_LIMITS.bytes) throw meshErrors.bytes(name, bytes);

  // a node inside itself is waited for without end
  const open = new Set<number>();
  const done = new Set<number>();
  const walk = (i: number) => {
    if (done.has(i)) return;
    if (open.has(i)) throw meshErrors.broken(name);
    open.add(i);
    for (const child of json.nodes?.[i]?.children ?? []) walk(child);
    done.add(i);
  };
  for (const scene of json.scenes ?? []) for (const i of scene.nodes ?? []) walk(i);
}

const sum = (values: number[] = []) => values.reduce((a, b) => a + b, 0);

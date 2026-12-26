// Directions for a mesh that brings none. At a corner: the mean of the faces round it, by their area, as three.js's
// computeVertexNormals has it, but not across an edge sharper than 30 degrees, so that a box keeps its edges and a
// sphere stays round. Corners at the same place are one point, whether or not the mesh gives them one number.
// (three.js's toCreasedNormals is not this: it takes places 0.01 apart for one, and gives every triangle corners of
// its own.)
import * as THREE from "three";

const SHARP = Math.cos(Math.PI / 6);
/** Above this many triangles the directions are the plain ones: finding the sharp edges would be felt. */
export const CREASE_LIMIT = 500_000;

/**
 * Sets the geometry's normals. A vertex of an indexed geometry that a sharp edge runs through becomes two or more: the
 * new ones are added at the end of every attribute, and the index points at them. Returns the vertex each added one is
 * a copy of, so that what is set per vertex later (a field's colours) can follow.
 */
export function creaseNormals(geometry: THREE.BufferGeometry, limit = CREASE_LIMIT): Uint32Array {
  const position = geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
  const list = geometry.index;
  const corners = (list ?? position)?.count ?? 0;
  const faces = Math.floor(corners / 3);
  if (!position || !faces || faces > limit) {
    geometry.computeVertexNormals();
    return new Uint32Array(0);
  }
  const vertices = position.count;
  const xyz = new Float32Array(vertices * 3);
  let largest = 0;
  for (let i = 0; i < vertices; i++) {
    xyz[i * 3] = position.getX(i);
    xyz[i * 3 + 1] = position.getY(i);
    xyz[i * 3 + 2] = position.getZ(i);
    for (let k = i * 3; k < i * 3 + 3; k++)
      if (Number.isFinite(xyz[k]!)) largest = Math.max(largest, Math.abs(xyz[k]!));
  }
  // What is next to nothing beside the mesh's size is 0: sin(2π) is -2.4e-16, and a ball's seam must close. (-0 too.)
  for (let k = 0; k < xyz.length; k++) if (Math.abs(xyz[k]!) <= largest * 1e-7) xyz[k] = 0;
  // the vertex at each corner
  const vertex = new Uint32Array(faces * 3);
  if (list) vertex.set(list.array.subarray(0, faces * 3));
  else for (let c = 0; c < vertex.length; c++) vertex[c] = c;
  // a corner that isn't there is for whoever reads the file to say: a copy must not stand in for it
  if (vertex.some((v) => v >= vertices)) {
    geometry.computeVertexNormals();
    return new Uint32Array(0);
  }
  const place = places(xyz);

  // each face's direction, as long as twice its area, and its length (0: the face has none)
  const across = new Float64Array(faces * 3);
  const length = new Float64Array(faces);
  for (let f = 0; f < faces; f++) {
    const a = vertex[f * 3]! * 3;
    const b = vertex[f * 3 + 1]! * 3;
    const c = vertex[f * 3 + 2]! * 3;
    const ux = xyz[c]! - xyz[b]!;
    const uy = xyz[c + 1]! - xyz[b + 1]!;
    const uz = xyz[c + 2]! - xyz[b + 2]!;
    const vx = xyz[a]! - xyz[b]!;
    const vy = xyz[a + 1]! - xyz[b + 1]!;
    const vz = xyz[a + 2]! - xyz[b + 2]!;
    const x = uy * vz - uz * vy;
    const y = uz * vx - ux * vz;
    const z = ux * vy - uy * vx;
    across[f * 3] = x;
    across[f * 3 + 1] = y;
    across[f * 3 + 2] = z;
    length[f] = Math.sqrt(x * x + y * y + z * z);
  }

  // corners that share a direction: at both ends of an edge that two faces meet at without a sharp bend
  const same = new Uint32Array(faces * 3);
  for (let c = 0; c < same.length; c++) same[c] = c;
  const root = (c: number) => {
    while (same[c] !== c) c = same[c] = same[same[c]!]!;
    return c;
  };
  const join = (a: number, b: number) => {
    same[root(a)] = root(b);
  };
  const nextCorner = (c: number) => (c % 3 === 2 ? c - 2 : c + 1);
  // An edge is the corner it starts at, listed at the one of its two places that fewer corners share: the middle of a
  // fan of thousands of faces has no list to speak of.
  const shared = new Uint32Array(vertices);
  for (const v of vertex) shared[place[v]!]!++;
  const first = new Int32Array(vertices).fill(-1);
  const after = new Int32Array(faces * 3);
  for (let c = 0; c < faces * 3; c++) {
    const d = nextCorner(c);
    const p = place[vertex[c]!]!;
    const q = place[vertex[d]!]!;
    if (p === q) continue;
    const at = shared[p]! < shared[q]! || (shared[p] === shared[q] && p < q) ? p : q;
    const f = (c / 3) | 0;
    // no honest mesh has this many edges at a place: faces repeated thousands of times must not take for ever
    for (let e = first[at]!, seen = 0; e >= 0 && seen < 64; e = after[e]!, seen++) {
      const ep = place[vertex[e]!]!;
      if (ep + place[vertex[nextCorner(e)]!]! - at !== p + q - at) continue;
      const g = (e / 3) | 0;
      const dot =
        across[f * 3]! * across[g * 3]! +
        across[f * 3 + 1]! * across[g * 3 + 1]! +
        across[f * 3 + 2]! * across[g * 3 + 2]!;
      // a face of no area has no direction and takes no part: it would carry one face's across to another's
      if (!length[f] || !length[g] || dot < SHARP * length[f]! * length[g]!) continue;
      // two faces may name the edge from either end
      join(c, ep === p ? e : nextCorner(e));
      join(d, ep === p ? nextCorner(e) : e);
    }
    after[c] = first[at]!;
    first[at] = c;
  }

  const sum = new Float32Array(faces * 9);
  for (let c = 0; c < faces * 3; c++) {
    const r = root(c) * 3;
    const f = ((c / 3) | 0) * 3;
    sum[r] = sum[r]! + across[f]!;
    sum[r + 1] = sum[r + 1]! + across[f + 1]!;
    sum[r + 2] = sum[r + 2]! + across[f + 2]!;
  }

  // the vertex each corner is drawn with: its own, or a copy where the vertex has another direction already
  const mine = new Int32Array(vertices).fill(-1);
  // the copies made for a group: its first, and each one's next
  const copy = new Int32Array(faces * 3).fill(-1);
  const more: number[] = [];
  const from: number[] = [];
  const drawn = new Uint32Array(faces * 3);
  for (let c = 0; c < faces * 3; c++) {
    const v = vertex[c]!;
    const r = root(c);
    // a face of no area is nowhere to be seen: no corner is made for it
    if (!length[(c / 3) | 0]) {
      drawn[c] = v;
      continue;
    }
    if (mine[v] === -1) mine[v] = r;
    if (mine[v] === r) drawn[c] = v;
    else {
      let k = copy[r]!;
      while (k >= 0 && from[k] !== v) k = more[k]!;
      if (k < 0) {
        k = from.push(v) - 1;
        more.push(copy[r]!);
        copy[r] = k;
      }
      drawn[c] = vertices + k;
    }
  }

  for (let c = 0; c < faces * 3; c++) {
    if (same[c] !== c) continue;
    const r = c * 3;
    const x = sum[r]!;
    const y = sum[r + 1]!;
    const z = sum[r + 2]!;
    const l = Math.sqrt(x * x + y * y + z * z) || 1;
    sum[r] = x / l;
    sum[r + 1] = y / l;
    sum[r + 2] = z / l;
  }
  const total = vertices + from.length;
  const normals = new Float32Array(total * 3);
  for (let c = 0; c < faces * 3; c++) {
    if (!length[(c / 3) | 0]) continue;
    const r = root(c) * 3;
    const to = drawn[c]! * 3;
    normals[to] = sum[r]!;
    normals[to + 1] = sum[r + 1]!;
    normals[to + 2] = sum[r + 2]!;
  }
  if (from.length) {
    for (const [name, attribute] of Object.entries(geometry.attributes))
      if (name !== "normal") geometry.setAttribute(name, longer(attribute as THREE.BufferAttribute, from));
    const index = new Uint32Array(list!.count);
    for (let c = 0; c < index.length; c++) index[c] = c < drawn.length ? drawn[c]! : list!.getX(c);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
  }
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  return Uint32Array.from(from);
}

/** For each vertex, the first one at its place. */
function places(xyz: Float32Array) {
  const bits = new Uint32Array(xyz.buffer);
  const count = xyz.length / 3;
  const size = power(count * 2);
  const table = new Int32Array(size).fill(-1);
  const place = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const k = i * 3;
    // a hole in a plot (NaN) is nowhere: it is no other vertex's place, and thousands of them must not pile up here
    if (Number.isNaN(xyz[k]! + xyz[k + 1]! + xyz[k + 2]!)) {
      place[i] = i;
      continue;
    }
    let at =
      mix(Math.imul(bits[k]!, 73856093) ^ Math.imul(bits[k + 1]!, 19349663) ^ Math.imul(bits[k + 2]!, 83492791)) &
      (size - 1);
    for (;;) {
      const j = table[at]!;
      if (j < 0) {
        table[at] = i;
        place[i] = i;
        break;
      }
      if (xyz[j * 3] === xyz[k] && xyz[j * 3 + 1] === xyz[k + 1] && xyz[j * 3 + 2] === xyz[k + 2]) {
        place[i] = j;
        break;
      }
      at = (at + 1) & (size - 1);
    }
  }
  return place;
}

/** The power of two from `n` up. */
const power = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));
/** Spreads a number's bits over all of them (murmur3's last step). */
const mix = (h: number) => {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/** The attribute with a copy of each of `from`'s vertices at its end. */
function longer(a: THREE.BufferAttribute, from: number[]) {
  const Values = a.array.constructor as new (n: number) => THREE.TypedArray;
  const out = new THREE.BufferAttribute(new Values((a.count + from.length) * a.itemSize), a.itemSize, a.normalized);
  for (let i = 0; i < out.count; i++)
    for (let k = 0; k < a.itemSize; k++)
      out.setComponent(i, k, a.getComponent(i < a.count ? i : from[i - a.count]!, k));
  return out;
}

// Small mesh files of every kind the stage reads, made here and so ours to ship: the arm of a rotary pendulum, a flat
// bar with round ends, 120 × 24 × 6 mm, closed, its outline counter-clockwise seen from +z. The same shape in each, so a
// test can compare them. STL, OBJ and PLY are in millimetres, GLB and glTF in metres as their standard says.
// `node scripts/mesh-samples.ts <folder>` writes them out.
const ROUND = 13; // corners of each round end: odd, so one is at its very end
const [LENGTH, WIDTH, HIGH] = [120, 24, 6];

export const ARM = {
  bounds: { min: [-WIDTH / 2, -WIDTH / 2, 0], max: [LENGTH - WIDTH / 2, WIDTH / 2, HIGH] },
  triangles: 2 * (2 * ROUND - 2) + 4 * ROUND,
};

/** The outline: a half circle round (length − width, 0), then one round the origin. */
const outline = Array.from({ length: 2 * ROUND }, (_, i): [number, number] => {
  const far = i < ROUND;
  const a = Math.PI * ((i % ROUND) / (ROUND - 1) + (far ? -0.5 : 0.5));
  return [(far ? LENGTH - WIDTH : 0) + (WIDTH / 2) * Math.cos(a), (WIDTH / 2) * Math.sin(a)];
});
const n = outline.length;
/** Corners 0 to n − 1 below, n to 2n − 1 above. */
const corners = [0, HIGH].flatMap((z) => outline.map(([x, y]) => [x, y, z]));
/** The sides as faces of four corners, the ends as triangles. */
const faces = [
  ...outline.map((_, i) => [i, (i + 1) % n, ((i + 1) % n) + n, i + n]),
  ...Array.from({ length: n - 2 }, (_, i) => [0, i + 2, i + 1]),
  ...Array.from({ length: n - 2 }, (_, i) => [n, n + i + 1, n + i + 2]),
];
const triangles = faces.flatMap(([a, b, c, d]) =>
  d === undefined
    ? [[a, b, c]]
    : [
        [a, b, c],
        [a, c, d],
      ],
) as number[][];

/** The arm's volume in mm³: its outline's area times its height. */
export const ARM_VOLUME =
  (HIGH / 2) * outline.reduce((sum, [x, y], i) => sum + x * outline[(i + 1) % n]![1] - outline[(i + 1) % n]![0] * y, 0);

const text = (lines: string[]) => new TextEncoder().encode(`${lines.join("\n")}\n`);
const f = (v: number) => Number(v.toFixed(5));
const joined = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/** A binary STL of the triangles `corner(triangle, 0..2)` gives; no directions, as many programs write it. */
export function stl(
  count: number,
  corner: (triangle: number, k: number) => readonly number[],
): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(84 + count * 50);
  const view = new DataView(out.buffer);
  out.set(new TextEncoder().encode("a mesh file for tests"));
  view.setUint32(80, count, true);
  for (let t = 0; t < count; t++)
    for (let k = 0; k < 3; k++) corner(t, k).forEach((v, i) => view.setFloat32(96 + t * 50 + k * 12 + i * 4, v, true));
  return out;
}

const stlText = () =>
  text([
    "solid arm",
    ...triangles.flatMap((t) => [
      "  facet normal 0 0 0",
      "    outer loop",
      ...t.map((c) => `      vertex ${corners[c]!.map((v) => f(v).toExponential(5)).join(" ")}`),
      "    endloop",
      "  endfacet",
    ]),
    "endsolid arm",
  ]);

const plyHead = (format: string) => [
  "ply",
  `format ${format} 1.0`,
  "comment the arm of a rotary pendulum",
  `element vertex ${corners.length}`,
  "property float x",
  "property float y",
  "property float z",
  "property uchar red",
  "property uchar green",
  "property uchar blue",
  `element face ${faces.length}`,
  "property list uchar int vertex_indices",
  "end_header",
];
/** Blue below, orange above. */
const plyColor = (z: number) => (z ? [217, 72, 15] : [42, 111, 219]);
const plyText = () =>
  text([
    ...plyHead("ascii"),
    ...corners.map((c) => [...c.map(f), ...plyColor(c[2]!)].join(" ")),
    ...faces.map((c) => `${c.length} ${c.join(" ")}`),
  ]);
const ply = () =>
  joined(
    text(plyHead("binary_little_endian")),
    ...corners.map((c) => joined(bytes(new Float32Array(c)), new Uint8Array(plyColor(c[2]!)))),
    ...faces.map((c) => joined(new Uint8Array([c.length]), bytes(new Int32Array(c)))),
  );

/** Where a corner is in the picture: along the arm, and across it. */
const place = ([x, y]: number[]) => [(x! + WIDTH / 2) / LENGTH, (y! + WIDTH / 2) / WIDTH];
const obj = () =>
  text([
    "# the arm of a rotary pendulum",
    "mtllib arm.mtl",
    "o arm",
    ...corners.map((c) => `v ${c.map(f).join(" ")}`),
    ...corners.map((c) => `vt ${place(c).map(f).join(" ")}`),
    "usemtl side",
    ...faces.slice(0, n).map((c) => `f ${c.map((i) => i + 1).join(" ")}`),
    "usemtl wood",
    ...faces.slice(n).map((c) => `f ${c.map((i) => `${i + 1}/${i + 1}`).join(" ")}`),
  ]);
const mtl = () => text(["newmtl side", "Kd 0.165 0.435 0.859", "", "newmtl wood", "Kd 1 1 1", "map_Kd wood.png"]);

/** glTF's JSON, with metres in a node's scale; the picture and the numbers where `uri` says, or inside a GLB. */
function gltf(uri: { bin?: string; picture?: string }) {
  const flat = triangles.flat();
  const vertices = bytes(new Float32Array(flat.flatMap((c) => corners[c]!)));
  const uvs = bytes(new Float32Array(flat.flatMap((c) => place(corners[c]!))));
  const bin = joined(vertices, uvs, ...(uri.picture ? [] : [padded(wood())]));
  const count = flat.length;
  const json = {
    asset: { version: "2.0", generator: "test/fixtures/meshSamples.ts" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, scale: [0.001, 0.001, 0.001] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }],
    textures: [{ source: 0 }],
    images: [uri.picture ? { uri: uri.picture } : { bufferView: 2, mimeType: "image/png" }],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: "VEC3", ...ARM.bounds },
      { bufferView: 1, componentType: 5126, count, type: "VEC2" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: vertices.length },
      { buffer: 0, byteOffset: vertices.length, byteLength: uvs.length },
      ...(uri.picture ? [] : [{ buffer: 0, byteOffset: vertices.length + uvs.length, byteLength: wood().length }]),
    ],
    buffers: [{ byteLength: bin.length, ...(uri.bin ? { uri: uri.bin } : {}) }],
  };
  return { json, bin };
}
const padded = (b: Uint8Array, fill = 0) => joined(b, new Uint8Array((4 - (b.length % 4)) % 4).fill(fill));

/** A GLB of a glTF's JSON and its bytes. */
export function glb(json: object, bin: Uint8Array): Uint8Array<ArrayBuffer> {
  const head = padded(new TextEncoder().encode(JSON.stringify(json)), 32);
  const body = padded(bin);
  const u32 = (...v: number[]) => bytes(new Uint32Array(v));
  return joined(
    u32(0x46546c67, 2, 28 + head.length + body.length, head.length, 0x4e4f534a),
    head,
    u32(body.length, 0x004e4942),
    body,
  );
}

/** A PNG, its pixels as they are (deflate's stored block). */
export function png(width: number, height: number, pixel: (x: number, y: number) => number[]): Uint8Array<ArrayBuffer> {
  const rows = joined(
    ...Array.from({ length: height }, (_, y) =>
      joined(new Uint8Array(1), ...Array.from({ length: width }, (_, x) => new Uint8Array(pixel(x, y)))),
    ),
  );
  const big = (v: number) => new Uint8Array([v >>> 24, v >>> 16, v >>> 8, v]);
  let [a, b] = [1, 0];
  for (const v of rows) b = (b + (a = (a + v) % 65521)) % 65521;
  const stored = new Uint8Array([0x78, 1, 1, rows.length, rows.length >> 8, ~rows.length, ~rows.length >> 8]);
  const chunk = (kind: string, data: Uint8Array) => {
    const body = joined(new TextEncoder().encode(kind), data);
    let crc = -1;
    for (const v of body) {
      crc ^= v;
      for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    return joined(big(data.length), body, big(~crc));
  };
  return joined(
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", joined(big(width), big(height), new Uint8Array([8, 2, 0, 0, 0]))),
    chunk("IDAT", joined(stored, rows, big(b * 65536 + a))),
    chunk("IEND", new Uint8Array()),
  );
}
/** Stripes across the arm, its first row red: a picture upside down shows. */
const wood = () => png(8, 8, (x, y) => (y === 0 ? [220, 30, 30] : x % 2 ? [196, 148, 92] : [160, 112, 62]));

/** Every file by its name: a mesh file, or one that a mesh file names. */
export function meshSamples(): Record<string, Uint8Array<ArrayBuffer>> {
  const apart = gltf({ bin: "arm.bin", picture: "wood.png" });
  const inside = gltf({});
  return {
    "arm.stl": stl(triangles.length, (t, k) => corners[triangles[t]![k]!]!),
    "arm-text.stl": stlText(),
    "arm.ply": ply(),
    "arm-text.ply": plyText(),
    "arm.obj": obj(),
    "arm.mtl": mtl(),
    "wood.png": wood(),
    "arm.gltf": text([JSON.stringify(apart.json, null, 1)]),
    "arm.bin": apart.bin,
    "arm.glb": glb(inside.json, inside.bin),
  };
}

/** A ball with `rings` × 2 `rings` faces of four corners, hills all over it: a large file, as a binary STL. */
export function largeStl(rings: number, radius = 100): Uint8Array<ArrayBuffer> {
  const at = (i: number, j: number) => {
    const [a, b] = [(Math.PI * i) / rings, (Math.PI * j) / rings];
    const r = radius * (1 + 0.04 * Math.sin(9 * a) * Math.sin(8 * b));
    return [r * Math.sin(a) * Math.cos(b), r * Math.sin(a) * Math.sin(b), r * Math.cos(a)];
  };
  const steps = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 0],
    [1, 1],
    [0, 1],
  ] as const;
  return stl(rings * rings * 4, (t, k) => {
    const face = t >> 1;
    const [di, dj] = steps[(t & 1) * 3 + k]!;
    return at(Math.floor(face / (2 * rings)) + di, (face % (2 * rings)) + dj);
  });
}

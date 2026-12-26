// A mesh file's bytes as triangles (src/stage/mesh/readMesh.ts), as the worker reads them: the same arm in every kind,
// what a file says of its unit, its colours and pictures, the files it names, and files that are broken, cut off,
// empty, too large or made to do harm. The worker round it is tested in Chromium (meshFilesBrowser.test.ts).
import assert from "node:assert/strict";
import { before, test } from "node:test";
import * as THREE from "three";
import { besideMesh } from "../../src/stage/mesh/beside.ts";
import { besideName } from "../../src/stage/mesh/names.ts";
import { type Ask, type ReadMesh, readMesh } from "../../src/stage/mesh/readMesh.ts";
import { meshFiles } from "../../src/stage/mesh/meshFiles.ts";
import { checkMeshSize, MeshError, meshKind } from "../../src/stage/mesh/types.ts";
import { ARM, ARM_VOLUME, glb, meshSamples, stl } from "../fixtures/meshSamples.ts";

const files = meshSamples();
const text = (s: string) => new TextEncoder().encode(s);
const says = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
/** An app that has the sample files, and notes what it is asked for. */
const app = (asked: string[] = []): Ask => {
  return async (name) => {
    asked.push(name);
    return files[name] ? new Blob([files[name]]) : null;
  };
};
const nobody: Ask = async (name) => assert.fail(`asked for ${name}`);
const trouble = (promise: Promise<unknown>, kind: string, message: RegExp) =>
  assert.rejects(promise, (e) => {
    assert.ok(e instanceof MeshError, String(e));
    assert.equal(e.trouble, kind, e.message);
    assert.match(e.message, message);
    assert.match(e.message, /^[^\n]{10,120}\.$/, "one plain sentence");
    assert.doesNotMatch(e.message, /THREE|undefined|NaN|Error/);
    return true;
  });

before(() => {
  // the loaders say on the console what they find odd, line by line; the worker keeps it quiet too
  for (const say of ["log", "warn", "error"] as const) console[say] = () => {};
  Object.assign(globalThis, { self: globalThis }); // a worker's name for itself, which the glTF loader uses
});

/** The volume its triangles enclose: right only when all are there and all turn the same way. */
function volume({ parts }: ReadMesh) {
  let six = 0;
  for (const { vertices: v, triangles: t } of parts)
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i]! * 3, t[i + 1]! * 3, t[i + 2]! * 3];
      six +=
        v[a]! * (v[b + 1]! * v[c + 2]! - v[b + 2]! * v[c + 1]!) +
        v[a + 1]! * (v[b + 2]! * v[c]! - v[b]! * v[c + 2]!) +
        v[a + 2]! * (v[b]! * v[c + 1]! - v[b + 1]! * v[c]!);
    }
  return six / 6;
}
const near = (a: number, b: number, off = 1e-4) => assert.ok(Math.abs(a - b) <= off * Math.abs(b) + 1e-9, `${a}, ${b}`);

for (const name of ["arm.stl", "arm-text.stl", "arm.ply", "arm-text.ply", "arm.obj", "arm.glb", "arm.gltf"])
  test(`${name}: every triangle, facing out, in the file's own unit`, async () => {
    const mesh = await readMesh(name, files[name]!, app());
    const metres = /\.gl/.test(name);
    assert.equal(mesh.unit, metres ? "m" : null);
    assert.deepEqual(mesh.missing, []);
    assert.equal(
      mesh.parts.reduce((n, p) => n + p.triangles.length / 3, 0),
      ARM.triangles,
    );
    const scale = metres ? 1000 : 1; // the arm is given in millimetres
    [...mesh.bounds.min, ...mesh.bounds.max].forEach((v, i) =>
      near(v * scale, [...ARM.bounds.min, ...ARM.bounds.max][i]!),
    );
    near(volume(mesh) * scale ** 3, ARM_VOLUME);
    for (const p of mesh.parts) {
      assert.equal(p.normals.length, p.vertices.length);
      for (let i = 0; i < p.normals.length; i += 3) near(Math.hypot(...p.normals.subarray(i, i + 3)), 1);
    }
  });

test("colours and pictures: the file's own, a picture's first row at the top", async () => {
  // a colour at every corner: blue below, orange above
  const { parts } = await readMesh("arm.ply", files["arm.ply"]!, nobody);
  assert.equal(parts.length, 1);
  assert.equal(parts[0]!.color, undefined);
  const { vertices, colors } = parts[0]!;
  assert.equal(colors!.length, vertices.length);
  for (let i = 0; i < vertices.length; i += 3) assert.equal(colors![i]! > colors![i + 2]!, vertices[i + 2] === 6);

  // an OBJ's materials: a plain colour on the sides, a picture on the ends
  const asked: string[] = [];
  const arm = await readMesh("arm.obj", files["arm.obj"]!, app(asked));
  assert.deepEqual(asked, ["arm.mtl", "wood.png"]);
  assert.deepEqual(
    arm.parts.map((p) => [p.color, p.texture?.picture]),
    [
      ["#2a6fdb", undefined],
      ["#ffffff", 0],
    ],
  );
  assert.equal(arm.pictures[0]!.name, "wood.png");

  // and glTF's: the picture lies the same way up in both, though an OBJ counts it from below
  const inside = await readMesh("arm.glb", files["arm.glb"]!, nobody);
  assert.deepEqual(new Uint8Array(await inside.pictures[0]!.bytes.arrayBuffer()), files["wood.png"]);
  const across = ({ vertices, texture }: (typeof arm.parts)[number]) => {
    const i = vertices.indexOf(Math.max(...vertices.filter((_, i) => i % 3 === 1)));
    return texture!.uvs[((i - 1) / 3) * 2 + 1]!;
  };
  near(across(inside.parts[0]!), 1);
  near(across(arm.parts[1]!), 0);

  // none of its own: the stage's to choose
  const { color, colors: none, texture } = (await readMesh("arm.stl", files["arm.stl"]!, nobody)).parts[0]!;
  assert.deepEqual([color, none, texture], [undefined, undefined, undefined]);
});

test("a file beside the mesh that the app doesn't bring: drawn without its look, not without its shape", async () => {
  const no: Ask = async () => null;
  const plain = await readMesh("arm.obj", files["arm.obj"]!, no);
  assert.deepEqual(plain.missing, ["arm.mtl"]);
  assert.equal(plain.parts.length, 1);
  assert.equal(plain.parts[0]!.color, undefined);
  const bare = await readMesh("parts/arm.gltf", files["arm.gltf"]!, async (name) =>
    name === "parts/arm.bin" ? new Blob([files["arm.bin"]!]) : null,
  );
  assert.deepEqual(bare.missing, ["parts/wood.png"]);
  assert.equal(bare.parts[0]!.texture, undefined);
  await trouble(
    readMesh("parts/arm.gltf", files["arm.gltf"]!, no),
    "needs",
    /^arm\.gltf needs arm\.bin, which isn't there\.$/,
  );
});

test("what a mesh file names is asked for by a name in the app's own folder, or not at all", async () => {
  for (const [of, beside, name] of [
    ["arm.gltf", "arm.bin", "arm.bin"],
    ["parts/arm.gltf", "./arm.bin", "parts/arm.bin"],
    ["parts/arm.gltf", "../pictures/wood.png", "pictures/wood.png"],
    ["parts/arm.obj", "pictures\\wood grain.png", "parts/pictures/wood grain.png"],
    ["/home/lab/arm.obj", "../wood.png", "/home/wood.png"],
    ["arm.obj", "../wood.png", null],
    ["parts/arm.obj", "../../wood.png", null],
    ["/arm.obj", "../wood.png", null],
    ["arm.obj", "/etc/passwd", null],
    ["arm.obj", "\\\\server\\share\\wood.png", null],
    ["arm.obj", "C:\\wood.png", null],
    ["arm.obj", "https://example.org/wood.png", null],
    ["arm.obj", "//example.org/wood.png", null],
    ["arm.obj", "file:///etc/passwd", null],
    ["arm.obj", "%2e%2e/wood.png", null],
    ["arm.obj", "wood\0.png", null],
    ["arm.obj", " ", null],
    ["arm.obj", "a/..", null],
  ] as const)
    assert.equal(besideName(of, beside), name, `${of} names ${beside}`);

  // each way a file can name another: refused before the app hears of it, and nothing is loaded in its place
  const real = globalThis.fetch;
  const loaded: string[] = [];
  globalThis.fetch = (what, how) => {
    if (!/^(data|blob):/.test(String(what))) loaded.push(String(what));
    return real(what, how);
  };
  try {
    for (const away of ["https://example.org/x", "file:///etc/passwd", "../../x", "/x", "%2e%2e%2f%2e%2e%2fx"]) {
      const gltf = text(says(files["arm.gltf"]!).replace("wood.png", away));
      const read = await readMesh("arm.gltf", gltf, async (n) => (n === "arm.bin" ? app()(n) : nobody(n)));
      assert.equal(read.missing.length, 1);
      assert.equal(read.parts[0]!.texture, undefined);
      const needy = text(says(files["arm.gltf"]!).replace("arm.bin", away));
      await trouble(
        readMesh("arm.gltf", needy, async (n) => (n === "wood.png" ? null : nobody(n))),
        "needs",
        /^arm\.gltf needs /,
      );
      const library = text(says(files["arm.obj"]!).replace("arm.mtl", away));
      assert.deepEqual((await readMesh("arm.obj", library, nobody)).missing, [away]);
      const picture = text(says(files["arm.mtl"]!).replace("wood.png", away));
      const obj = await readMesh("arm.obj", files["arm.obj"]!, async (n) =>
        n === "arm.mtl" ? new Blob([picture]) : nobody(n),
      );
      assert.deepEqual(obj.missing, [away]);
    }
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(loaded, []);
});

test("besideMesh: the files the reader asks for, by the same names", async () => {
  const kinds = ["arm.stl", "arm.ply", "arm.obj", "arm.glb", "arm.gltf"];
  const beside = (name: string, all: Record<string, Uint8Array>) => besideMesh(name, (n) => all[n] ?? null);
  for (const name of kinds) {
    const asked: string[] = [];
    await readMesh(name, files[name]!, app(asked));
    assert.deepEqual(beside(name, files).sort(), asked.sort(), name);
    if (/\.gl/.test(name)) assert.deepEqual(beside(name, { [name]: files[name]!.slice(0, 60) }), [], "cut off");
    assert.deepEqual(beside(name, {}), [], `${name}, gone`);
  }
  assert.deepEqual(beside("arm.obj", files), ["arm.mtl", "wood.png"]);
  assert.deepEqual(beside("arm.gltf", files).sort(), ["arm.bin", "wood.png"]);

  // a folder, an option before a picture's name, a name with spaces and one that is asked for by nobody
  const parts = {
    "robot/arm.obj": text("  mtllib looks/my arm.mtl\nmtllib gone.mtl\nmtllib ../../etc/passwd\n"),
    "robot/looks/my arm.mtl": text("newmtl a\nMap_Kd -s 2 2 1 -bm 1 ../oak wood.png\nmap_Bump bumps.png\n"),
    "robot/arm.gltf": text(
      JSON.stringify({
        buffers: [{ uri: "my%20arm.bin" }, { uri: "data:application/octet-stream;base64,AAAA" }],
        images: [{ uri: "bumps.png" }, { uri: "https://example.org/x.png" }, { uri: "a.webp" }, { uri: "a.png" }],
        textures: [{ source: 0 }, { source: 1 }, { source: 3, extensions: { EXT_texture_webp: { source: 2 } } }],
        materials: [
          { normalTexture: { index: 0 }, pbrMetallicRoughness: { baseColorTexture: { index: 1 } } },
          { pbrMetallicRoughness: { baseColorTexture: { index: 2 } } },
        ],
      }),
    ),
  };
  assert.deepEqual(beside("robot/arm.obj", parts), ["robot/looks/my arm.mtl", "robot/oak wood.png", "robot/gone.mtl"]);
  assert.deepEqual(beside("robot/arm.gltf", parts), ["robot/my arm.bin", "robot/a.png", "robot/a.webp"]);
});

test("a broken, cut off or empty file, or one of another kind: a sentence, whatever the damage", async () => {
  await trouble(
    readMesh("arm.step", text("ISO-10303-21;"), nobody),
    "kind",
    /^arm\.step isn't a 3D file of a kind shown/,
  );
  assert.equal(meshKind("Parts/ARM.STL"), "stl");
  for (const name of ["arm.stl", "arm-text.stl", "arm.ply", "arm-text.ply", "arm.obj", "arm.glb", "arm.gltf"]) {
    await trouble(readMesh(name, new Uint8Array(), nobody), "empty", / is empty\.$/);
    const bytes = files[name]!;
    // cut off at many places. An OBJ has no end of its own: cut between two lines it is a smaller OBJ
    for (let cut = 1; cut < 40; cut++) {
      const some = bytes.slice(0, Math.floor((bytes.length * cut) / 40));
      if (name === "arm.obj") await readMesh(name, some, app()).catch((e) => assert.ok(e instanceof MeshError));
      else await trouble(readMesh(name, some, app()), "broken", / is damaged or cut off\.$/);
    }
    // bytes changed at random, always the same ones: a mesh or a sentence, never another failure
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 80; i++) {
      const bad = bytes.slice();
      for (let k = 0; k < 4; k++) bad[random(i % 2 ? bad.length : Math.min(400, bad.length))] = random(256);
      await readMesh(name, bad, app()).catch((e) => assert.ok(e instanceof MeshError, `${name}: ${e}`));
    }
    // noise with the right name
    await assert.rejects(
      readMesh(
        name,
        bytes.map(() => random(256)),
        nobody,
      ),
      MeshError,
    );
  }
  await trouble(readMesh("arm.obj", text("v 0 0 0\nv 1 0 0\nf 1 2 9\n"), nobody), "broken", /damaged/);
  await trouble(
    readMesh(
      "arm.stl",
      stl(1, (_, k) => [k, Number.NaN, 0]),
      nobody,
    ),
    "broken",
    /damaged/,
  );
});

test("points or lines alone, and forms three.js can't read whole: said, not drawn wrong", async () => {
  await trouble(
    readMesh("a.obj", text("v 0 0 0\nv 1 0 0\nl 1 2\n"), nobody),
    "bare",
    /^a\.obj has no triangles to show\.$/,
  );
  const points = says(files["arm-text.ply"]!)
    .replace(/element face[\s\S]*?end_header/, "end_header")
    .split("\n")
    .slice(0, 11 + 52);
  await trouble(readMesh("a.ply", text(points.join("\n")), nobody), "bare", /no triangles/);
  // PLYLoader leaves out a face of five corners and says nothing: the arm's ends, as one face each
  const ends = says(files["arm-text.ply"]!)
    .replace(/element face \d+/, "element face 1")
    .replace(/(end_header\n(?:.*\n){52})[\s\S]*/, "$15 0 1 2 3 4\n");
  await trouble(readMesh("a.ply", text(ends), nobody), "form", /more than four corners: save it as triangles/);
  const { json, bin } = parts(files["arm.glb"]!);
  const packed = (extension: string) =>
    glb({ ...json, extensionsUsed: [extension], extensionsRequired: [extension] }, bin);
  await trouble(readMesh("a.glb", packed("KHR_draco_mesh_compression"), nobody), "form", /compressed with Draco/);
  await trouble(readMesh("a.glb", packed("EXT_meshopt_compression"), nobody), "form", /compressed with Meshopt/);
});

test("a few bytes that claim gigabytes, and a mesh too large to draw: refused before anything is made", async () => {
  const large = /^a\.\w+ is too large to show: [\d,.]+ million triangles, and the limit is 3 million\.$/;
  const cut = files["arm.stl"]!.slice();
  new DataView(cut.buffer).setUint32(80, 4_000_000_000, true);
  await trouble(readMesh("a.stl", cut, nobody), "broken", /damaged/);
  const ply = says(files["arm-text.ply"]!);
  await trouble(
    readMesh("a.ply", text(ply.replace(/element face \d+/, "element face 4000000000")), nobody),
    "large",
    large,
  );
  // an element of no size at all, four billion times
  const none = ply.replace("element vertex", "element nothing 4000000000\nelement vertex");
  await trouble(readMesh("a.ply", text(none), nobody), "large", large);
  // one face with four million corners
  const fan = `v 0 0 0\nv 1 0 0\nv 0 1 0\nf${" 1 2 3".repeat(1_400_000)}\n`;
  await trouble(readMesh("a.obj", text(fan), nobody), "large", large);

  const { json, bin } = parts(files["arm.glb"]!);
  const made = (change: (j: any) => void) => {
    const j = structuredClone(json);
    change(j);
    return readMesh("a.glb", glb(j, bin), nobody);
  };
  // the same mesh again and again, zeros that aren't in the file, one block of bytes listed a million times
  await trouble(
    made((j) => (j.nodes = Array.from({ length: 50_000 }, () => j.nodes[0]))),
    "large",
    large,
  );
  await trouble(
    made((j) => delete j.accessors[0].bufferView && (j.accessors[0].count = 2 ** 31)),
    "large",
    large,
  );
  await trouble(
    made((j) => j.bufferViews.push(...Array(100_000).fill(j.bufferViews[0]))),
    "large",
    /^a\.glb is too large to show: [\d,]+ MB, and the limit is 200 MB\.$/,
  );
  // a node inside itself
  await trouble(
    made((j) => (j.nodes[0].children = [0])),
    "broken",
    /damaged/,
  );
});

/** A ball of 20 × 20 as a mesh file has it: places and triangles, no directions. */
function ball() {
  const g = new THREE.SphereGeometry(1, 20, 20);
  const [p, list] = [g.getAttribute("position"), g.index!];
  const v = Array.from({ length: p.count }, (_, i) => `v ${p.getX(i)} ${p.getY(i)} ${p.getZ(i)}`);
  const f = [];
  for (let c = 0; c < list.count; c += 3) f.push(`f ${[0, 1, 2].map((k) => list.getX(c + k) + 1).join(" ")}`);
  return { v, f };
}
/** How far the corners' directions turn from the way out of the middle, at most, in degrees. */
function fromRadial({ parts }: ReadMesh) {
  const at = new THREE.Vector3();
  let most = 0;
  for (const { vertices, normals } of parts)
    for (let i = 0; i < normals.length; i += 3)
      most = Math.max(most, at.fromArray(vertices, i).angleTo(new THREE.Vector3().fromArray(normals, i)));
  return (most * 180) / Math.PI;
}

test("an OBJ with no directions: round where it is round, sharp at an edge, flat where it says s off", async () => {
  const { v, f } = ball();
  const round = await readMesh("ball.obj", text([...v, ...f].join("\n")), nobody);
  assert.ok(fromRadial(round) < 5, String(fromRadial(round)));
  const off = await readMesh("ball.obj", text([...v, "s off", ...f].join("\n")), nobody);
  assert.ok(fromRadial(off) > 8, "each face its own direction");
  // two materials of one mesh share its corners: no seam between them
  const half = f.length / 2;
  const two = await readMesh(
    "ball.obj",
    text([...v, "usemtl a", ...f.slice(0, half), "usemtl b", ...f.slice(half)].join("\n")),
    nobody,
  );
  assert.ok(fromRadial(two) < 5);
  // a box's faces: each corner points its face's way
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `v ${(i >> 2) & 1} ${(i >> 1) & 1} ${i & 1}`);
  const faces = ["1 2 4 3", "5 7 8 6", "1 5 6 2", "3 4 8 7", "1 3 7 5", "2 6 8 4"].map((q) => `f ${q}`);
  const box = await readMesh("box.obj", text([...corners, ...faces].join("\n")), nobody);
  const { normals } = box.parts[0]!;
  for (let i = 0; i < normals.length; i += 3)
    assert.equal(Math.max(...normals.subarray(i, i + 3).map(Math.abs)), 1, "along one axis");
});

test("a PLY with shared corners: a box keeps its edges, and its corners' colours", async () => {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `${(i >> 2) & 1} ${(i >> 1) & 1} ${i & 1} ${i * 30} 0 0`);
  const faces = ["0 1 3 2", "4 6 7 5", "0 4 5 1", "2 3 7 6", "0 2 6 4", "1 5 7 3"].map((q) => `4 ${q}`);
  const head = `ply
format ascii 1.0
element vertex 8
property float x
property float y
property float z
property uchar red
property uchar green
property uchar blue
element face 6
property list uchar int vertex_indices
end_header`;
  const { parts } = await readMesh("box.ply", text([head, ...corners, ...faces, ""].join("\n")), nobody);
  const { vertices, normals, colors } = parts[0]!;
  assert.equal(vertices.length / 3, 24, "three corners at each place");
  for (let i = 0; i < normals.length; i += 3)
    assert.equal(Math.max(...normals.subarray(i, i + 3).map(Math.abs)), 1, "along one axis");
  const red = new Map<string, number>();
  for (let i = 0; i < vertices.length; i += 3) {
    const place = vertices.subarray(i, i + 3).join();
    assert.equal(colors![i], red.get(place) ?? colors![i], "one place, one colour");
    red.set(place, colors![i]!);
  }
  assert.equal(new Set(red.values()).size, 8);
});

test("glTF: nodes in nodes, mirrored and repeated, skins and faces with no directions of their own", async () => {
  const { json, bin } = parts(files["arm.glb"]!);
  const j = structuredClone(json);
  j.nodes = [
    { children: [1, 2], scale: [0.001, 0.001, 0.001] },
    { mesh: 0 },
    { mesh: 0, scale: [-1, 1, 1], translation: [0, 0, 100] },
  ];
  const mesh = await readMesh("a.glb", glb(j, bin), nobody);
  assert.equal(mesh.parts.length, 1, "one look, one part: a file of a thousand pieces draws at once");
  near(volume(mesh) * 1e9, 2 * ARM_VOLUME);
  near(mesh.bounds.max[2], 0.106);
  near(mesh.bounds.min[0], -0.108);
  // flat faces: every triangle's corners point its way
  const { normals } = mesh.parts[0]!;
  for (let i = 0; i < normals.length; i += 9) assert.deepEqual(normals.slice(i, i + 3), normals.slice(i + 3, i + 6));
});

/** A GLB's JSON and its bytes. */
function parts(bytes: Uint8Array<ArrayBuffer>): { json: any; bin: Uint8Array } {
  const head = new DataView(bytes.buffer).getUint32(12, true);
  return { json: JSON.parse(says(bytes.subarray(20, 20 + head))), bin: bytes.slice(28 + head) };
}

test("an app that refuses a large file before it brings it: the kit's sentence, not its own wrapping", async () => {
  const files = meshFiles({
    bring: (name) => {
      checkMeshSize(name, 250e6);
      return null;
    },
  });
  await trouble(
    files.read("parts/arm.stl"),
    "large",
    /^arm\.stl is too large to show: 250 MB, and the limit is 200 MB\.$/,
  );
});

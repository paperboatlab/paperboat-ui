// The directions given to a mesh that brings none (src/stage/crease.ts): round where it is round, sharp where an edge
// turns by more than 30 degrees.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { creaseNormals } from "../../src/stage/crease.ts";
import { meshGeometry, paintField } from "../../src/stage/meshes.ts";
import { buildPlotObject } from "../../src/stage/scene/plotLayers.ts";
import type { ScenePlotLayer } from "../../src/stage/scene/types.ts";
import type { Entity } from "../../src/stage/types.ts";

/** A box's eight corners, each named once by the faces round it, as a mesh file or a figure gives it. */
const box = (s = 1) => ({
  vertices: [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [(i >> 2) & 1, (i >> 1) & 1, i & 1].map((v) => v * s)),
  indices: [
    [0, 1, 3, 2],
    [4, 6, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 5, 7, 3],
  ].flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]),
});
const geometry = (vertices: ArrayLike<number>, indices?: ArrayLike<number>) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(vertices), 3));
  if (indices) g.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  return g;
};
const at = (g: THREE.BufferGeometry, name: string, i: number) =>
  new THREE.Vector3().fromBufferAttribute(g.getAttribute(name) as THREE.BufferAttribute, i);
/** Each triangle's corners, with the face's own direction. */
function* corners(g: THREE.BufferGeometry) {
  const list = g.index ?? g.getAttribute("position");
  const vertex = (c: number) => g.index?.getX(c) ?? c;
  for (let c = 0; c < list.count; c += 3) {
    const [a, b, d] = [0, 1, 2].map((k) => at(g, "position", vertex(c + k)));
    const face = b!.clone().sub(a!).cross(d!.clone().sub(a!)).normalize();
    for (let k = 0; k < 3; k++) yield { face, vertex: vertex(c + k) };
  }
}
const degrees = (a: THREE.Vector3, b: THREE.Vector3) => (a.angleTo(b) * 180) / Math.PI;
/** Every corner points its face's way: flat faces, sharp edges. */
const flat = (g: THREE.BufferGeometry) => {
  for (const { face, vertex } of corners(g)) assert.ok(degrees(face, at(g, "normal", vertex)) < 0.1);
};

test("a box keeps its edges: a corner its faces share becomes three, each with its face's direction", () => {
  const { vertices, indices } = box();
  const g = geometry(vertices, indices);
  const copies = creaseNormals(g);
  assert.equal(copies.length, 16);
  assert.equal(g.getAttribute("position").count, 24);
  assert.equal(g.getAttribute("normal").count, 24);
  for (const [k, v] of copies.entries()) assert.deepEqual(at(g, "position", 8 + k), at(g, "position", v));
  flat(g);
});

test("a sphere and a cylinder stay round, with no corner added; the cylinder's rims stay sharp", () => {
  const sphere = new THREE.SphereGeometry(1, 20, 20);
  const count = sphere.getAttribute("position").count;
  sphere.deleteAttribute("normal");
  assert.equal(creaseNormals(sphere).length, 0);
  assert.equal(sphere.getAttribute("position").count, count);
  // outwards at every corner, the seam's and the poles' too
  for (const { vertex } of corners(sphere))
    assert.ok(degrees(at(sphere, "position", vertex), at(sphere, "normal", vertex)) < 5);

  const cylinder = new THREE.CylinderGeometry(1, 1, 2, 24);
  creaseNormals(cylinder);
  for (const { face, vertex } of corners(cylinder)) {
    const n = at(cylinder, "normal", vertex);
    if (Math.abs(face.y) > 0.99) assert.ok(Math.abs(n.y) > 0.999, "a lid is flat");
    // by area, as three.js weighs it: a few degrees off the radius where one side of a corner has two triangles
    else assert.ok(Math.abs(n.y) < 0.001 && degrees(n, at(cylinder, "position", vertex).setY(0)) < 6, "the side");
  }
});

test("a part a millimetre across, in metres, is shaped like a large one", () => {
  // corners 0.01 apart are one to three.js's toCreasedNormals: all of these would be
  const small = new THREE.SphereGeometry(0.001, 20, 20);
  assert.equal(creaseNormals(small).length, 0);
  for (const { vertex } of corners(small))
    assert.ok(degrees(at(small, "position", vertex), at(small, "normal", vertex)) < 5);
  const { vertices, indices } = box(0.001);
  const g = geometry(vertices, indices);
  creaseNormals(g);
  flat(g);
});

test("a mesh with corners of its own for every triangle is one surface by the places of its corners", () => {
  const round = new THREE.SphereGeometry(1, 20, 20).toNonIndexed();
  creaseNormals(round);
  assert.equal(round.index, null);
  for (const { vertex } of corners(round))
    assert.ok(degrees(at(round, "position", vertex), at(round, "normal", vertex)) < 5);
  const sharp = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  creaseNormals(sharp);
  flat(sharp);
});

test("holes in a plot and faces of no area: no direction comes from them, and thousands of holes take no time", () => {
  const nx = 300;
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j < nx; j++)
    for (let i = 0; i < nx; i++) vertices.push(...(i < nx / 2 ? [i, j, 0] : [Number.NaN, Number.NaN, Number.NaN]));
  for (let j = 0; j < nx - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      indices.push(a, a + 1, a + nx, a + 1, a + nx + 1, a + nx);
    }
  indices.push(0, 0, 1); // no area
  const g = geometry(vertices, indices);
  const started = performance.now();
  assert.equal(creaseNormals(g).length, 0);
  assert.ok(performance.now() - started < 5000);
  for (let j = 0; j < nx; j++)
    for (let i = 0; i < nx / 2 - 1; i++) assert.deepEqual(at(g, "normal", j * nx + i).toArray(), [0, 0, 1]);
});

test("past the limit the directions are the plain ones", () => {
  const { vertices, indices } = box();
  const g = geometry(vertices, indices);
  assert.equal(creaseNormals(g, 11).length, 0);
  assert.equal(g.getAttribute("position").count, 8);
  assert.ok(g.getAttribute("normal"));
});

test("a field's colours follow a mesh's corners, when it is made and when the values change", () => {
  const { vertices, indices } = box();
  const entity: Entity = {
    id: "m",
    shape: "mesh",
    pos: [0, 0, 0],
    vertices,
    indices,
    values: [0, 1, 2, 3, 4, 5, 6, 7],
  };
  const g = meshGeometry(entity);
  const copies = g.userData.copies as Uint32Array;
  const follows = () => {
    assert.equal(g.getAttribute("color").count, g.getAttribute("position").count);
    for (const [k, v] of copies.entries()) assert.deepEqual(at(g, "color", 8 + k), at(g, "color", v));
  };
  follows();
  const before = at(g, "color", 0);
  paintField(g, { ...entity, values: [7, 6, 5, 4, 3, 2, 1, 0] });
  assert.notDeepEqual(at(g, "color", 0), before);
  follows();
});

test("a figure's mesh: sharp edges stay sharp, and its colours stay with their places", () => {
  const { vertices, indices } = box();
  const mesh = buildPlotObject(
    {
      kind: "mesh",
      positions: new Float32Array(vertices),
      indices: new Uint32Array(indices),
      values: new Float32Array([0, 1, 2, 3, 4, 5, 6, 7]),
    } as ScenePlotLayer,
    null,
  ) as THREE.Mesh;
  flat(mesh.geometry);
  const [position, color] = ["position", "color"].map((name) => mesh.geometry.getAttribute(name)!);
  assert.equal(color!.count, position!.count);
  const of = new Map<string, string>();
  for (let i = 0; i < position!.count; i++) {
    const place = at(mesh.geometry, "position", i).toArray().join();
    const c = at(mesh.geometry, "color", i).toArray().join();
    assert.equal(c, of.get(place) ?? c, "one place, one colour");
    of.set(place, c);
  }
  assert.equal(new Set(of.values()).size, 8);
});

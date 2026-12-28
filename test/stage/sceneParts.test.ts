// SceneView's parts that need no browser: what counts as a click, what a ray picks (an entity, a plot layer's point),
// the pick dot's size, and the camera: fitted to points, its report, and keeping it across a rebuild.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { cameraReporter, fitCamera, keepCamera, type Rig, restoreCamera } from "../../src/stage/scene/camera.ts";
import { entityAt, isClick, pickDotMesh, pickDotScale, plotPointAt } from "../../src/stage/scene/picking.ts";
import type { SceneCameraState } from "../../src/stage/scene/types.ts";
import type { Vec3 } from "../../src/stage/types.ts";

/** A ray from z = 10 down the z axis, through (x, y). */
const rayAt = (x: number, y: number) => new THREE.Raycaster(new THREE.Vector3(x, y, 10), new THREE.Vector3(0, 0, -1));

const box = (z: number) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  mesh.position.z = z;
  mesh.updateMatrixWorld();
  return mesh;
};

test("a press and release within 4 px is a click; further is a drag", () => {
  assert.equal(isClick({ x: 10, y: 10 }, { x: 10, y: 10 }), true);
  assert.equal(isClick({ x: 10, y: 10 }, { x: 13, y: 12 }), true);
  assert.equal(isClick({ x: 10, y: 10 }, { x: 15, y: 10 }), false);
});

test("entityAt: the nearest entity on the ray, through its children; null on nothing", () => {
  const near = box(2);
  near.userData.entityId = "near";
  const far = box(-2);
  far.userData.entityId = "far";
  // a mesh's wire edges are a child: a hit on them is a hit on the entity
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(far.geometry), new THREE.LineBasicMaterial());
  far.add(edges);
  far.updateMatrixWorld(true);
  assert.equal(entityAt(rayAt(0, 0), [near, far]), "near");
  assert.equal(entityAt(rayAt(0, 0), [far]), "far");
  assert.equal(entityAt(rayAt(5, 5), [near, far]), null);
  assert.equal(entityAt(rayAt(0, 0), []), null);
});

test("plotPointAt: the nearest pickable layer's point and id; not a surface's wire, not an unpickable layer", () => {
  const group = new THREE.Group();
  const front = box(2);
  front.userData.plotId = "front";
  front.userData.pickable = false;
  const back = box(0);
  back.userData.plotId = "back";
  back.add(new THREE.LineSegments(new THREE.WireframeGeometry(back.geometry), new THREE.LineBasicMaterial()));
  group.add(front, back);
  group.updateMatrixWorld(true);
  const hit = plotPointAt(rayAt(0, 0), group);
  assert.equal(hit?.layerId, "back");
  assert.ok(Math.abs(hit!.point.z - 0.5) < 1e-9, "on the back box's front face");
  assert.equal(plotPointAt(rayAt(5, 5), group), null);
});

test("the pick dot: shown where it is given, hidden without; a steady size on screen", () => {
  const dot = pickDotMesh([1, 2, 3]);
  assert.equal(dot.visible, true);
  assert.deepEqual(dot.position.toArray(), [1, 2, 3]);
  assert.equal(pickDotMesh(null).visible, false);
  assert.equal(pickDotMesh(undefined).visible, false);
  const target = new THREE.Vector3();
  const persp = new THREE.PerspectiveCamera();
  persp.position.set(0, 0, 3.8);
  assert.equal(pickDotScale(persp, target), 1);
  persp.position.set(0, 0, 100);
  assert.equal(pickDotScale(persp, target), 2.5, "capped far away");
  const ortho = new THREE.OrthographicCamera();
  ortho.zoom = 2;
  assert.equal(pickDotScale(ortho, target), 0.5);
  ortho.zoom = 0.01;
  assert.equal(pickDotScale(ortho, target), 2.5, "capped zoomed out");
});

/** A rig with a stand-in for the orbit controls (only target and update are used here). */
function fakeRig(): Rig {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 0, 5);
  const controls = { target: new THREE.Vector3(), update: () => false } as unknown as OrbitControls;
  return { camera, controls, fit: () => {}, switchProjection: null };
}

test("cameraReporter: reports the eye and target when they move, not when they stay; nothing without a listener", () => {
  const rig = fakeRig();
  const seen: SceneCameraState[] = [];
  let listening = true;
  const emit = cameraReporter(rig, () => (listening ? (c) => seen.push(c) : undefined));
  emit();
  assert.equal(seen.length, 0, "not moved since the rig was made");
  rig.camera.position.x = 1;
  emit();
  emit();
  assert.deepEqual(seen, [{ eye: [1, 0, 5], target: [0, 0, 0] }]);
  rig.controls.target.y = 2;
  emit();
  assert.deepEqual(seen.at(-1), { eye: [1, 0, 5], target: [0, 2, 0] });
  listening = false;
  rig.camera.position.x = 3;
  emit();
  assert.equal(seen.length, 2);
});

test("keepCamera and restoreCamera: a new rig takes the eye, target and zoom of the old one", () => {
  const old = fakeRig();
  old.camera.position.set(1, 2, 3);
  old.controls.target.set(0, 1, 0);
  old.camera.zoom = 1.5;
  const kept = keepCamera(old);
  old.camera.position.set(9, 9, 9); // a copy, not the old camera's own vectors
  const next = fakeRig();
  restoreCamera(next, kept);
  assert.deepEqual(next.camera.position.toArray(), [1, 2, 3]);
  assert.deepEqual(next.controls.target.toArray(), [0, 1, 0]);
  assert.equal(next.camera.zoom, 1.5);
});

/** How far from the middle of the picture the fitted camera sees the furthest of the points, 1 being its edge. */
function reachOf(points: readonly Vec3[], { from, aspect }: { from: Vec3; aspect: number }) {
  const at = fitCamera(points, { from, fov: 45, aspect });
  const camera = new THREE.PerspectiveCamera(45, aspect);
  camera.position.set(...at.eye);
  camera.lookAt(...at.target);
  camera.updateMatrixWorld();
  const seen = points.map((p) => new THREE.Vector3(...p).project(camera));
  return { ...at, reach: Math.max(...seen.map((v) => Math.max(Math.abs(v.x), Math.abs(v.y)))) };
}

const cornersOf = (min: Vec3, max: Vec3) =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [0, 1, 2].map((k) => (i & (1 << k) ? max : min)[k]!) as Vec3);

const SIDES: Vec3[] = [
  [0.6, 0.5, 1],
  [0, 1, 0],
];

test("fitCamera: all of a box in the view, a fifth of it left round, however the view is shaped", () => {
  const box = cornersOf([1, -1, 2], [3, -0.7, 2.3]); // a long arm, away from the origin
  for (const aspect of [3, 1.6, 1, 0.6, 0.2])
    for (const from of SIDES) {
      const { reach, target } = reachOf(box, { from, aspect });
      assert.deepEqual(target, [2, -0.85, 2.15]);
      assert.ok(Math.abs(reach - 0.8) < 1e-3, `${aspect} from ${from}: ${reach}`);
    }
});

test("fitCamera: the points and not the corners of their box, so empty corners don't push the camera away", () => {
  // six arms from a hub, away from the origin: the box round them has nothing in any of its eight corners
  const cross: Vec3[] = [
    [0, 1, 1],
    [4, 1, 1],
    [2, -1, 1],
    [2, 3, 1],
    [2, 1, -1],
    [2, 1, 3],
  ];
  const far = (eye: Vec3, target: Vec3) => new THREE.Vector3(...eye).distanceTo(new THREE.Vector3(...target));
  for (const aspect of [3, 1.6, 1, 0.5])
    for (const from of SIDES) {
      const tight = reachOf(cross, { from, aspect });
      const loose = reachOf(cornersOf([0, -1, -1], [4, 3, 3]), { from, aspect });
      assert.deepEqual(tight.target, loose.target);
      assert.ok(Math.abs(tight.reach - 0.8) < 1e-3, `${aspect} from ${from}: ${tight.reach}`);
      assert.ok(far(tight.eye, tight.target) < 0.9 * far(loose.eye, loose.target), `${aspect} from ${from}`);
    }
});

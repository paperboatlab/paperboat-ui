// SceneView's parts that need no browser: what counts as a click, what a ray picks (an entity, a plot layer's point),
// the pick dot's size, and the camera: fitted to a box, its report, and keeping it across a rebuild.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { cameraReporter, fitCamera, keepCamera, type Rig, restoreCamera } from "../../src/stage/scene/camera.ts";
import { entityAt, isClick, pickDotMesh, pickDotScale, plotPointAt } from "../../src/stage/scene/picking.ts";
import type { SceneCameraState } from "../../src/stage/scene/types.ts";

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

test("fitCamera: the whole box in the view, a fifth of it left round, however the view is shaped", () => {
  const box = { min: [1, -1, 2], max: [3, -0.7, 2.3] } as const; // a long arm, away from the origin
  const fov = 45;
  for (const aspect of [3, 1.6, 1, 0.6, 0.2])
    for (const from of [
      [0.6, 0.5, 1],
      [0, 1, 0],
    ] as const) {
      const at = fitCamera({ min: [...box.min], max: [...box.max] }, { from: [...from], fov, aspect });
      assert.deepEqual(at.target, [2, -0.85, 2.15]);
      const camera = new THREE.PerspectiveCamera(fov, aspect);
      camera.position.set(...at.eye);
      camera.lookAt(...at.target);
      camera.updateMatrixWorld();
      let reach = 0; // of the box's corners, 1 being the view's edge
      for (let i = 0; i < 8; i++) {
        const [x, y, z] = [0, 1, 2].map((k) => (i & (1 << k) ? box.max : box.min)[k]!);
        const seen = new THREE.Vector3(x, y, z).project(camera);
        reach = Math.max(reach, Math.abs(seen.x), Math.abs(seen.y));
      }
      assert.ok(Math.abs(reach - 0.8) < 1e-3, `${aspect} from ${from}: ${reach}`);
    }
});

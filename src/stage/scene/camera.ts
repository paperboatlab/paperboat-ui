// SceneView's camera: a rig of the camera and its orbit controls, placed from the view, fitted to the frame, switched
// between perspective and iso in place; what it reports when it moves; and how it is kept across a rebuild.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { View } from "../types.ts";
import type { SceneCameraState } from "./types.ts";

/** The camera changes object when the projection switches, so read `rig.camera` each time it is used. */
export type Rig = {
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  controls: OrbitControls;
  /** Fits the camera's frustum to the frame's aspect (width over height). */
  fit: (aspect: number) => void;
  /** 3D only: from perspective to iso and back, keeping the eye where it is. */
  switchProjection: ((proj: "persp" | "iso") => void) | null;
};

/** Where the camera was (orbit, pan, zoom), for the next build of the same view. */
export type KeptCamera = { eye: THREE.Vector3; target: THREE.Vector3; zoom: number };

/**
 * A 2D view: an orthographic camera looking down at view.center, no rotation. A 3D view: a camera at view.camera (or a
 * default eye) looking at its target, in perspective or iso; `el` is the frame, for the aspect when the projection
 * switches.
 */
export function sceneRig(view: View, projection: "persp" | "iso", canvas: HTMLElement, el: HTMLElement): Rig {
  if (view.mode === "2d") {
    const [cx, cy] = view.center;
    const ortho = new THREE.OrthographicCamera();
    ortho.position.set(cx, cy, 10);
    const controls = new OrbitControls(ortho, canvas);
    controls.target.set(cx, cy, 0);
    controls.enableRotate = false;
    controls.update();
    const fit = (aspect: number) => {
      const h = view.height / 2;
      Object.assign(ortho, { left: -h * aspect, right: h * aspect, top: h, bottom: -h, near: 0.1, far: 100 });
    };
    return { camera: ortho, controls, fit, switchProjection: null };
  }

  // The station may say where the camera opens (and so where Home returns): view.camera.
  const cam = view.camera;
  const fov = cam?.fov ?? 50;
  const eyePos = cam?.eye ?? [2, 4, 8];
  const targetPos = cam?.target ?? [0, 0, 0];
  const initialDist = new THREE.Vector3(...eyePos).distanceTo(new THREE.Vector3(...targetPos));
  const initialH = Math.max(0.1, initialDist * Math.tan((fov * Math.PI) / 360));

  const persp = new THREE.PerspectiveCamera(fov, 1, 0.05, 1000);
  persp.position.set(...eyePos);
  const ortho = new THREE.OrthographicCamera(-initialH, initialH, initialH, -initialH, 0.05, 1000);
  ortho.position.set(...eyePos);

  const camera = projection === "iso" ? ortho : persp;
  const controls = new OrbitControls(camera, canvas);
  if (cam?.target) controls.target.set(...cam.target);
  controls.update(); // look at the target before the view cube takes it as home
  const rig: Rig = {
    camera,
    controls,
    fit: (aspect) => {
      persp.aspect = aspect;
      persp.updateProjectionMatrix();
      const curDist = rig.camera.position.distanceTo(controls.target);
      const curH = Math.max(0.1, curDist * Math.tan((fov * Math.PI) / 360));
      ortho.left = -curH * aspect;
      ortho.right = curH * aspect;
      ortho.top = curH;
      ortho.bottom = -curH;
      ortho.updateProjectionMatrix();
    },
    switchProjection: (proj) => {
      const { camera } = rig;
      const aspect = el.clientWidth / Math.max(el.clientHeight, 1);
      const curDist = camera.position.distanceTo(controls.target);
      const curH = Math.max(0.1, curDist * Math.tan((fov * Math.PI) / 360));
      if (proj === "iso" && camera instanceof THREE.PerspectiveCamera) {
        const next = new THREE.OrthographicCamera(-curH * aspect, curH * aspect, curH, -curH, 0.05, 1000);
        next.position.copy(camera.position);
        next.quaternion.copy(camera.quaternion);
        next.zoom = 1;
        next.updateProjectionMatrix();
        rig.camera = next;
        controls.object = next;
        controls.update();
      } else if (proj === "persp" && camera instanceof THREE.OrthographicCamera) {
        const next = new THREE.PerspectiveCamera(fov, aspect, 0.05, 1000);
        const offset = camera.position.clone().sub(controls.target).divideScalar(Math.max(camera.zoom, 1e-4));
        next.position.copy(controls.target).add(offset);
        next.quaternion.copy(camera.quaternion);
        next.updateProjectionMatrix();
        rig.camera = next;
        controls.object = next;
        controls.update();
      }
    },
  };
  return rig;
}

/** A listener for the controls' change: tells `report` the eye and target, when either has moved. */
export function cameraReporter(rig: Rig, report: () => ((cam: SceneCameraState) => void) | undefined): () => void {
  let last = cameraState(rig);
  return () => {
    const cb = report();
    if (!cb) return;
    const now = cameraState(rig);
    if (
      now.eye.every((v, i) => Math.abs(v - last.eye[i]!) < 1e-5) &&
      now.target.every((v, i) => Math.abs(v - last.target[i]!) < 1e-5)
    )
      return;
    last = now;
    cb(now);
  };
}

function cameraState({ camera, controls }: Rig): SceneCameraState {
  const e = camera.position;
  const t = controls.target;
  return { eye: [e.x, e.y, e.z], target: [t.x, t.y, t.z] };
}

export const keepCamera = ({ camera, controls }: Rig): KeptCamera => ({
  eye: camera.position.clone(),
  target: controls.target.clone(),
  zoom: camera.zoom,
});

export function restoreCamera({ camera, controls }: Rig, kept: KeptCamera) {
  camera.position.copy(kept.eye);
  controls.target.copy(kept.target);
  camera.zoom = kept.zoom;
  camera.updateProjectionMatrix();
  controls.update();
}

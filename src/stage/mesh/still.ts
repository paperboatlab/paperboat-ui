// The still picture of a mesh file, for paper: a print is laid out at once and waits for nothing, so the picture is made
// before anyone asks for it, whether or not the file was ever on the screen.
import * as THREE from "three";
import { applyEntity, sceneLights } from "../scene/entities.ts";
import { fileMeshes } from "../scene/fileMeshes.ts";
import type { Entity } from "../types.ts";
import type { MeshFiles } from "./meshFiles.ts";

/** Its height in px: sharp on paper at the height a page gives it. */
const HEIGHT = 660;

let last: Promise<unknown> = Promise.resolve();
const idle = () =>
  new Promise<void>((done) => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => done(), { timeout: 2000 });
    else setTimeout(done, 200); // Safari
  });

/** Runs `work` when all that asked before is done and the page has nothing else to do. */
export function inTurn(work: () => Promise<void>): void {
  last = last
    .then(idle)
    .then(work)
    .catch(() => {});
}

// one viewport for all of them: a browser gives a page some 16
let renderer: THREE.WebGLRenderer | null = null;
let rest: ReturnType<typeof setTimeout>;

/** The mesh as the camera sees it, on no ground: a PNG, or null where nothing can be drawn (no WebGL). Its file is read:
 *  `meshes` has it held. */
export async function drawStill(
  meshes: MeshFiles,
  mesh: Entity & { src: string },
  camera: { eye: readonly number[]; target: readonly number[]; fov: number },
  aspect: number,
): Promise<Blob | null> {
  clearTimeout(rest);
  try {
    renderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  const canvas = renderer.domElement;
  renderer.setSize(Math.round(HEIGHT * aspect), HEIGHT, false);
  const scene = new THREE.Scene();
  scene.add(...sceneLights());
  const files = fileMeshes({ token: (_, fallback) => fallback, flat: false, mark: 1, tell: () => {} });
  const object = files.create(mesh, meshes);
  applyEntity(object, mesh);
  scene.add(object);
  const eye = new THREE.PerspectiveCamera(camera.fov, aspect, 0.05, 1000);
  eye.position.fromArray(camera.eye as number[]);
  eye.lookAt(new THREE.Vector3().fromArray(camera.target as number[]));
  renderer.render(scene, eye);
  const picture = new Promise<Blob | null>((done) => canvas.toBlob(done));
  files.drop(object);
  files.dispose();
  rest = setTimeout(() => {
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer = null;
  }, 10_000);
  return picture;
}

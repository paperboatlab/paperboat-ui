// SceneView's picking: a click (not a drag) on the canvas casts a ray, which finds the entity under it and the plot
// layer's point; the pick dot marks that point.
import * as THREE from "three";

/** A press and release of the left button that moved at most 4 px: a click, not an orbit. */
export const isClick = (down: { x: number; y: number }, up: { x: number; y: number }) =>
  Math.hypot(up.x - down.x, up.y - down.y) <= 4;

/**
 * Calls `onClick` with a ray from the camera through each click on `canvas`; returns what stops listening. Lines and
 * points are hit within 0.06 of the ray.
 */
export function listenForClicks(
  canvas: HTMLCanvasElement,
  camera: () => THREE.Camera,
  onClick: (ray: THREE.Raycaster) => void,
): () => void {
  const raycaster = new THREE.Raycaster();
  raycaster.params.Line.threshold = 0.06;
  raycaster.params.Points.threshold = 0.06;
  const ndc = new THREE.Vector2();
  let down: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => {
    down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
  };
  const onCancel = () => {
    down = null;
  };
  const onUp = (e: PointerEvent) => {
    const start = down;
    down = null;
    if (e.button !== 0 || !start) return;
    if (!isClick(start, { x: e.clientX, y: e.clientY })) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera());
    onClick(raycaster);
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);
  return () => {
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onCancel);
  };
}

/** The id of the nearest entity on the ray (an overlay or a mesh's wire edges count as their entity), or null. */
export function entityAt(ray: THREE.Raycaster, roots: THREE.Object3D[]): string | null {
  const hit = ray.intersectObjects(roots, true)[0];
  let root: THREE.Object3D | null = hit?.object ?? null;
  while (root && root.userData.entityId === undefined) root = root.parent;
  return root ? String(root.userData.entityId) : null;
}

/** The nearest point on the ray of a pickable plot layer in `group` (not on a surface's wire), and that layer's id. */
export function plotPointAt(
  ray: THREE.Raycaster,
  group: THREE.Group,
): { point: THREE.Vector3; layerId: string } | null {
  const targets = group.children.filter((c) => c.userData.pickable !== false);
  const hit = ray
    .intersectObjects(targets, true)
    .filter((h) => !(h.object instanceof THREE.LineSegments && h.object.parent instanceof THREE.Mesh))[0];
  if (!hit) return null;
  let root: THREE.Object3D | null = hit.object;
  while (root && root.parent !== group) root = root.parent;
  return { point: hit.point, layerId: String(root?.userData.plotId ?? "") };
}

/** The dot that marks the picked point, drawn over everything. */
export function pickDotMesh(at: readonly [number, number, number] | null | undefined): THREE.Mesh {
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xff6a2b, depthTest: false }),
  );
  dot.renderOrder = 25;
  dot.visible = Boolean(at);
  if (at) dot.position.set(at[0], at[1], at[2]);
  return dot;
}

/** The pick dot's scale, so it keeps about the same size on screen as the camera zooms or moves. */
export const pickDotScale = (camera: THREE.Camera, target: THREE.Vector3) =>
  camera instanceof THREE.OrthographicCamera
    ? Math.max(0.35, Math.min(2.5, 1 / Math.max(camera.zoom, 0.2)))
    : Math.max(0.35, Math.min(2.5, camera.position.distanceTo(target) / 3.8));

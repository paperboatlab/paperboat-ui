// A finger over a view in a page that scrolls.
import type * as THREE from "three";
import type { Rig } from "./camera.ts";

/**
 * A swipe up or down over `canvas` is the page's (`touch-action: pan-y`, over the orbit controls, which take every
 * touch); one across turns the view, and two fingers zoom it. The controls move the view before the browser takes a
 * swipe for the page: where it was is put back then. Call it after the controls are made. Returns what stops listening.
 */
export function pageTouch(canvas: HTMLElement, rig: Rig): () => void {
  let was: { position: THREE.Vector3; target: THREE.Vector3; zoom: number } | null = null;
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== "touch" || !e.isPrimary) return;
    const { camera, controls } = rig;
    was = { position: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom };
  };
  const onCancel = () => {
    if (!was) return;
    const { camera, controls } = rig;
    camera.position.copy(was.position);
    controls.target.copy(was.target);
    camera.zoom = was.zoom;
    camera.updateProjectionMatrix();
    controls.update();
    was = null;
  };
  canvas.style.touchAction = "pan-y";
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointercancel", onCancel);
  return () => {
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointercancel", onCancel);
  };
}

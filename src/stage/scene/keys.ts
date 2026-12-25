// SceneView's keys, while it has the focus: an arrow turns the view as a drag that way does, + and - zoom.
import type { Rig } from "./camera.ts";

/** One press: held, the view goes once round in some two seconds. */
const TURN = Math.PI / 36;
/** One press, on the distance to what the camera looks at. */
const ZOOM = 0.9;

const ACTS: Record<string, (controls: Rig["controls"]) => void> = {
  ArrowLeft: (c) => c.rotateLeft(-TURN),
  ArrowRight: (c) => c.rotateLeft(TURN),
  ArrowUp: (c) => c.rotateUp(-TURN),
  ArrowDown: (c) => c.rotateUp(TURN),
  "+": (c) => c.dollyIn(ZOOM),
  "=": (c) => c.dollyIn(ZOOM), // + without Shift on many keyboards
  "-": (c) => c.dollyOut(ZOOM),
};

/** Takes the key for the view, and from the page: whether it did. A 2D view has nothing to turn. */
export function viewKey(e: KeyboardEvent, { controls }: Rig): boolean {
  const arrow = e.key.startsWith("Arrow");
  if (e.ctrlKey || e.metaKey || e.altKey || (arrow && (e.shiftKey || !controls.enableRotate))) return false;
  const act = Object.hasOwn(ACTS, e.key) && ACTS[e.key];
  if (!act) return false;
  act(controls);
  e.preventDefault();
  e.stopPropagation(); // a block on a canvas would move with the same arrow
  return true;
}

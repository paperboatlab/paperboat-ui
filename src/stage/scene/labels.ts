// A text label as a sprite that always faces the camera. Its size is a part of the plot's box, so it shrinks with the
// pane: `fitLabels` keeps it readable, and leaves out the labels that would then run over each other.
import * as THREE from "three";
import { token } from "../../theme/drawTokens.ts";
import type { SceneLabel } from "./types.ts";

/** The canvas a label is drawn on: its height and the text's size in it, in the canvas's own pixels. */
const TALL = 56;
const TYPE = 28;
/** The smallest a label's text is on screen, as the axis numbers of a 2D plot. */
const LEAST = 11;
/** The room two labels keep between each other, in screen pixels. */
const GAP = 3;

export function textSprite(label: SceneLabel): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const font = `500 ${TYPE}px ${token("--font-sans", "system-ui, sans-serif")}`;
  const measureCtx = canvas.getContext("2d")!;
  measureCtx.font = font;
  const textW = Math.ceil(measureCtx.measureText(label.text).width);
  canvas.width = Math.max(64, textW + 24);
  canvas.height = TALL;
  const g = canvas.getContext("2d")!;
  g.fillStyle = label.color ?? "#262626";
  g.font = font;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(label.text, canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const size = label.size ?? 0.055;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }),
  );
  sprite.scale.set(size * (canvas.width / canvas.height), size, 1);
  sprite.position.set(...label.pos);
  sprite.renderOrder = 30;
  // what `fitLabels` sizes it from: its own size, and the canvas and the text across it, each over the canvas's height
  sprite.userData = { size, wide: canvas.width / TALL, text: textW / TALL };
  return sprite;
}

/** Sizes the labels for a frame `width` by `height` pixels and shows those with room: the bigger ones (an axis's name)
 *  first, then in the order given, so an axis's numbers thin evenly. */
export function fitLabels(labels: THREE.Group, camera: THREE.Camera, width: number, height: number) {
  camera.updateMatrixWorld();
  const view = camera as THREE.PerspectiveCamera | THREE.OrthographicCamera;
  const at = new THREE.Vector3();
  const taken: [number, number, number, number][] = [];
  const sprites = [...labels.children] as THREE.Sprite[];
  for (const sprite of sprites.sort((a, b) => b.userData.size - a.userData.size)) {
    const { size, wide, text } = sprite.userData as { size: number; wide: number; text: number };
    at.copy(sprite.position).applyMatrix4(view.matrixWorldInverse);
    if (at.z >= 0) continue; // behind the camera: not drawn, so it takes no room
    // the world's length of one screen pixel, where the label stands
    const pixel =
      ("isOrthographicCamera" in view ? view.top - view.bottom : -2 * at.z * Math.tan((view.fov * Math.PI) / 360)) /
      view.zoom /
      height;
    const tall = Math.max(size, ((LEAST * TALL) / TYPE) * pixel);
    sprite.scale.set(tall * wide, tall, 1);
    at.applyMatrix4(view.projectionMatrix);
    const x = ((at.x + 1) / 2) * width,
      y = ((1 - at.y) / 2) * height;
    const w = (text * tall) / pixel / 2 + GAP / 2,
      h = ((TYPE / TALL) * tall) / pixel / 2;
    const box: [number, number, number, number] = [x - w, y - h, x + w, y + h];
    sprite.visible = !taken.some((t) => box[0] < t[2] && t[0] < box[2] && box[1] < t[3] && t[1] < box[3]);
    if (sprite.visible) taken.push(box);
  }
}

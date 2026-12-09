// A text label as a sprite that always faces the camera.
import * as THREE from "three";
import { token } from "../../theme/drawTokens.ts";
import type { SceneLabel } from "./types.ts";

export function textSprite(label: SceneLabel): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const font = `500 28px ${token("--font-sans", "system-ui, sans-serif")}`;
  const measureCtx = canvas.getContext("2d")!;
  measureCtx.font = font;
  const textW = Math.ceil(measureCtx.measureText(label.text).width);
  canvas.width = Math.max(64, textW + 24);
  canvas.height = 56;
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
  return sprite;
}

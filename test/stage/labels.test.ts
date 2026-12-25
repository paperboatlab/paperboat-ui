import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { fitLabels } from "../../src/stage/scene/labels.ts";

// A 3D view's labels (fitLabels) keep a size that can be read however small the pane, and those that would then run
// over each other are left out.

/** A label as textSprite makes one, two digits wide (the canvas it draws on needs a browser). */
function label(x: number, size = 0.085) {
  const sprite = new THREE.Sprite();
  sprite.position.set(x, 0, 0);
  sprite.userData = { size, wide: 1.2, text: 0.6 };
  return sprite;
}

const persp = new THREE.PerspectiveCamera(50, 1, 0.05, 1000);
persp.position.set(0, 0, 5);
const ortho = new THREE.OrthographicCamera(-2.5, 2.5, 2.5, -2.5, 0.05, 1000);
ortho.position.set(0, 0, 5);

/** How tall a label stands on screen, in pixels, in a square frame `height` pixels high. */
const pixels = (sprite: THREE.Sprite, camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, height: number) => {
  const world = "fov" in camera ? 2 * 5 * Math.tan((camera.fov * Math.PI) / 360) : camera.top - camera.bottom;
  return (sprite.scale.y / world) * height;
};

for (const [name, camera] of [
  ["perspective", persp],
  ["iso", ortho],
] as const) {
  test(`${name}: a label's text is never under 11 px, and in a large view its own size`, () => {
    const one = new THREE.Group().add(label(0));
    const sprite = one.children[0] as THREE.Sprite;
    for (const height of [120, 300]) {
      fitLabels(one, camera, height, height);
      // the text is half as tall as its sprite
      assert.ok(Math.abs(pixels(sprite, camera, height) - 22) < 0.01, `${height}: ${pixels(sprite, camera, height)}`);
    }
    fitLabels(one, camera, 4000, 4000);
    assert.ok(Math.abs(sprite.scale.y - 0.085) < 1e-9);
    assert.ok(Math.abs(sprite.scale.x / sprite.scale.y - 1.2) < 1e-9);
  });

  test(`${name}: labels with no room are left out, evenly, and an axis's name before its numbers`, () => {
    const numbers = [-1, -0.6, -0.2, 0.2, 0.6, 1].map((x) => label(x));
    const all = new THREE.Group().add(...numbers);
    const shown = () => numbers.map((s) => Number(s.visible));
    fitLabels(all, camera, 800, 800);
    assert.deepEqual(shown(), [1, 1, 1, 1, 1, 1]);
    fitLabels(all, camera, 120, 120);
    const small = shown();
    assert.ok(small.includes(0), `${small}`);
    assert.equal(small[0], 1);
    // no two of those shown closer than their text is wide
    const at = numbers.filter((s) => s.visible).map((s) => s.position.clone().project(camera).x * 60);
    for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 0.6 * 22, `${at}`);
    // room again: they all come back
    fitLabels(all, camera, 800, 800);
    assert.deepEqual(shown(), [1, 1, 1, 1, 1, 1]);

    const title = label(-1, 0.1);
    all.add(title); // given last, where the first number stands
    fitLabels(all, camera, 800, 800);
    assert.equal(title.visible, true);
    assert.equal(numbers[0].visible, false);
  });

  test(`${name}: a label behind the camera takes no room`, () => {
    const front = label(0);
    const behind = label(0, 0.1); // the bigger, so it has its turn first
    behind.position.z = 10;
    fitLabels(new THREE.Group().add(front, behind), camera, 800, 800);
    assert.equal(front.visible, true);
  });
}

// Scene entities as three.js objects: what each is built from, how it is built, placed and disposed.
import * as THREE from "three";
import type { Entity } from "../types.ts";
import { meshGeometry, meshLook, paintField } from "../meshes.ts";

/** A colour of the theme where the view stands, by its name in tokens.css; `fallback` where there is none. */
export type Token = (name: string, fallback: string) => string;

/** Light is white in both themes: it is physics, not theme. */
export function sceneLights(): THREE.Light[] {
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  key.position.set(3, 5, 4);
  return [new THREE.AmbientLight(0xffffff, 1.25), key];
}

// What the geometry and material are built from: a change to pos, rot, scale or matrix only moves the object (cheap per frame).
export const lookOf = (e: Entity) =>
  JSON.stringify([
    e.shape,
    e.size,
    e.color,
    e.src,
    e.shape === "mesh" ? meshLook(e) : null,
    e.wireframe,
    e.wireframeColor,
    e.overlay,
    e.colormap,
    e.opacity,
  ]);

export function dispose(obj: THREE.Object3D) {
  for (const child of obj.children) {
    if (child instanceof THREE.LineSegments) {
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
  }
  if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
    obj.geometry.dispose();
    const material = obj.material as THREE.MeshBasicMaterial;
    material.map?.dispose();
    material.dispose();
  }
}

export function createObject(e: Entity, token: Token, flat = false): THREE.Object3D {
  // An entity with no colour of its own takes the theme's muted ink.
  const color = new THREE.Color(e.color ?? token("--text-muted", "#888888"));
  if (e.shape === "line") {
    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({
        color,
        depthTest: !e.overlay,
        depthWrite: !e.overlay,
        transparent: !!e.overlay,
      }),
    );
    if (e.overlay) line.renderOrder = 10;
    return line;
  }
  if (e.shape === "image") {
    const [w, h] = e.size ?? [1, 1];
    const texture = new THREE.TextureLoader().load(e.src ?? "");
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture }));
  }
  if (e.shape === "mesh") {
    const geometry = meshGeometry(e);
    const field = geometry.getAttribute("color") !== undefined;
    const options = {
      color: field ? 0xffffff : color,
      vertexColors: field,
      side: THREE.DoubleSide,
      polygonOffset: !!e.wireframe,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    };
    const mesh = new THREE.Mesh(
      geometry,
      flat ? new THREE.MeshBasicMaterial(options) : new THREE.MeshStandardMaterial(options),
    );
    if (e.wireframe) {
      const ink = e.wireframeColor ?? token("--line-ink", "#111111");
      mesh.add(
        new THREE.LineSegments(
          new THREE.WireframeGeometry(geometry),
          new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: 0.35 }),
        ),
      );
    }
    return mesh;
  }
  // Unit shapes are centred on their origin: a box size[0..2], a sphere radius size[0], a cylinder or cone radius size[0]
  // and length size[1] along y (a cone's tip at +y).
  const [a, b, c] = e.size ?? [1, 1, 1];
  const geometry =
    e.shape === "sphere"
      ? new THREE.SphereGeometry(a, 24, 16)
      : e.shape === "cylinder"
        ? new THREE.CylinderGeometry(a, a, b, 24)
        : e.shape === "cone"
          ? new THREE.ConeGeometry(a, b, 24)
          : new THREE.BoxGeometry(a, b, c);
  const see =
    e.opacity !== undefined && e.opacity < 1 ? { transparent: true, opacity: e.opacity, depthWrite: false } : {};
  return new THREE.Mesh(
    geometry,
    flat ? new THREE.MeshBasicMaterial({ color, ...see }) : new THREE.MeshStandardMaterial({ color, ...see }),
  );
}

export function applyEntity(obj: THREE.Object3D, e: Entity) {
  if (obj instanceof THREE.Line) {
    const attr = obj.geometry.getAttribute("position") as THREE.BufferAttribute;
    attr.setXYZ(0, ...e.pos);
    attr.setXYZ(1, ...(e.to ?? e.pos));
    attr.needsUpdate = true;
  } else {
    if (e.shape === "mesh" && obj instanceof THREE.Mesh) paintField(obj.geometry, e);
    // A full 4x4 (column-major) places it instead of pos, rot and scale: any orientation, scale along its own axes.
    obj.matrixAutoUpdate = !e.matrix;
    if (e.matrix) {
      obj.matrix.fromArray(e.matrix);
      obj.matrixWorldNeedsUpdate = true;
    } else {
      obj.position.set(...e.pos);
      obj.rotation.set(...(e.rot ?? [0, 0, 0]));
      obj.scale.set(...(e.scale ?? [1, 1, 1]));
    }
  }
}

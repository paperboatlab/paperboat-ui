// The mesh files a scene draws (an entity of shape "mesh" with a `src`): one set of geometries a file, shared by every
// entity that names it and by every frame, and freed when the last of them goes. Until a file is read nothing stands in
// its place; one that can't be read leaves a box of wires, which can be clicked and moved like any shape.
import * as THREE from "three";
import type { HeldMesh, MeshFiles } from "../mesh/meshFiles.ts";
import { type MeshError, type MeshFile, type MeshPart, meshErrors } from "../mesh/types.ts";
import type { Entity } from "../types.ts";
import type { SceneMesh } from "./types.ts";

type Shape = { part: MeshPart; geometry: THREE.BufferGeometry; texture: THREE.Texture | null };
type Shown = {
  store: MeshFiles | undefined;
  src: string;
  held?: HeldMesh;
  file?: MeshFile;
  shapes: Shape[];
  error?: MeshError;
  /** The entities' objects, and what fills each when the file is there. */
  users: Map<THREE.Object3D, () => void>;
};

/** Whether an entity takes its shape from a file: a mesh's own points come first. */
export const fromFile = (e: Entity): e is Entity & { src: string } =>
  e.shape === "mesh" && e.vertices === undefined && e.src !== undefined;

export type FileMeshes = ReturnType<typeof fileMeshes>;

/**
 * One scene's. `flat`: a 2D view, drawn without light. `mark`: how large the box of wires is for an entity with no
 * `size`. `tell` hears how each file stands, after every `settle` and whenever one is read or can't be.
 */
export function fileMeshes({ flat, mark, tell }: { flat: boolean; mark: number; tell: (meshes: SceneMesh[]) => void }) {
  const shown: Shown[] = [];

  const find = (store: MeshFiles | undefined, src: string): Shown => {
    const there = shown.find((s) => s.store === store && s.src === src);
    if (there) return there;
    const s: Shown = { store, src, shapes: [], users: new Map() };
    shown.push(s);
    if (!store) {
      s.error = meshErrors.window(); // the app draws a file and gives SceneView no `meshes`
      return s;
    }
    const { now, ready } = (s.held = store.hold(src));
    const arrived = () => {
      s.error = now.error;
      if (now.file) read(s, now.file);
    };
    arrived();
    if (!s.file && !s.error)
      void ready.then(() => {
        if (!shown.includes(s)) return; // let go meanwhile
        arrived();
        for (const fill of s.users.values()) fill();
        tell(shown.map(told));
      });
    return s;
  };

  const free = (s: Shown) => {
    shown.splice(shown.indexOf(s), 1);
    for (const { geometry, texture } of s.shapes) {
      geometry.dispose();
      texture?.dispose();
    }
    s.held?.release();
  };

  return {
    /** An entity's object: filled at once when its file is there, else when it comes. */
    create(e: Entity & { src: string }, store: MeshFiles | undefined): THREE.Object3D {
      const s = find(store, e.src);
      const group = new THREE.Group();
      const fill = () => {
        if (s.error) group.add(wireBox(e, mark));
        for (const shape of s.shapes) group.add(...drawn(shape, e, flat));
      };
      s.users.set(group, fill);
      if (s.file || s.error) fill();
      return group;
    },
    /** The entity is gone, or about to be drawn anew: its file stays until `settle`. */
    drop(group: THREE.Object3D) {
      for (const s of shown) s.users.delete(group);
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        (o.material as THREE.Material).dispose();
        if (o.geometry instanceof THREE.BoxGeometry) o.geometry.dispose();
      });
    },
    /** The entities are as they should be: files none of them draws any more are let go. */
    settle() {
      for (const s of shown.filter((s) => !s.users.size)) free(s);
      tell(shown.map(told));
    },
    /** The scene is gone. */
    dispose() {
      for (const s of [...shown]) free(s);
    },
  };
}

const told = ({ src, users, file, error }: Shown): SceneMesh => ({
  src,
  entities: [...users.keys()].map((group) => String(group.userData.entityId)),
  state: error ? "failed" : file ? "drawn" : "reading",
  ...(file ? { bounds: file.bounds, unit: file.unit, missing: file.missing } : {}),
  ...(error ? { message: error.message, trouble: error.trouble } : {}),
});

/** The file's arrays as geometries. The geometries are this scene's own and the arrays every scene's: a geometry two
 *  renderers draw would keep the first one alive after its scene is gone. */
function read(s: Shown, file: MeshFile) {
  s.file = file;
  const box = new THREE.Box3(new THREE.Vector3(...file.bounds.min), new THREE.Vector3(...file.bounds.max));
  s.shapes = file.parts.map((part) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(part.vertices, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(part.normals, 3));
    if (part.colors) geometry.setAttribute("color", new THREE.BufferAttribute(part.colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(part.triangles, 1));
    // known already: working them out again holds up the page for a moment with a large file
    geometry.boundingBox = box;
    geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    let texture: THREE.Texture | null = null;
    if (part.texture) {
      const { image, uvs, wrap } = part.texture;
      geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.flipY = false;
      [texture.wrapS, texture.wrapT] = wrap as [THREE.Wrapping, THREE.Wrapping];
      texture.needsUpdate = true;
    }
    return { part, geometry, texture };
  });
}

const cssColor = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** A part as an entity shows it: all in the entity's colour or, when it has none, in the file's own, or the theme's. */
function drawn({ part, geometry, texture }: Shape, e: Entity, flat: boolean): THREE.Mesh[] {
  const own = e.color === undefined;
  const opacity = e.opacity ?? part.opacity ?? 1;
  const options = {
    color: e.color ?? part.color ?? (part.colors ? "#ffffff" : cssColor("--text-muted", "#888888")),
    vertexColors: own && !!part.colors,
    map: own ? texture : null,
    side: THREE.DoubleSide,
    ...(opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {}),
    polygonOffset: !!e.wireframe,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  };
  const mesh = new THREE.Mesh(
    geometry,
    flat ? new THREE.MeshBasicMaterial(options) : new THREE.MeshStandardMaterial(options),
  );
  if (!e.wireframe) return [mesh];
  // The renderer's own wires, over the same geometry: a list of edges (as entities.ts makes) takes seconds for a large
  // file. It draws the edge two triangles share twice, so each is fainter.
  const wires = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color: e.wireframeColor ?? cssColor("--line-ink", "#111111"),
      wireframe: true,
      transparent: true,
      opacity: 0.2,
    }),
  );
  wires.raycast = () => {};
  return [mesh, wires];
}

/** What stands where a file can't be read: the entity's `size`, or `mark` each way whatever the entity's scale. */
function wireBox(e: Entity, mark: number): THREE.Mesh {
  const scale = e.matrix
    ? new THREE.Vector3().setFromMatrixScale(new THREE.Matrix4().fromArray(e.matrix))
    : new THREE.Vector3(...(e.scale ?? [1, 1, 1]));
  const size = e.size ?? scale.toArray().map((s) => mark / Math.abs(s || 1));
  return new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshBasicMaterial({ color: cssColor("--text-muted", "#888888"), wireframe: true }),
  );
}

// SceneView's types: the ones its props take and give (exported from the stage), and the scene it builds.
import type * as THREE from "three";
import type { MeshFiles } from "../mesh/meshFiles.ts";
import type { MeshBounds, MeshTrouble } from "../mesh/types.ts";
import type { Token } from "./entities.ts";
import type { FileMeshes } from "./fileMeshes.ts";

/** `look` is what the geometry and material were built from; when it changes, rebuild. `store`: where a mesh's file is
 *  from (fileMeshes.ts), null for every other shape. */
export type World = {
  scene: THREE.Scene;
  objects: Map<string, { obj: THREE.Object3D; look: string; store: MeshFiles | undefined | null }>;
  files: FileMeshes;
  token: Token;
};

/** How a mesh file that the scene draws stands: for an app to say which shape misses which file, or how large it is. */
export type SceneMesh = {
  src: string;
  /** The ids of the entities that name it. */
  entities: string[];
  /** Being read: nothing is drawn yet. Failed: a box of wires stands in its place. */
  state: "reading" | "drawn" | "failed";
  /** Its box and unit, once it is drawn, in the file's own numbers. */
  bounds?: MeshBounds;
  unit?: "m" | null;
  /** What the file names and it is drawn without (a picture, its colours). */
  missing?: string[];
  /** Why it failed: a sentence for the user, and its kind. */
  message?: string;
  trouble?: MeshTrouble;
};

/** A text label in the scene (an axis tick); sprites always face the camera. */
export type SceneLabel = { text: string; pos: [number, number, number]; color?: string; size?: number };

export type SceneCameraState = {
  eye: [number, number, number];
  target: [number, number, number];
};

export type ScenePlotPick = {
  point: [number, number, number];
  layerId: string;
};

/** Pre-transformed Y-up scientific plot geometry (surfaces, wireframes, lines, segments, points). */
export type ScenePlotLayer =
  | {
      id: string;
      pickable?: boolean;
      kind: "surface" | "mesh";
      positions: Float32Array;
      indices?: Uint32Array;
      nx?: number;
      ny?: number;
      values?: Float32Array;
      colorrange?: [number, number];
      colormap?: string | readonly (readonly number[])[];
      vertexColors?: Float32Array;
      color?: string;
      alpha?: number;
      shading?: string;
      strokewidth?: number;
      strokecolor?: string;
    }
  | {
      id: string;
      pickable?: boolean;
      kind: "line" | "linesegments";
      positions: Float32Array;
      indices?: Uint32Array;
      vertexColors?: Float32Array;
      color?: string;
      linewidth?: number;
      alpha?: number;
    }
  | {
      id: string;
      pickable?: boolean;
      kind: "points";
      positions: Float32Array;
      vertexColors?: Float32Array;
      color?: string;
      size?: number;
      alpha?: number;
    };

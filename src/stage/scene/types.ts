// SceneView's types: the ones its props take and give (exported from the stage), and the scene it builds.
import type * as THREE from "three";

/** `look` is what the geometry and material were built from; when it changes, rebuild. */
export type World = { scene: THREE.Scene; objects: Map<string, { obj: THREE.Object3D; look: string }> };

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

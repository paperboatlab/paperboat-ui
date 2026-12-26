// Plot layers (surfaces, meshes, lines, segments, points) as three.js objects, and their disposal.
import * as THREE from "three";
import { creaseNormals } from "../crease.ts";
import { fieldColors, srgbToLinear } from "../meshes.ts";
import type { ScenePlotLayer } from "./types.ts";

export function makeDiscTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 32;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 32, 32);
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(16, 16, 13, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function srgbFloatArrayToLinear(rgb: Float32Array): Float32Array {
  const out = new Float32Array(rgb.length);
  for (let i = 0; i < rgb.length; i++) out[i] = srgbToLinear(rgb[i]);
  return out;
}

function surfaceQuadWireframeGeometry(
  positions: Float32Array,
  nx: number,
  ny: number,
  indices?: Uint32Array,
): THREE.BufferGeometry {
  const n = nx * ny;
  const valid = new Uint8Array(n);
  if (indices && indices.length > 0) {
    for (let i = 0; i < indices.length; i++) {
      const idx = indices[i];
      if (idx < n) valid[idx] = 1;
    }
  } else {
    valid.fill(1);
  }
  const stride = Math.max(1, Math.floor(Math.max(nx, ny) / 48));
  const segIdx: number[] = [];
  for (let j = 0; j < ny; j += stride) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      if (valid[a] && valid[b]) segIdx.push(a, b);
    }
  }
  for (let i = 0; i < nx; i += stride) {
    for (let j = 0; j < ny - 1; j++) {
      const a = j * nx + i;
      const b = a + nx;
      if (valid[a] && valid[b]) segIdx.push(a, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setIndex(segIdx);
  return geo;
}

export function buildPlotObject(layer: ScenePlotLayer, pointTexture: THREE.Texture | null): THREE.Object3D {
  if (layer.kind === "surface" || layer.kind === "mesh") {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(layer.positions, 3));
    if (layer.indices && layer.indices.length > 0) {
      geo.setIndex(new THREE.BufferAttribute(layer.indices, 1));
    }
    const alpha = layer.alpha ?? 1;
    let hasVertexColors = false;
    if (layer.values && layer.values.length * 3 === layer.positions.length) {
      geo.setAttribute(
        "color",
        new THREE.BufferAttribute(fieldColors(layer.values, layer.colorrange, layer.colormap), 3),
      );
      hasVertexColors = true;
    } else if (layer.vertexColors && layer.vertexColors.length === layer.positions.length) {
      geo.setAttribute("color", new THREE.BufferAttribute(srgbFloatArrayToLinear(layer.vertexColors), 3));
      hasVertexColors = true;
    }
    // after the colours: a vertex on a sharp edge is copied with its colour
    if (layer.shading !== "false") creaseNormals(geo);
    const hasWire = (layer.strokewidth ?? 0) > 0;
    const matOpts: THREE.MeshStandardMaterialParameters & THREE.MeshBasicMaterialParameters = {
      color: hasVertexColors ? 0xffffff : new THREE.Color(layer.color ?? "#0072BD"),
      vertexColors: hasVertexColors,
      side: THREE.DoubleSide,
      transparent: alpha < 0.999,
      opacity: alpha,
      depthWrite: alpha >= 0.999,
      polygonOffset: hasWire,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    };
    const mat =
      layer.shading === "false"
        ? new THREE.MeshBasicMaterial(matOpts)
        : new THREE.MeshStandardMaterial({ ...matOpts, roughness: 0.55, metalness: 0.05 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = alpha < 0.999 ? 5 : 1;
    if (hasWire) {
      const wireGeo =
        layer.kind === "surface" && layer.nx && layer.ny
          ? surfaceQuadWireframeGeometry(layer.positions, layer.nx, layer.ny, layer.indices)
          : new THREE.WireframeGeometry(geo);
      const wire = new THREE.LineSegments(
        wireGeo,
        new THREE.LineBasicMaterial({
          color: new THREE.Color(
            layer.strokecolor && layer.strokecolor !== "transparent" ? layer.strokecolor : "#262626",
          ),
          transparent: true,
          opacity: 0.45,
        }),
      );
      wire.renderOrder = mesh.renderOrder + 1;
      mesh.add(wire);
    }
    return mesh;
  }

  if (layer.kind === "line" || layer.kind === "linesegments") {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(layer.positions, 3));
    if (layer.indices && layer.indices.length > 0) {
      geo.setIndex(new THREE.BufferAttribute(layer.indices, 1));
    }
    let hasVertexColors = false;
    if (layer.vertexColors && layer.vertexColors.length === layer.positions.length) {
      geo.setAttribute("color", new THREE.BufferAttribute(srgbFloatArrayToLinear(layer.vertexColors), 3));
      hasVertexColors = true;
    }
    const alpha = layer.alpha ?? 1;
    const mat = new THREE.LineBasicMaterial({
      color: hasVertexColors ? 0xffffff : new THREE.Color(layer.color ?? "#0072BD"),
      vertexColors: hasVertexColors,
      transparent: alpha < 0.999,
      opacity: alpha,
    });
    const obj = layer.kind === "linesegments" ? new THREE.LineSegments(geo, mat) : new THREE.Line(geo, mat);
    obj.renderOrder = 3;
    return obj;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(layer.positions, 3));
  let hasVertexColors = false;
  if (layer.vertexColors && layer.vertexColors.length === layer.positions.length) {
    geo.setAttribute("color", new THREE.BufferAttribute(srgbFloatArrayToLinear(layer.vertexColors), 3));
    hasVertexColors = true;
  }
  const alpha = layer.alpha ?? 1;
  const pxScale = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const sizePx = layer.kind === "points" ? (layer.size ?? 6) : 6;
  const mat = new THREE.PointsMaterial({
    size: Math.max(3, sizePx * pxScale),
    sizeAttenuation: false,
    map: pointTexture ?? undefined,
    alphaTest: pointTexture ? 0.15 : 0,
    transparent: true,
    opacity: alpha,
    vertexColors: hasVertexColors,
    color: hasVertexColors ? 0xffffff : new THREE.Color(layer.color ?? "#0072BD"),
  });
  const pts = new THREE.Points(geo, mat);
  pts.renderOrder = 4;
  return pts;
}

export function disposePlotObject(obj: THREE.Object3D) {
  for (const child of obj.children) disposePlotObject(child);
  if (
    obj instanceof THREE.Mesh ||
    obj instanceof THREE.Line ||
    obj instanceof THREE.LineSegments ||
    obj instanceof THREE.Points
  ) {
    obj.geometry.dispose();
    const mat = obj.material as THREE.Material;
    mat.dispose();
  }
}

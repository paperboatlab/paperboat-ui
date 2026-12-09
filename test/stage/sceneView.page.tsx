// The page sceneView.test.ts drives: a 3D SceneView with a box at the origin, a sphere, a line, a mesh with a field,
// two labels, and a pickable surface and points as plot layers. window.set(patch) changes its props, window.picks,
// window.plotPicks and window.cameras are what it told, window.pixels() hashes the frame, window.keep and
// window.differs compare two frames, and an error the page throws lands in window.errors (the test opens Chromium
// with file access, so its message is kept).
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/stage/stage.css";
import { SceneView } from "../../src/stage/SceneView.tsx";
import type { SceneCameraState, ScenePlotLayer, ScenePlotPick } from "../../src/stage/SceneView.tsx";
import type { Entity } from "../../src/stage/types.ts";

type Props = Partial<Parameters<typeof SceneView>[0]>;
declare global {
  interface Window {
    set: (patch: Props) => void;
    picks: (string | null)[];
    plotPicks: (ScenePlotPick | null)[];
    cameras: SceneCameraState[];
    pixels: () => string;
    keep: (name: string) => void;
    differs: (a: string, b: string) => number;
    errors: string[];
  }
}
window.errors = [];
window.addEventListener("error", (e) => window.errors.push(`${e.message} ${e.error?.stack ?? ""}`));
window.picks = [];
window.plotPicks = [];
window.cameras = [];
window.pixels = () => {
  const c = document.querySelector<HTMLCanvasElement>(".scene canvas")!;
  const url = c.toDataURL("image/png");
  let h = 2166136261;
  for (let i = 0; i < url.length; i++) h = Math.imul(h ^ url.charCodeAt(i), 16777619);
  return `${c.width}x${c.height}:${(h >>> 0).toString(16)}`;
};

// a frame kept by name, and how many of its pixels differ from another's by more than a shade (three.js may draw the
// see-through wire lines of the same scene in another order, a few pixels apart)
const kept = new Map<string, Uint8ClampedArray>();
window.keep = (name) => {
  const c = document.querySelector<HTMLCanvasElement>(".scene canvas")!;
  const g = Object.assign(document.createElement("canvas"), { width: c.width, height: c.height }).getContext("2d")!;
  g.drawImage(c, 0, 0);
  kept.set(name, g.getImageData(0, 0, c.width, c.height).data);
};
window.differs = (a, b) => {
  const x = kept.get(a)!,
    y = kept.get(b)!;
  let n = 0;
  for (let i = 0; i < x.length; i += 4)
    if (Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])) > 24) n++;
  return n;
};

const entities: Record<string, Entity> = {
  box: { id: "box", shape: "box", pos: [0, 0.5, 0], size: [1, 1, 1], color: "#2a6fdb" },
  ball: { id: "ball", shape: "sphere", pos: [2, 0.4, -1], size: [0.8, 0.8, 0.8], color: "#d9480f" },
  rod: { id: "rod", shape: "line", pos: [-2, 0, 0], to: [-2, 2, 0], color: "#222222" },
  plate: {
    id: "plate",
    shape: "mesh",
    pos: [-2, 0, 2],
    vertices: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1],
    indices: [0, 2, 1, 0, 3, 2],
    values: [0, 1, 2, 3],
    wireframe: true,
  },
};
const n = 8;
const surface = new Float32Array(n * n * 3);
for (let i = 0; i < n; i++)
  for (let j = 0; j < n; j++) surface.set([-3 + (6 * i) / (n - 1), -0.01, 1 + (3 * j) / (n - 1)], (i * n + j) * 3);
const quads: number[] = [];
for (let i = 0; i < n - 1; i++)
  for (let j = 0; j < n - 1; j++) {
    const a = i * n + j;
    quads.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
  }
const plots: ScenePlotLayer[] = [
  {
    id: "floor",
    kind: "surface",
    positions: surface,
    indices: new Uint32Array(quads),
    strokewidth: 1,
    nx: n,
    ny: n,
    values: new Float32Array(n * n).map((_, k) => k),
    colormap: "viridis",
  },
  { id: "dots", kind: "points", positions: new Float32Array([1, 1.5, 1, -1, 1.5, 1]), color: "#000000", size: 8 },
];

function Page() {
  const [extra, setExtra] = useState<Props>({});
  window.set = (patch) => setExtra((p) => ({ ...p, ...patch }));
  return (
    <div style={{ width: 800, height: 500, display: "grid" }}>
      <SceneView
        key={extra.view?.mode ?? "3d"} // the parent remounts it when the view changes
        entities={entities}
        view={{ mode: "3d" }}
        grid
        labels={[
          { text: "x", pos: [3, 0, 0] },
          { text: "z", pos: [0, 0, 3], color: "#0a0" },
        ]}
        plots={plots}
        pickedPoint={null}
        onPick={(id) => window.picks.push(id)}
        onPlotPick={(p) => window.plotPicks.push(p)}
        onCameraChange={(c) => window.cameras.push(c)}
        {...extra}
      />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);

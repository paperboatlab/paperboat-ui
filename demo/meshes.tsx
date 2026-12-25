// Mesh files on the stage: an entity of shape "mesh" that names a file, drawn by SceneView from the app's `meshFiles`.
// A rotary pendulum built from one small sample arm (test/fixtures/meshSamples.ts) in every kind the stage reads, each in
// the colours its file has, one painted from outside and one whose file is gone, moving as in a run; beside it what the
// app is told of each file. ?view=1 is a note with files to look at (MeshView) instead. ?theme=dark is dark, ?still=1
// stands still. `npm run demo`, then serve demo/ and open
// meshes.html: a browser starts no worker for a page opened as a file.
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/stage/stage.css";
import { type Entity, meshFiles, MeshView, type SceneMesh, SceneView, type Vec3 } from "../src/stage/index.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { meshSamples } from "../test/fixtures/meshSamples.ts";

const q = new URLSearchParams(location.search);
const samples: Record<string, Uint8Array<ArrayBuffer>> = meshSamples();
const files = meshFiles({
  bring: (name) => samples[name] ?? null,
  worker: () => new Worker("out/mesh-worker.js"), // in an app it lies beside the page, and this line isn't needed
});

const CSS = `
.demo { display: grid; grid-template-columns: 1fr 300px; height: 100vh; background: var(--surface-ground); color: var(--text); font: var(--size-sm) var(--font-sans); }
.demo ul { margin: 0; padding: 16px; list-style: none; display: grid; gap: 12px; align-content: start; }
.demo small { display: block; color: var(--text-muted); }
.note { max-width: 720px; margin: 0 auto; padding: 24px; color: var(--text); font: var(--size-md) / 1.6 var(--font-sans); }
`;

// millimetres in STL, OBJ and PLY, metres in GLB and glTF: a scene of decimetres
const mm: Vec3 = [0.01, 0.01, 0.01];
const m: Vec3 = [10, 10, 10];

function scene(t: number): Entity[] {
  const swing = 0.5 * Math.sin(t * 2);
  const row = (id: string, src: string, x: number, more: Partial<Entity> = {}): Entity => ({
    id,
    shape: "mesh",
    src,
    pos: [x, 1.6, 0],
    rot: [0, 0, -Math.PI / 2 + swing],
    scale: /\.gl/.test(src) ? m : mm,
    ...more,
  });
  return [
    { id: "beam", shape: "box", pos: [0, 1.6, -0.1], size: [5, 0.08, 0.08], color: "#8a8a86" },
    row("STL", "arm.stl", -2.1),
    row("PLY", "arm.ply", -1.3),
    row("OBJ", "arm.obj", -0.5),
    row("GLB", "arm.glb", 0.3),
    row("painted", "arm.stl", 1.1, { color: "#2b8a3e" }),
    row("gone", "hub.stl", 1.9, { size: [30, 30, 30] }),
  ];
}

const said = ({ state, bounds, message }: SceneMesh) =>
  state === "reading"
    ? "reading"
    : (message ?? bounds!.max.map((v, i) => Number((v - bounds!.min[i]!).toPrecision(3))).join(" × "));

function Note() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  return (
    <div className="note">
      <style>{CSS}</style>
      <h1>The arm</h1>
      <p>The arm carries the encoder and turns on the motor's shaft.</p>
      <MeshView src="arm.stl" meshes={files} />
      <p>The same in oak, for the show.</p>
      <MeshView src="arm.glb" meshes={files} />
      <p>Its hub is still to be drawn.</p>
      <MeshView src="hub.stl" meshes={files} />
    </div>
  );
}

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [t, setT] = useState(0.35);
  const [told, setTold] = useState<SceneMesh[]>([]);
  useEffect(() => {
    if (q.has("still")) return;
    let on = requestAnimationFrame(function next(now) {
      setT(now / 1000);
      on = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(on);
  }, []);
  const entities = useMemo(() => Object.fromEntries(scene(t).map((e) => [e.id, e])), [t]);
  return (
    <div className="demo">
      <style>{CSS}</style>
      <SceneView
        entities={entities}
        meshes={files}
        onMeshes={setTold}
        view={{ mode: "3d", camera: { eye: [1.1, 1.9, 3.6], target: [-0.1, 1.1, 0] } }}
        grid
      />
      <ul>
        {told.map((f) => (
          <li key={f.src}>
            {f.state !== "failed" && <b>{f.src} </b>}
            {said(f)}
            <small>{f.entities.join(", ")}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(q.has("view") ? <Note /> : <Page />);

// The page meshViewBrowser.test.ts drives: a note of twenty mesh files, one under the other, each in a MeshView; and with
// #paper meshPaperBrowser.test.ts's: three, a screen or more of text between them.
// window.brought is what the app was asked for, window.changed() gives a store whose arm.stl is another file.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { meshFiles, MeshView } from "../../src/stage/index.ts";
import { meshSamples, stl } from "../fixtures/meshSamples.ts";

declare global {
  interface Window {
    brought: string[];
    changed: () => void;
    picture: (view: number) => { inside: number; edge: number; hash: number };
  }
}
window.brought = [];
const samples: Record<string, Uint8Array<ArrayBuffer>> = meshSamples();
const store = (more: typeof samples = {}) => {
  const all = { ...samples, ...more };
  return meshFiles({
    bring: (name) => {
      window.brought.push(name);
      if (name === "plain/arm.obj") return all["arm.obj"]!; // and nothing it names
      return all[name.replace(/^\d+\//, "")] ?? null;
    },
  });
};
// one triangle, 30 by 40
const small = stl(1, (_, k) => [k === 1 ? 30 : 0, k === 2 ? 40 : 0, 0]);

/** Of a view's picture: how many pixels differ from its ground, in all and along its edge, and a hash of them. */
window.picture = (view) => {
  const c = document.querySelectorAll<HTMLElement>(".mesh-view")[view]!.querySelector("canvas")!;
  const { width, height } = c;
  const g = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d")!;
  g.drawImage(c, 0, 0);
  const { data } = g.getImageData(0, 0, width, height);
  let [inside, edge, hash] = [0, 0, 7];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width - 130; x++) {
      // the view cube stands at the right
      const i = (y * width + x) * 4;
      hash = (Math.imul(hash, 31) + data[i]!) | 0;
      if (Math.abs(data[i]! - data[0]!) + Math.abs(data[i + 2]! - data[2]!) < 12) continue;
      inside++;
      if (y < 2 || y > height - 3 || x < 2) edge++;
    }
  return { inside, edge, hash };
};

function Note() {
  const [meshes, setMeshes] = useState(store);
  window.changed = () => setMeshes(store({ "arm.stl": small }));
  if (location.hash === "#paper")
    return (
      <main style={{ width: 600, padding: 20 }}>
        {["arm.stl", "arm.glb", "gone.stl"].map((src) => (
          <section key={src} style={{ marginBottom: 1200 }}>
            <MeshView src={src} meshes={meshes} />
          </section>
        ))}
      </main>
    );
  const names = ["arm.stl", "arm.glb", "gone.stl", "plain/arm.obj"];
  while (names.length < 20) names.push(`${names.length}/arm.stl`);
  return (
    <main style={{ width: 600, padding: 20 }}>
      {names.map((src) => (
        <MeshView key={src} src={src} meshes={meshes} />
      ))}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Note />);

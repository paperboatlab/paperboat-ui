// The page meshSceneBrowser.test.ts drives: a SceneView whose meshes are files, looked at straight from the front (one
// unit is 67 px, the middle of the view at 400, 250). window.show(entities, props) changes what it draws; window.brought,
// window.told and window.picks are what the app was asked, told and given; window.colour(x, y) is a pixel of the frame,
// null before a new view has drawn its first; window.gpu counts what went to the graphics card.
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/stage/stage.css";
import { type Entity, meshFiles, type SceneMesh, SceneView } from "../../src/stage/index.ts";
import { largeStl, meshSamples } from "../fixtures/meshSamples.ts";

type Props = Partial<Parameters<typeof SceneView>[0]> & { runs?: number };
declare global {
  interface Window {
    show: (entities: Omit<Entity, "shape">[], props?: Props) => void;
    another: () => void;
    brought: string[];
    told: SceneMesh[][];
    picks: (string | null)[];
    colour: (x: number, y: number) => [number, number, number] | null;
    gpu: { bytes: number; made: number; freed: number };
    turn: (id: string, times: number) => Promise<number>;
    errors: string[];
  }
}
window.errors = [];
window.addEventListener("error", (e) => window.errors.push(`${e.message} ${e.error?.stack ?? ""}`));
Object.assign(window, { brought: [], told: [], picks: [], gpu: { bytes: 0, made: 0, freed: 0 } });

const gl = WebGL2RenderingContext.prototype;
const { bufferData, createBuffer, deleteBuffer } = gl;
gl.bufferData = function (this: WebGL2RenderingContext, ...a: unknown[]) {
  window.gpu.bytes += typeof a[1] === "number" ? a[1] : (a[1] as ArrayBufferView).byteLength;
  return (bufferData as (...a: unknown[]) => void).apply(this, a);
} as typeof bufferData;
gl.createBuffer = function () {
  window.gpu.made++;
  return createBuffer.call(this);
};
gl.deleteBuffer = function (b) {
  window.gpu.freed++;
  return deleteBuffer.call(this, b);
};

const samples: Record<string, Uint8Array<ArrayBuffer>> = meshSamples();
const store = () =>
  meshFiles({
    bring: (name) => {
      window.brought.push(name);
      if (name === "ball.stl") samples[name] ??= largeStl(300);
      return samples[name] ?? null;
    },
  });

window.colour = (x, y) => {
  const c = document.querySelector<HTMLCanvasElement>(".scene canvas")!;
  const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d")!;
  g.drawImage(c, -x * devicePixelRatio, -y * devicePixelRatio);
  const [red, green, blue, alpha] = g.getImageData(0, 0, 1, 1).data;
  return alpha ? [red!, green!, blue!] : null;
};

const frame = () => new Promise((done) => requestAnimationFrame(done));

function Page() {
  const [{ entities, runs, ...props }, set] = useState<Props & { entities: Record<string, Entity> }>({ entities: {} });
  const [meshes, setMeshes] = useState(store);
  window.show = (list, more = {}) =>
    flushSync(() => set({ entities: Object.fromEntries(list.map((e) => [e.id, { ...e, shape: "mesh" }])), ...more }));
  window.another = () => flushSync(() => setMeshes(store()));
  // one entity moved each frame, as a run does: how long a frame took on average, its drawing waited for
  window.turn = async (id, times) => {
    const from = performance.now();
    const context = document.querySelector<HTMLCanvasElement>(".scene canvas")!.getContext("webgl2")!;
    for (let i = 1; i <= times; i++) {
      set((p) => ({ ...p, entities: { ...p.entities, [id]: { ...p.entities[id]!, rot: [0, 0, i / 100] } } }));
      await frame();
      context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, new Uint8Array(4));
    }
    return (performance.now() - from) / times;
  };
  return (
    <div style={{ width: 800, height: 500, display: "grid" }}>
      <SceneView
        key={`${props.view?.mode} ${runs}`}
        entities={entities}
        meshes={meshes}
        onMeshes={(list) => window.told.push(list)}
        view={{ mode: "3d", camera: { eye: [0, 0, 8] } }}
        grid={false}
        orientation="axes"
        background="#ffffff"
        onPick={(id) => window.picks.push(id)}
        {...props}
      />
    </div>
  );
}
document.body.style.margin = "0";
createRoot(document.getElementById("root")!).render(<Page />);

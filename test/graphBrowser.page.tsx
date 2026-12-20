// A disposable graph fixture for count, hover, local graph and zoom checks.
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { NoteGraph, type GraphLink, type GraphNode } from "../src/graph/NoteGraph.tsx";
import "../src/tokens.css";
import "../src/ui.css";

type GraphTest = {
  setCount: (count: number) => void;
  count: () => number;
  reorder: () => void;
  reversed: () => boolean;
  theme: (theme: "light" | "dark") => void;
  hover: (which: number, at?: number) => boolean;
  zoom: (deltaY: number) => void;
  dots: (which: number) => { x: number; y: number }[];
  widths: (which: number) => number[];
  scale: (which: number) => number;
};
type TestWindow = Window & {
  graphTest?: GraphTest;
  graphDrawStrokes?: number;
  graphDrawFrames?: number;
  graphPendingFrames?: number;
  graphDots?: Map<HTMLCanvasElement, { x: number; y: number }[]>;
  graphWidths?: Map<HTMLCanvasElement, number[]>;
  graphScales?: Map<HTMLCanvasElement, number>;
  graphSegments?: WeakMap<CanvasRenderingContext2D, boolean>;
};

const testWindow = window as TestWindow;
testWindow.graphDrawStrokes = 0;
testWindow.graphDrawFrames = 0;
testWindow.graphPendingFrames = 0;
testWindow.graphDots = new Map();
testWindow.graphWidths = new Map();
testWindow.graphScales = new Map();
testWindow.graphSegments = new WeakMap();

const pendingFrames = new Set<number>(),
  requestFrame = window.requestAnimationFrame.bind(window),
  cancelFrame = window.cancelAnimationFrame.bind(window);
window.requestAnimationFrame = (callback) => {
  let id = 0;
  id = requestFrame((time) => {
    pendingFrames.delete(id);
    testWindow.graphPendingFrames = pendingFrames.size;
    callback(time);
  });
  pendingFrames.add(id);
  testWindow.graphPendingFrames = pendingFrames.size;
  return id;
};
window.cancelAnimationFrame = (id) => {
  pendingFrames.delete(id);
  testWindow.graphPendingFrames = pendingFrames.size;
  cancelFrame(id);
};

const originalClearRect = CanvasRenderingContext2D.prototype.clearRect;
CanvasRenderingContext2D.prototype.clearRect = function (...args) {
  testWindow.graphDrawFrames!++;
  testWindow.graphDots!.set(this.canvas, []);
  testWindow.graphWidths!.set(this.canvas, []);
  return originalClearRect.apply(this, args);
};
const originalBeginPath = CanvasRenderingContext2D.prototype.beginPath;
CanvasRenderingContext2D.prototype.beginPath = function () {
  testWindow.graphSegments!.set(this, false);
  return originalBeginPath.call(this);
};
const originalLineTo = CanvasRenderingContext2D.prototype.lineTo;
CanvasRenderingContext2D.prototype.lineTo = function (...args) {
  testWindow.graphSegments!.set(this, true);
  return originalLineTo.apply(this, args);
};
const originalArc = CanvasRenderingContext2D.prototype.arc;
CanvasRenderingContext2D.prototype.arc = function (x, y, radius, start, end, anticlockwise) {
  if (radius > 5 && radius < 100) {
    const matrix = this.getTransform(),
      dpr = devicePixelRatio || 1,
      box = this.canvas.getBoundingClientRect();
    testWindow.graphDots!.get(this.canvas)?.push({
      x: box.left + (matrix.a * x + matrix.c * y + matrix.e) / dpr,
      y: box.top + (matrix.b * x + matrix.d * y + matrix.f) / dpr,
    });
  }
  return originalArc.call(this, x, y, radius, start, end, anticlockwise);
};
const originalStroke = CanvasRenderingContext2D.prototype.stroke;
CanvasRenderingContext2D.prototype.stroke = function (path?: Path2D) {
  testWindow.graphDrawStrokes!++;
  if (testWindow.graphSegments!.get(this)) {
    const canvas = this.canvas,
      dpr = devicePixelRatio || 1,
      matrix = this.getTransform();
    testWindow.graphWidths!.get(canvas)?.push((this.lineWidth * Math.hypot(matrix.a, matrix.b)) / dpr);
    testWindow.graphScales!.set(canvas, Math.hypot(matrix.a, matrix.b) / dpr);
  }
  return Reflect.apply(originalStroke, this, path ? [path] : []);
};
const originalScale = CanvasRenderingContext2D.prototype.scale;
CanvasRenderingContext2D.prototype.scale = function (x, y) {
  const result = originalScale.call(this, x, y),
    dpr = devicePixelRatio || 1,
    matrix = this.getTransform();
  testWindow.graphScales!.set(this.canvas, Math.hypot(matrix.a, matrix.b) / dpr);
  return result;
};

const allNodes: GraphNode[] = [
  { id: "a", label: "Drafting" },
  { id: "b", label: "Models" },
  { id: "c", label: "Signals" },
  { id: "d", label: "Studies" },
  { id: "e", label: "Methods" },
  { id: "f", label: "Results" },
];
const raceNodes: GraphNode[] = [
  ...Array.from({ length: 400 }, (_, i) => ({ id: `n${i}`, label: `Note ${i}` })),
  ...allNodes,
];
function App() {
  const [count, setCount] = useState(1);
  const [reversed, setReversed] = useState(false);
  const graphNodes = location.hash === "#race" ? raceNodes : allNodes;
  const links = useMemo<GraphLink[]>(() => {
    const edges: GraphLink[] = [
      { source: "a", target: "b", count },
      { source: "a", target: "c", count },
      { source: "a", target: "d", count },
      { source: "b", target: "e", count },
      { source: "c", target: "f", count },
      { source: "d", target: "e", count },
    ];
    return reversed ? edges.reverse() : edges;
  }, [count, reversed]);
  const localNodes = graphNodes.filter((node) => ["a", "b", "c", "d"].includes(node.id));
  const localLinks = links.filter(
    (link) => ["a", "b", "c", "d"].includes(link.source) && ["a", "b", "c", "d"].includes(link.target),
  );
  useEffect(() => {
    testWindow.graphTest = {
      setCount,
      count: () => count,
      reorder: () => setReversed((value) => !value),
      reversed: () => reversed,
      theme: (theme) => {
        document.documentElement.dataset.theme = theme;
      },
      hover: (which, at = 0) => {
        const canvas = document.querySelectorAll<HTMLCanvasElement>(".note-graph canvas")[which],
          point = testWindow.graphDots!.get(canvas)?.[at];
        if (!point) return false;
        canvas.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            clientX: point.x,
            clientY: point.y,
            pointerId: 1,
            pointerType: "mouse",
          }),
        );
        return true;
      },
      zoom: (deltaY) => {
        const canvas = document.querySelector<HTMLCanvasElement>(".note-graph:not(.compact) canvas")!,
          box = canvas.getBoundingClientRect();
        canvas.dispatchEvent(
          new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            clientX: box.left + box.width / 2,
            clientY: box.top + box.height / 2,
            deltaY,
          }),
        );
      },
      dots: (which) =>
        testWindow.graphDots!.get(document.querySelectorAll<HTMLCanvasElement>(".note-graph canvas")[which]) ?? [],
      widths: (which) =>
        testWindow.graphWidths!.get(document.querySelectorAll<HTMLCanvasElement>(".note-graph canvas")[which]) ?? [],
      scale: (which) =>
        testWindow.graphScales!.get(document.querySelectorAll<HTMLCanvasElement>(".note-graph canvas")[which]) ?? NaN,
    };
  }, [count, reversed]);
  return (
    <main className="graphs">
      <section>
        <h1>Note graph</h1>
        <div className="main-graph">
          <NoteGraph nodes={graphNodes} links={links} focus="a" ariaLabel="Notes" onOpen={() => {}} />
        </div>
      </section>
      <section>
        <h1>Local graph</h1>
        <div className="local-graph">
          <NoteGraph
            nodes={localNodes}
            links={localLinks}
            focus="a"
            compact
            ariaLabel="Nearby notes"
            onOpen={() => {}}
          />
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);

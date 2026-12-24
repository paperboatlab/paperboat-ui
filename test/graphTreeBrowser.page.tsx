// The note graph's tree on a made-up lab's hub, for graphTreeBrowser.test.ts. ?hub=institute is the hub of 7 073
// files; with ?late its links come a moment after its files. `window.tree` says what the last frame wrote and lets the test change the layout, the root and the theme.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { type GraphLayout, NoteGraph } from "../src/graph/index.ts";
import { furutaInstitute, furutaLab } from "./fixtures/labHub.ts";
import "../src/tokens.css";
import "../src/ui.css";

/** A text of the last frame: its left end and middle on the page, in px, and whether it is dimmed. */
export type Written = { text: string; x: number; y: number; width: number; size: number; dim: boolean };
export type TreeTest = {
  layout: (l: GraphLayout) => void;
  root: (label: string) => void;
  /** The notes opened by a click, by name. */
  opened: string[];
  /** The notes right-clicked, by name, and where. */
  menus: { name: string; x: number; y: number }[];
  names: Written[];
  /** The dots of the last frame, but for those that are only points. */
  dots: { x: number; y: number; r: number }[];
  /** When each frame was drawn, ms. */
  frames: number[];
  /** The strokes, fills, texts and pictures of the last frame. */
  work: number;
  /** Frames asked for and not yet drawn. */
  waiting: number;
};

const hub = new URLSearchParams(location.search).get("hub") === "institute" ? furutaInstitute() : furutaLab();
const label = new Map(hub.nodes.map((n) => [n.id, n.label]));
const seen: TreeTest = {
  layout: () => {},
  root: () => {},
  opened: [],
  menus: [],
  names: [],
  dots: [],
  frames: [],
  work: 0,
  waiting: 0,
};
Object.assign(window, { tree: seen });

const waiting = new Set<number>(),
  ask = window.requestAnimationFrame.bind(window),
  drop = window.cancelAnimationFrame.bind(window);
window.requestAnimationFrame = (run) => {
  const id = ask((time) => {
    waiting.delete(id);
    run(time);
    seen.waiting = waiting.size;
  });
  waiting.add(id);
  seen.waiting = waiting.size;
  return id;
};
window.cancelAnimationFrame = (id) => {
  waiting.delete(id);
  seen.waiting = waiting.size;
  drop(id);
};

const draw = CanvasRenderingContext2D.prototype,
  { clearRect, fillText, arc, stroke, fill, drawImage } = draw;
draw.clearRect = function (...at) {
  seen.names = [];
  seen.dots = [];
  seen.work = 0;
  seen.frames.push(performance.now());
  clearRect.apply(this, at);
};
draw.arc = function (x, y, r, ...turn) {
  const m = this.getTransform(),
    dpr = devicePixelRatio;
  seen.dots.push({ x: (m.e + x * m.a) / dpr, y: (m.f + y * m.d) / dpr, r: (r * m.a) / dpr });
  arc.call(this, x, y, r, ...turn);
};
draw.fillText = function (text, x, y) {
  const m = this.getTransform(),
    dpr = devicePixelRatio,
    k = m.a / dpr,
    width = this.measureText(text).width * k,
    size = parseFloat(this.font.match(/([\d.]+)px/)![1]) * k,
    left = m.e / dpr + x * k - (this.textAlign === "center" ? width / 2 : 0);
  seen.names.push({
    text,
    x: left,
    y: m.f / dpr + y * k - (this.textBaseline === "top" ? 0 : size * 0.35),
    width,
    size,
    dim: this.globalAlpha < 1,
  });
  seen.work++;
  fillText.call(this, text, x, y);
};
for (const [name, real] of Object.entries({ stroke, fill, drawImage }))
  Object.assign(draw, {
    [name](this: CanvasRenderingContext2D, ...args: unknown[]) {
      seen.work++;
      return Reflect.apply(real, this, args);
    },
  });

function App() {
  const [layout, setLayout] = useState<GraphLayout>("tree"),
    [root, setRoot] = useState<string>();
  const [links, setLinks] = useState(new URLSearchParams(location.search).has("late") ? [] : hub.links);
  useEffect(() => {
    setTimeout(() => setLinks(hub.links), 300);
    seen.layout = setLayout;
    seen.root = (name) => setRoot(hub.nodes.find((n) => n.label === name)!.id);
  }, []);
  return (
    <NoteGraph
      nodes={hub.nodes}
      links={links}
      focus={hub.root}
      layout={layout}
      root={root}
      ariaLabel="Lab"
      onOpen={(id) => seen.opened.push(label.get(id)!)}
      onMenu={(id, at) => seen.menus.push({ name: label.get(id)!, ...at })}
    />
  );
}

createRoot(document.getElementById("root")!).render(<App />);

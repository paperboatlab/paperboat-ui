// The note graph on a generated hub (malachite#253): `npm run demo`, then open demo/graph.html
// (?n=200|1000|3000 notes, default 1000; ?theme=dark). Topics of notes around a topic note, a few links between
// topics, a few notes alone (test/fixtures/graphHub.ts): open it to see the breath, drag a topic note, zoom, pan.
// ?frames: the page draws a frame only when `window.frame()` is called (scripts/graph-record.ts films it so).
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/graph/graph.css";
import { fileIconFor } from "../src/files/index.ts";
import { NoteGraph } from "../src/graph/index.ts";
import { generateHub } from "../test/fixtures/graphHub.ts";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get("theme") === "dark" ? "dark" : "light";
if (q.has("frames")) {
  // frames by hand: each frame() runs what asked for the next animation frame
  let queue: FrameRequestCallback[] = [];
  window.requestAnimationFrame = (cb) => queue.push(cb);
  window.cancelAnimationFrame = () => {};
  (window as unknown as { frame: () => void }).frame = () => {
    const run = queue;
    queue = [];
    for (const cb of run) cb(performance.now());
  };
}
const hub = generateHub(Number(q.get("n")) || 1000);
const nodes = hub.ids.map((id) => ({ id, label: hub.labels.get(id)!, ...fileIconFor(`${id}.md`, "file") }));

createRoot(document.getElementById("root")!).render(
  <div style={{ height: "100vh" }}>
    <NoteGraph nodes={nodes} links={hub.links} ariaLabel={`A hub of ${nodes.length} notes`} />
  </div>,
);

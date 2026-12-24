// The note graph on a generated hub (malachite#253): `npm run demo`, then open demo/graph.html
// (?n=200|1000|3000 notes, default 1000; ?theme=dark). Topics of notes around a topic note, a few links between
// topics, a few notes alone (test/fixtures/graphHub.ts): open it to see the breath, drag a topic note, zoom, pan.
// ?hub=lab (2 226 files) or ?hub=institute (7 073): a made-up lab's hub (test/fixtures/labHub.ts), as a tree from its
// first note, with a switch between the two layouts; a click on a note starts the tree from it.
// ?frames: the page draws a frame only when `window.frame()` is called (scripts/graph-record.ts films it so).
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/graph/graph.css";
import { Segmented } from "../src/controls/controls.tsx";
import { fileIconFor } from "../src/files/index.ts";
import { type GraphLayout, NoteGraph } from "../src/graph/index.ts";
import { generateHub } from "../test/fixtures/graphHub.ts";
import { furutaInstitute, furutaLab, type LabHub } from "../test/fixtures/labHub.ts";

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

function Generated() {
  const hub = generateHub(Number(q.get("n")) || 1000);
  const nodes = hub.ids.map((id) => ({ id, label: hub.labels.get(id)!, ...fileIconFor(`${id}.md`, "file") }));
  return <NoteGraph nodes={nodes} links={hub.links} ariaLabel={`A hub of ${nodes.length} notes`} />;
}

function Lab({ hub }: { hub: LabHub }) {
  const [layout, setLayout] = useState<GraphLayout>("tree"),
    [root, setRoot] = useState(hub.root);
  return (
    <>
      <NoteGraph
        nodes={hub.nodes}
        links={hub.links}
        focus={hub.root}
        layout={layout}
        root={root}
        onOpen={setRoot}
        ariaLabel="A lab's hub"
      />
      <div style={{ position: "absolute", bottom: 12, right: 12 }}>
        <Segmented
          size="sm"
          label="Layout"
          value={layout}
          onChange={setLayout}
          options={[
            { value: "graph", label: "Graph" },
            { value: "tree", label: "Tree" },
          ]}
        />
      </div>
    </>
  );
}

const lab = q.get("hub");
createRoot(document.getElementById("root")!).render(
  <div style={{ height: "100vh", position: "relative" }}>
    {lab ? <Lab hub={lab === "institute" ? furutaInstitute() : furutaLab()} /> : <Generated />}
  </div>,
);

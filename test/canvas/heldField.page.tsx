// The page heldField.test.ts drives: a field on a block of a real React Flow canvas, and a key that gives the canvas
// that block anew, as an app does when it loads the flow again. React Flow hides a block it is given until it has
// measured it.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { type Node, ReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";

const Field = () => <textarea className="nodrag nokey" aria-label="Text" />;
const given = (): Node[] => [{ id: "a", type: "field", position: { x: 200, y: 150 }, data: {} }];

function Page() {
  const [nodes, setNodes] = useState(given);
  return (
    <div style={{ width: 600, height: 400 }}>
      <button type="button" onClick={() => setNodes(given())}>
        Load again
      </button>
      <ReactFlow nodes={nodes} nodeTypes={{ field: Field }} />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);

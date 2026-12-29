// The page largePart.test.ts drives: the board as a part and the part wired to it (fixtures/roverPart.tsx).
import { createRoot } from "react-dom/client";
import { ReactFlow } from "@xyflow/react";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import "@xyflow/react/dist/style.css";
import { PART_EDGES, PART_NODES, PART_TYPES } from "../fixtures/roverPart.tsx";

if (location.search === "?dark") document.documentElement.dataset.theme = "dark";

createRoot(document.getElementById("root")!).render(
  <ReactFlow nodes={PART_NODES} edges={PART_EDGES} nodeTypes={PART_TYPES} proOptions={{ hideAttribution: true }} />,
);

// A flow with wires back, drawn as the static SVG (flowWireBrowser.test.ts).
import { flowPreviewSvg } from "../src/canvas/flowPreviewSvg.ts";

// three blocks in a row and two more under them, their names longer than a plate is wide; wires back to the first
const node = (id: string, x: number, y: number) => ({ id, type: "gain", pos: [x, y] as [number, number] });
const edge = (from: string, to: string, port = "u") => ({
  from: [from, "y"] as [string, string],
  to: [to, port] as [string, string],
});
document.body.innerHTML = flowPreviewSvg({
  nodes: [
    node("reference_angle", 0, 0),
    node("controller_gain", 200, 0),
    node("furuta_pendulum", 400, 0),
    node("state_estimator", 200, 120),
  ],
  edges: [
    edge("reference_angle", "controller_gain"),
    edge("controller_gain", "furuta_pendulum"),
    edge("furuta_pendulum", "state_estimator"),
    // from a lower port, where the drop from the port ends among the names
    { from: ["furuta_pendulum", "z"], to: ["reference_angle", "u"] },
    edge("state_estimator", "controller_gain", "x"),
  ],
});

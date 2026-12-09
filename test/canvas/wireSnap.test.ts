// Where a dragged wire snaps (src/canvas/wireSnap.tsx): the nearest port within reach that takes it, on screen px
// whatever the zoom, never a nearer one that refuses it; and the connection each end makes.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import type { Anchor } from "../../src/canvas/wireSnap.tsx";

const out = path.join(import.meta.dirname, "../../node_modules/.cache/wire-snap-test.mjs");
await build({
  stdin: {
    contents: 'export { connectionOf, nearestAccepting } from "./src/canvas/wireSnap.tsx";',
    resolveDir: path.join(import.meta.dirname, "../.."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});
const { connectionOf, nearestAccepting } = await import(pathToFileURL(out).href);

type Port = { id: string; x: number; y: number };
/** React Flow's state as nearestAccepting reads it: the zoom, and each node's place and port boxes (8 px squares). */
const state = (zoom: number, nodes: Record<string, { at: [number, number]; source?: Port[]; target?: Port[] }>) => ({
  transform: [0, 0, zoom],
  nodeLookup: new Map(
    Object.entries(nodes).map(([id, n]) => [
      id,
      {
        id,
        internals: {
          positionAbsolute: { x: n.at[0], y: n.at[1] },
          handleBounds: Object.fromEntries(
            (["source", "target"] as const).map((side) => [
              side,
              (n[side] ?? []).map((p) => ({ id: p.id, x: p.x - 4, y: p.y - 4, width: 8, height: 8 })),
            ]),
          ),
        },
      },
    ]),
  ),
});

const from: Anchor = { nodeId: "a", handleId: "y", type: "source" };
const all = () => true;

test("a wire's end snaps to the nearest port of the other kind within reach", () => {
  const s = state(1, {
    a: { at: [0, 0], source: [{ id: "y", x: 100, y: 50 }] },
    b: {
      at: [200, 0],
      target: [
        { id: "u1", x: 0, y: 30 },
        { id: "u2", x: 0, y: 70 },
      ],
      source: [{ id: "y", x: 10, y: 40 }],
    },
  });
  assert.deepEqual(nearestAccepting(s, { x: 205, y: 36 }, 40, from, all), { nodeId: "b", handleId: "u1" });
  assert.deepEqual(nearestAccepting(s, { x: 195, y: 66 }, 40, from, all), { nodeId: "b", handleId: "u2" });
  assert.equal(nearestAccepting(s, { x: 300, y: 300 }, 40, from, all), null, "nothing within reach");
});

test("a nearer port that refuses the wire doesn't take it from one further that accepts", () => {
  const s = state(1, {
    b: {
      at: [200, 0],
      target: [
        { id: "bad", x: 0, y: 30 },
        { id: "good", x: 0, y: 60 },
      ],
    },
  });
  const valid = (c: { targetHandle: string }) => c.targetHandle !== "bad";
  assert.deepEqual(nearestAccepting(s, { x: 200, y: 32 }, 40, from, valid), { nodeId: "b", handleId: "good" });
  assert.equal(nearestAccepting(s, { x: 200, y: 32 }, 20, from, valid), null, "unless it is out of reach");
});

test("the reach is in screen px: zoomed in, a port must be nearer in flow units", () => {
  const s = state(2, { b: { at: [200, 0], target: [{ id: "u", x: 0, y: 30 }] } });
  assert.deepEqual(nearestAccepting(s, { x: 200, y: 45 }, 40, from, all), { nodeId: "b", handleId: "u" }, "15 ≤ 20");
  assert.equal(nearestAccepting(s, { x: 200, y: 55 }, 40, from, all), null, "25 > 40 / 2");
});

test("a wire dragged from an input looks for outputs, and its connection runs from that output", () => {
  const input: Anchor = { nodeId: "b", handleId: "u", type: "target" };
  const s = state(1, {
    a: { at: [0, 0], source: [{ id: "y", x: 100, y: 50 }], target: [{ id: "u", x: 0, y: 50 }] },
  });
  assert.deepEqual(nearestAccepting(s, { x: 98, y: 50 }, 40, input, all), { nodeId: "a", handleId: "y" });
  assert.deepEqual(connectionOf(input, "a", "y"), { source: "a", sourceHandle: "y", target: "b", targetHandle: "u" });
  assert.deepEqual(connectionOf(from, "b", "u"), { source: "a", sourceHandle: "y", target: "b", targetHandle: "u" });
});

// The made-up board as a part of a diagram, as large as its drawing asks, with a port at each pin, and a small part
// wired to two of them: what largePart.test.ts measures and demo/pinout.html shows.
import { type Edge, type Node, type NodeProps, Position } from "@xyflow/react";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import { iconCells } from "../../src/canvas/icon.ts";
import type { BlockDef, Connectors, IconDef } from "../../src/canvas/types.ts";
import { PortHandle } from "../../src/canvas/wireSnap.tsx";
import { Pinout, pinoutSize } from "../../src/pinout/index.ts";
import { ROVER } from "./roverBoard.ts";

const CONNECTORS: Connectors = { In: { kind: "input", handle: "circle", size: 8, weight: 1.2 } };
const SIDE = { left: Position.Left, right: Position.Right, top: Position.Top, bottom: Position.Bottom } as const;
const size = pinoutSize(ROVER);

const block = (label: string, icon: IconDef): BlockDef => ({
  type: label,
  label,
  kind: "function",
  inputs: [],
  outputs: [],
  params: [],
  view: { compact: true, icon },
});

function Board({ id, selected }: NodeProps) {
  const art = (
    <Pinout
      picture={ROVER}
      label="Rover Mk2"
      point={(pin, side) => (
        <PortHandle type="source" position={SIDE[side]} id={pin} label={pin} className="ip ip-circle ip-8 ip-hollow" />
      )}
    />
  );
  return (
    <CompactBlock
      id={id}
      def={block("board", { ...iconCells(size.width, size.height), g: [] })}
      params={{}}
      selected={!!selected}
      art={art}
    />
  );
}

function Motor({ id, selected }: NodeProps) {
  const ports = [
    { id: "p", class: "In", side: "left" as const, at: 30 },
    { id: "n", class: "In", side: "left" as const, at: 70 },
  ];
  return (
    <CompactBlock
      id={id}
      def={block("motor", { g: [{ t: "ellipse", x: 20, y: 10, w: 60, h: 80 }], ports })}
      params={{}}
      selected={!!selected}
      connectors={CONNECTORS}
    />
  );
}

export const PART_NODES: Node[] = [
  { id: "board", type: "board", position: { x: 24, y: 72 }, data: {} },
  { id: "motor", type: "motor", position: { x: 488, y: 232 }, data: {} },
];
export const PART_EDGES: Edge[] = [
  { id: "a", source: "board", sourceHandle: "D9", target: "motor", targetHandle: "p", type: "smoothstep" },
  { id: "b", source: "board", sourceHandle: "GND", target: "motor", targetHandle: "n", type: "smoothstep" },
];

export const PART_TYPES = { board: Board, motor: Motor };

// What the canvas's wires, and the line being pulled, read of the canvas: shared through context, so an edge redraws from
// it without the app passing props through React Flow. CanvasWires.tsx fills it.

import { createContext } from "react";
import type { CanvasWire, ShownWire } from "./canvasWiresModel.ts";
import type { Point, WireRoute } from "./wireRouting.ts";
import type { Anchor } from "./wireSnap.tsx";

export type CanvasWiresState = {
  /** Every wire shown, as the app reads it, by id. */
  wires: ReadonlyMap<string, ShownWire>;
  /** Their routes, worked out in one pass for the canvas. */
  routes: ReadonlyMap<string, WireRoute>;
  /** The wires to follow: those of the hovered wire, port or part. null: nothing is hovered. */
  lit: ReadonlySet<string> | null;
  /** The canvas can't be changed: no branch, no bend, no remove key. */
  locked: boolean;
  /** The nodes with a port at each pin of their drawing (Pinout): they lie under the wires. */
  pinned: ReadonlySet<string | undefined>;
  /** A branch being pulled out of a wire: the port it starts at, and the one it would join if let go now. */
  line: { wire: string; anchor: Anchor; from: Point; to: Point; onto: Anchor | null } | null;
  branch: (wire: string, from: Anchor, at: Point) => void;
  bend: (id: string, bends: Point[]) => void | Promise<void>;
  remove: (id: string) => void;
  /** Runs out a routing pass that is under way, for what reads a route: the wire's finished corners, or nothing where
   *  none was under way. */
  finish: (id: string) => Point[] | undefined;
  /** The look of the wire being pulled; absent: ink, 1.2 px (ConnectionLine, and a branch out of a wire). */
  pulled?: (from: Anchor, onto: Anchor | null) => CanvasWire;
};

export const CanvasWiresContext = createContext<CanvasWiresState | null>(null);

// Where a block's ports are, asked of React Flow again. It measures a block by itself only when the block's box changes
// size; a block that turns, or whose ports change place in a box of the same size, has to say so.
import { type ReactFlowState, useStoreApi } from "@xyflow/react";
import { useLayoutEffect } from "react";

type GetState = () => ReactFlowState;

/** The blocks to measure in the next frame, by the canvas they are on: its store's `getState`, the one thing its
 *  blocks share (`useStoreApi` gives each component an object of its own). */
const asked = new WeakMap<GetState, Set<string>>();

function measure(getState: GetState, ids: ReadonlySet<string>) {
  const { domNode, updateNodeInternals } = getState();
  const updates: Parameters<typeof updateNodeInternals>[0] = new Map();
  // one walk over the canvas, not a search of it for each block
  for (const nodeElement of domNode?.querySelectorAll<HTMLDivElement>(".react-flow__node") ?? []) {
    const id = nodeElement.dataset.id;
    if (id !== undefined && ids.has(id)) updates.set(id, { id, nodeElement, force: true });
  }
  if (updates.size) updateNodeInternals(updates, { triggerFitView: false });
}

/**
 * Has React Flow measure block `id`'s ports again as it first draws, and whenever `ports` changes: any text that says
 * where they are. For the component that draws them, inside the canvas.
 *
 * Every update of React Flow's store has all its blocks and wires look again, so the blocks that ask are taken together:
 * one update a frame, however many ask (a flow as it opens, a selection turned, an undo). With React Flow's own
 * `useUpdateNodeInternals` each block is an update, and the page froze for 15 s on 200 blocks (simplicial#758).
 *
 * It asks as the change is drawn (a layout effect), so the ports are measured before that frame is painted.
 */
export function usePortsMeasured(id: string, ports: string): void {
  const { getState } = useStoreApi();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `ports` is what makes it ask again
  useLayoutEffect(() => {
    const waiting = asked.get(getState);
    if (waiting) return void waiting.add(id);
    const ids = new Set([id]);
    asked.set(getState, ids);
    requestAnimationFrame(() => {
      asked.delete(getState);
      measure(getState, ids);
    });
  }, [getState, id, ports]);
}

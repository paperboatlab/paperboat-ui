// What the others on a shared canvas show: each one's pointer with their name, an outline around what they have
// selected and a line along each selected wire. All in the canvas's own coordinates, so the marks follow its pan and
// zoom, and their sizes undo the zoom. Who is there and where is the app's to learn and to tell: peers come in as
// props. They are view state, kept out of React Flow's own selection, clipboard, history and saved graph.
import { useReactFlow, useStore, ViewportPortal } from "@xyflow/react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { personColor } from "../people/personModel.ts";

/** One other window on the canvas. */
export type CanvasPeer = {
  window: string;
  name: string;
  /** Their place among the person colours. */
  color: number;
  canvas: {
    /** Their pointer, in canvas coordinates; null while it is elsewhere. */
    point: [number, number] | null;
    /** The ids of what they have selected; `wire:<id>` is a wire. */
    selection: string[];
  };
};

/** Where a selected thing stands, in canvas coordinates. */
export type PeerBox = { x: number; y: number; width?: number; height?: number };

/** The marks alone, for any canvas: put them in a layer that is panned and zoomed with it. `box` and `wire` say where
 * a selected id stands (a wire as its SVG path), undefined or null for one that isn't drawn. */
export function PeerMarks({
  peers,
  zoom,
  box,
  wire,
}: {
  peers: CanvasPeer[];
  zoom: number;
  box: (id: string) => PeerBox | null | undefined;
  wire?: (id: string) => string | undefined;
}) {
  return peers.map((p) => {
    const point = p.canvas.point;
    return (
      <div key={p.window} className="pb-peer" aria-hidden="true" style={{ color: personColor(p.color) }}>
        {p.canvas.selection.map((id) => {
          if (id.startsWith("wire:")) {
            const d = wire?.(id.slice(5));
            return d ? (
              <svg key={id} className="pb-peer-wire" width="1" height="1">
                <path d={d} stroke="currentColor" strokeWidth={4 / zoom} fill="none" />
              </svg>
            ) : null;
          }
          const at = box(id);
          if (!at) return null;
          return (
            <span
              key={id}
              className="pb-peer-selection"
              data-block={id}
              style={{
                left: at.x,
                top: at.y,
                width: at.width,
                height: at.height,
                outlineWidth: 2 / zoom,
                outlineOffset: 3 / zoom,
              }}
            />
          );
        })}
        {point && (
          <span
            className="pb-peer-pointer"
            style={{ transform: `translate(${point[0]}px, ${point[1]}px) scale(${1 / zoom})` }}
          >
            <span>{p.name}</span>
          </span>
        )}
      </div>
    );
  });
}

/** The marks on a React Flow canvas: render it inside <ReactFlow>, `wrap` the element around the canvas. */
export function CanvasPeers({ peers, wrap }: { peers: CanvasPeer[]; wrap: RefObject<HTMLElement | null> }) {
  const graph = useReactFlow();
  const zoom = useStore((s) => s.transform[2]);
  const marked = peers.flatMap((p) => p.canvas.selection);
  // drawn again when a marked block moves or changes size
  useStore((s) =>
    marked
      .map((id) => {
        const node = s.nodeLookup.get(id);
        if (!node) return "";
        const { x, y } = node.internals.positionAbsolute;
        return [x, y, node.measured.width, node.measured.height, node.hidden].join();
      })
      .join(";"),
  );
  // and when a wire is drawn or routed anew: its path is known from the drawing alone
  const [, redraw] = useState(0);
  const wired = marked.some((id) => id.startsWith("wire:"));
  useEffect(() => {
    const root = wrap.current;
    if (!root || !wired) return;
    const drawing = new MutationObserver(() => redraw((n) => n + 1));
    drawing.observe(root, { subtree: true, childList: true, attributeFilter: ["d"] });
    redraw((n) => n + 1);
    return () => drawing.disconnect();
  }, [wrap, wired]);
  if (!peers.length) return null;
  const wires = new Map<string, string>();
  for (const e of wrap.current?.querySelectorAll<SVGGElement>(".react-flow__edge[data-id]") ?? []) {
    const d = e.querySelector(".react-flow__edge-path")?.getAttribute("d");
    if (d) wires.set(e.dataset.id!, d);
  }
  const box = (id: string): PeerBox | null => {
    const node = graph.getInternalNode(id);
    if (!node || node.hidden) return null;
    return { ...node.internals.positionAbsolute, width: node.measured.width, height: node.measured.height };
  };
  return (
    <ViewportPortal>
      <PeerMarks peers={peers} zoom={zoom} box={box} wire={(id) => wires.get(id)} />
    </ViewportPortal>
  );
}

/** Your own pointer over `wrap`, for the app to tell the others: asked for, it answers in canvas coordinates, null
 * while the pointer is elsewhere. Call it inside <ReactFlow>. */
export function useCanvasPointer(wrap: RefObject<HTMLElement | null>): () => [number, number] | null {
  const graph = useReactFlow();
  const pointer = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const root = wrap.current;
    if (!root) return;
    const move = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
    };
    const leave = () => {
      pointer.current = null;
    };
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    return () => {
      leave();
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
    };
  }, [wrap]);
  return useCallback(() => {
    if (!pointer.current) return null;
    const at = graph.screenToFlowPosition(pointer.current, { snapToGrid: false });
    return [at.x, at.y];
  }, [graph]);
}

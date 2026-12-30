// The wires of a canvas (React Flow), the same in every app: one hook and one edge (WireEdge). The app hands in its wires,
// whether two ports fit and the words when they don't, and what to do when a wire is made, moved, bent or deleted. The
// hook routes them, draws the dot where they part, pulls a new wire or a branch, moves an end, raises the port a drop
// would join and dims those that can't take it, joins a drop that just missed, and lights the wires under the pointer.
// A drag of a large canvas moves a picture of it made beforehand.
// The app spreads `canvas` on the canvas's element and `flow` on <ReactFlow>, both inside <CanvasWires>:
//
//   const wires = useCanvasWires({ edges, wire, check, make, move, bend, remove });
//   <CanvasWires wires={wires}>
//     <div {...wires.canvas}><ReactFlow edges={edges} edgeTypes={{ wire: WireEdge }} {...wires.flow} /></div>
//   </CanvasWires>

import {
  ConnectionMode,
  useReactFlow,
  useStore,
  useStoreApi,
  type Connection,
  type Edge,
  type HandleType,
  type IsValidConnection,
  type Node,
  type OnConnectEnd,
  type OnConnectStart,
  type ReactFlowState,
} from "@xyflow/react";
import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ContextType,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { CanvasWiresContext, type CanvasWiresState } from "./canvasWiresContext.ts";
import {
  bothWays,
  reconnectAnchor,
  routeCache,
  sameEnds,
  wholePixels,
  wiresUnder,
  type CanvasWire,
  type ShownWire,
} from "./canvasWiresModel.ts";
import { ConnectionLine } from "./ConnectionLine.tsx";
import { NameRoomContext, nameRooms, type NameRoom } from "./nameBeside.ts";
import { nodeGeometry } from "./nodeLookupRoutes.ts";
import type { Point } from "./wireRouting.ts";
import {
  closedPorts,
  connectionOf,
  nearestAccepting,
  SNAP,
  WireDragContext,
  type Anchor,
  type WireDrag,
} from "./wireSnap.tsx";

/** With more wires than this, a still canvas is a layer of its own; with fewer, a drag draws it in time as it is. */
const MANY_WIRES = 100;
/** How long, in ms, a canvas is still before its layer is made: making it takes one long picture. */
const STILL = 300;

/** Two ports to join, with the element or member each end names, where the wire it comes from names one. */
export type NamedConnection = Connection & { sourceName?: string; targetName?: string };
/** The wire that a connection comes from, if it comes from one. */
export type WireOrigin = {
  /** The wire whose end is being moved: it takes no port up. */
  moved?: string;
  /** The wire that a branch is pulled out of: the new one is of the same element or member. */
  branchOf?: string;
};

export type CanvasWiresOptions<E extends Edge> = {
  /** The wires shown, as they are passed to <ReactFlow>; the chosen one is `selected`. */
  edges: E[];
  /** What the kit reads of a wire: its kind, ink, saved bends and look. */
  wire: (edge: E) => CanvasWire;
  /** Whether two ports fit: null when they do, else why not, in words ("" for none). */
  check: (c: NamedConnection, from?: WireOrigin) => string | null;
  /** The canvas can't be changed: no wire, no branch, no move, no bend, no remove key. */
  locked?: boolean;
  /** A wire was made: pulled from a port, branched off a wire, or let go just beside a port that takes it. */
  make: (c: NamedConnection, from?: WireOrigin) => void;
  /** A wire's end was moved to another port; one let go on the port it came from is no move. */
  move: (edge: E, c: Connection) => void;
  /** A wire's segments were dragged: its new corners, from the edge's source end. */
  bend: (edge: E, bends: Point[]) => void | Promise<void>;
  /** A wire is to go: its remove key, or an end let go over the empty canvas. */
  remove: (edge: E) => void;
  /** A wire was let go on a port that doesn't take it, with no other near: why. */
  refused?: (why: string) => void;
  /** How the wire being pulled looks: from its port, and onto the port it stands on, if that takes it. */
  pulled?: (from: Anchor, onto: Anchor | null) => CanvasWire;
  /** The nodes that wires go round: all of them when left out. */
  obstacle?: (node: Node) => boolean;
  /** The wires the pointer lights, when they are not those shown (a closed group's ports stand in for its blocks'). */
  followed?: readonly Edge[];
};

/** The wires of one canvas: called in the component that draws it, inside React Flow's provider. */
export function useCanvasWires<E extends Edge>({
  edges,
  wire,
  check,
  locked = false,
  make,
  move,
  bend,
  remove,
  refused,
  pulled,
  obstacle,
  followed,
}: CanvasWiresOptions<E>) {
  const store = useStoreApi();
  const { screenToFlowPosition } = useReactFlow();
  // a loose canvas lets a wire end on either square of a port, so no port's side rules another's out
  const loose = useStore((st) => st.connectionMode === ConnectionMode.Loose);

  // ---- Routes: one pass for the canvas, and only when what it depends on changed ----
  const routable = (all: ReactFlowState["nodeLookup"]) =>
    obstacle ? new Map([...all].filter(([, n]) => obstacle(n))) : all;
  // `geometry` stands for the lookup, which React Flow changes in place
  const geometry = useStore((st) => wholePixels(nodeGeometry(routable(st.nodeLookup))));
  // a part is being dragged: the render in which it is let go routes every wire
  const held = useStore((st) => {
    for (const n of st.nodeLookup.values()) if (n.dragging) return true;
    return false;
  });
  const [routing] = useState(routeCache);
  const [, askAgain] = useReducer((n: number) => n + 1, 0);
  // where the blocks' names stand beside their wires: the other wires keep off them
  const [names, placeName] = useReducer(nameRooms, undefined, () => new Map());
  const [sayName] = useState(() => (id: string, room: NameRoom | null) => placeName([id, room]));
  const shown = new Map<string, ShownWire>();
  const byId = new Map<string, E>();
  for (const e of edges) {
    const { id, source, sourceHandle, target, targetHandle } = e;
    shown.set(id, { id, source, sourceHandle, target, targetHandle, ...wire(e) });
    byId.set(id, e);
  }
  const lookup = routable(store.getState().nodeLookup);
  const routes = routing.routes(lookup, [...shown.values()], geometry, askAgain, loose, names, held);
  const domNode = useStore((st) => st.domNode);
  // the parts with a port at each pin of their drawing, which lie under the wires (canvas.css): looked for again when
  // `geometry` says a part or a port was measured
  const pinned = useMemo(
    () =>
      new Set(
        Array.from(
          domNode?.querySelectorAll(".pb-pinout-points") ?? [],
          (points) => points.closest<HTMLElement>(".react-flow__node")?.dataset.id,
        ),
      ),
    [domNode, geometry],
  );

  // A drag of a canvas of many wires moves a layer (canvas.css) in place of drawing every wire again at each move. The
  // layer is made while nothing happens and kept from one drag to the next; it goes for a zoom, which would stretch it,
  // and for a press on what is on the canvas, whose drag it would slow.
  useEffect(() => {
    if (!domNode) return;
    let wait: ReturnType<typeof setTimeout> | undefined;
    let pressed = false;
    const later = () => {
      clearTimeout(wait);
      wait = setTimeout(() => {
        if (!pressed) domNode.toggleAttribute("data-layer", store.getState().edges.length > MANY_WIRES);
      }, STILL);
    };
    const drop = () => {
      domNode.removeAttribute("data-layer");
      later();
    };
    const down = (e: PointerEvent) => {
      pressed = true;
      if ((e.target as Element).closest(".react-flow__viewport")) drop();
    };
    const up = () => {
      if (!pressed) return;
      pressed = false;
      later();
    };
    domNode.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    const off = store.subscribe((now, was) => {
      if (now.transform[2] !== was.transform[2]) drop();
      else if (now.edges.length !== was.edges.length) later();
    });
    later();
    return () => {
      clearTimeout(wait);
      off();
      domNode.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      domNode.removeAttribute("data-layer");
    };
  }, [domNode, store]);

  // ---- Pulling a wire or moving an end: the port it would join is raised, ports that can't take it dim ----
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [target, setTarget] = useState<{ nodeId: string; handleId: string | null } | null>(null);
  const targetNow = useRef(target); // what a drop would join, read when the pointer is released
  const both = (nodeId: string, handleId: string | null) => bothWays(store.getState().nodeLookup.get(nodeId), handleId);
  const moving = useRef<E | null>(null); // the wire whose end is being moved
  const branched = useRef<{ wire: string; name?: string } | null>(null); // the wire a branch is pulled out of
  /** `c` with the name the pulled branch starts with, which its wire has at that port. */
  const named = (c: Connection): NamedConnection =>
    branched.current?.name ? { ...c, sourceName: branched.current.name } : c;
  /** Why `c` may not be made, if it may not: a moved end may always go back where it was. */
  const whyNot = (c: Connection) => {
    const old = moving.current;
    if (old) return sameEnds(old, c) ? null : check(c, { moved: old.id });
    return branched.current ? check(named(c), { branchOf: branched.current.wire }) : check(c);
  };
  const fits: IsValidConnection = (c) => whyNot(c as Connection) === null;
  useEffect(() => {
    if (!anchor) return;
    const onMove = (e: PointerEvent) => {
      const next = nearestAccepting(
        store.getState(),
        screenToFlowPosition({ x: e.clientX, y: e.clientY }),
        SNAP.connect,
        anchor,
        fits,
        loose || both(anchor.nodeId, anchor.handleId),
      );
      if (next?.nodeId === targetNow.current?.nodeId && next?.handleId === targetNow.current?.handleId) return;
      targetNow.current = next;
      setTarget(next); // re-render only when the target changes, not on every move
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }); // eslint-disable-line react-hooks/exhaustive-deps -- check follows the nodes: bind again on each render
  const startDrag = (a: Anchor) => {
    targetNow.current = null;
    setTarget(null);
    setAnchor(a);
  };
  const endDrag = () => {
    moving.current = branched.current = targetNow.current = null;
    setTarget(null);
    setAnchor(null);
  };
  /** May a port on `side` take the end being dragged at all: the other side, or a port with no direction. */
  const open = (a: Anchor, nodeId: string, handleId: string | null, side: HandleType) =>
    loose || side !== a.type || both(nodeId, handleId) || both(a.nodeId, a.handleId);
  const drag: WireDrag | null = anchor
    ? {
        target,
        accepts: (nodeId, handleId, side) =>
          open(anchor, nodeId, handleId, side) && whyNot(connectionOf(anchor, nodeId, handleId)) === null,
        why: (nodeId, handleId, side) =>
          open(anchor, nodeId, handleId, side) ? whyNot(connectionOf(anchor, nodeId, handleId)) || null : null,
      }
    : null;

  type Onto = { nodeId: string; id?: string | null; type: HandleType } | null;
  /** The port a wire was let go at. React Flow names the nearest handle, a hidden port's too: that is none. */
  const portAt = (onto: Onto) =>
    onto && !closedPorts(store.getState().domNode)(onto.nodeId, onto.id, onto.type) ? onto : null;
  /** A wire let go on a port that doesn't take it: the app is told why. */
  const say = (from: Anchor, onto: Onto) => {
    const port = portAt(onto);
    const why = port && whyNot(connectionOf(from, port.nodeId, port.id ?? null));
    if (why) refused?.(why);
  };
  /** A drop that missed every port that accepts the wire, but one does within reach: that one is joined. */
  const settle = (
    state: { isValid: boolean | null; toHandle: Parameters<OnConnectEnd>[1]["toHandle"] },
    join: (c: Connection) => void,
  ) => {
    if (state.isValid || !anchor) return false;
    const near = targetNow.current;
    if (near) join(connectionOf(anchor, near.nodeId, near.handleId));
    else say(anchor, state.toHandle);
    return !!near;
  };

  // Dragging a wire's end onto another port moves it, and letting go over the empty canvas removes it. Anything else
  // gives the drag up and leaves the wire: Escape, a port that refuses it, its other port, anywhere off the canvas.
  const moved = useRef(true);
  const givenUp = useRef(false);
  const onReconnect = (old: E, c: Connection) => {
    moved.current = true;
    if (!givenUp.current && !sameEnds(old, c)) move(old, c);
  };
  const onReconnectStart = (_: unknown, edge: E, end: HandleType) => {
    moved.current = givenUp.current = false;
    moving.current = edge;
    startDrag(reconnectAnchor(edge, end));
  };
  const onReconnectEnd = (e: MouseEvent | TouchEvent, edge: E, __: HandleType, state: Parameters<OnConnectEnd>[1]) => {
    const { clientX, clientY } = "changedTouches" in e ? e.changedTouches[0] : e;
    const at = givenUp.current ? null : document.elementFromPoint(clientX, clientY);
    const port = at?.closest(".react-flow__handle");
    const own =
      !!anchor &&
      port?.getAttribute("data-nodeid") === anchor.nodeId &&
      port.getAttribute("data-handleid") === anchor.handleId;
    if (!givenUp.current && !own) settle(state, (c) => onReconnect(edge, c));
    const empty = at && at === store.getState().domNode?.querySelector(".react-flow__pane");
    if (!moved.current && empty && !portAt(state.toHandle)) remove(edge);
    moved.current = true;
    endDrag();
  };
  // React Flow knows no way to give a drag up: it ends one on a mouseup, so it is sent one
  useEffect(() => {
    if (!anchor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !moving.current) return;
      e.preventDefault();
      e.stopPropagation();
      givenUp.current = true;
      store.getState().domNode?.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [anchor, store]);
  const onConnectStart: OnConnectStart = (_, from) =>
    from.nodeId &&
    from.handleType &&
    startDrag({ nodeId: from.nodeId, handleId: from.handleId, type: from.handleType });
  const onConnectEnd: OnConnectEnd = (_, state) => {
    if (moving.current) return; // React Flow calls this for a moved end too, which onReconnectEnd sees to
    settle(state, make);
    endDrag();
  };
  // a click on one port and then on another makes a wire too
  const onClickConnectEnd: OnConnectEnd = (_, state) => {
    const from = state.fromHandle;
    if (!state.isValid && from)
      say({ nodeId: from.nodeId, handleId: from.id ?? null, type: from.type }, state.toHandle);
  };

  // ---- A branch: drawn from where the wire was grabbed to the pointer, joined on release ----
  const [line, setLine] = useState<{ wire: string; anchor: Anchor; from: Point; to: Point } | null>(null);
  const branch = (id: string, from: Anchor, at: Point) => {
    const of = shown.get(id)!;
    const atSource = from.nodeId === of.source && from.handleId === (of.sourceHandle ?? null);
    startDrag(from);
    branched.current = { wire: id, name: atSource ? of.sourceName : of.targetName };
    setLine({ wire: id, anchor: from, from: at, to: at });
    const onMove = (e: PointerEvent) => {
      const to = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      setLine((l) => l && { ...l, to: [to.x, to.y] });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (targetNow.current) {
        const c = named(connectionOf(from, targetNow.current.nodeId, targetNow.current.handleId));
        make(c, { branchOf: id });
      }
      setLine(null);
      endDrag();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // ---- Following wires: hovering a wire, a port or a part lights its wires and fades the rest ----
  const [lit, setLit] = useState<ReadonlySet<string> | null>(null);
  const follow = (e: SyntheticEvent) => {
    // A dragged part runs behind the pointer, which is then on a wire or on the canvas for a moment: following it would
    // light and fade every wire again each time. So while a button is held the lit ones stay, but for a wire being
    // pulled, which lights what it is over.
    if ((e.nativeEvent as MouseEvent).buttons && !anchor) return;
    const ids = wiresUnder(followed ?? edges, e.target as Element);
    setLit((prev) => {
      if (!ids?.length) return prev === null ? prev : null;
      return prev && prev.size === ids.length && ids.every((i) => prev.has(i)) ? prev : new Set(ids);
    });
  };

  // ---- What the wires and React Flow are given: the same from one render to the next while nothing in it changed ----
  // an app's callbacks are new ones on every render, and a new one to React Flow or in the context draws every wire again
  const now = {
    branch,
    bend: (id: string, bends: Point[]) => bend(byId.get(id)!, bends),
    remove: (id: string) => remove(byId.get(id)!),
    pulled,
    fits,
    make,
    onReconnect,
    onReconnectStart,
    onReconnectEnd,
    onConnectStart,
    onConnectEnd,
    onClickConnectEnd,
  };
  const latest = useRef(now);
  latest.current = now;
  const [calls] = useState(() => ({
    branch: ((...a) => latest.current.branch(...a)) as typeof branch,
    bend: (id: string, bends: Point[]) => latest.current.bend(id, bends),
    remove: (id: string) => latest.current.remove(id),
    pulled: ((...a) => latest.current.pulled!(...a)) as NonNullable<typeof pulled>,
    fits: ((c) => latest.current.fits(c)) as IsValidConnection,
    make: (c: Connection) => latest.current.make(c),
    onReconnect: ((...a) => latest.current.onReconnect(...a)) as typeof onReconnect,
    onReconnectStart: ((...a) => latest.current.onReconnectStart(...a)) as typeof onReconnectStart,
    onReconnectEnd: ((...a) => latest.current.onReconnectEnd(...a)) as typeof onReconnectEnd,
    onConnectStart: ((...a) => latest.current.onConnectStart(...a)) as OnConnectStart,
    onConnectEnd: ((...a) => latest.current.onConnectEnd(...a)) as OnConnectEnd,
    onClickConnectEnd: ((...a) => latest.current.onClickConnectEnd(...a)) as OnConnectEnd,
  }));
  const written = JSON.stringify([...shown]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `written` is all that `shown` holds
  const wires = useMemo(() => shown, [written]);
  const pulls = !!pulled;
  const context = useMemo<CanvasWiresState>(
    () => ({
      wires,
      routes,
      lit,
      locked,
      pinned,
      line: line && {
        ...line,
        onto: target && { ...target, type: line.anchor.type === "source" ? "target" : "source" },
      },
      branch: calls.branch,
      bend: calls.bend,
      remove: calls.remove,
      pulled: pulls ? calls.pulled : undefined,
    }),
    [wires, routes, lit, locked, pinned, line, target, pulls, calls],
  );
  return {
    context,
    drag,
    /** For CanvasWires: where a block says its name went. */
    sayName,
    /** For the element around <ReactFlow>: the wires that light up, and the count of routing passes, for a test. */
    // (a release asks once more, as the pointer may be on something else by then; React Flow's drags swallow mouseup)
    canvas: {
      onMouseOver: follow,
      onPointerUp: follow,
      onMouseLeave: () => setLit(null),
      "data-wire-passes": routing.passes,
    },
    /** For <ReactFlow>. */
    flow: {
      connectionLineComponent: ConnectionLine,
      connectionRadius: SNAP.connect,
      reconnectRadius: SNAP.reconnect,
      isValidConnection: calls.fits,
      nodesConnectable: !locked,
      edgesReconnectable: !locked,
      ...(locked
        ? {}
        : {
            onConnect: calls.make,
            onReconnect: calls.onReconnect,
            onReconnectStart: calls.onReconnectStart,
            onReconnectEnd: calls.onReconnectEnd,
            onConnectStart: calls.onConnectStart,
            onConnectEnd: calls.onConnectEnd,
            ...(refused && { onClickConnectEnd: calls.onClickConnectEnd }),
          }),
    },
  };
}

/** Gives the wires and the ports of the canvas inside it what `useCanvasWires` worked out. */
export function CanvasWires({
  wires,
  children,
}: {
  wires: { context: CanvasWiresState; drag: WireDrag | null; sayName: ContextType<typeof NameRoomContext> };
  children: ReactNode;
}) {
  return (
    <WireDragContext.Provider value={wires.drag}>
      <CanvasWiresContext.Provider value={wires.context}>
        <NameRoomContext.Provider value={wires.sayName}>{children}</NameRoomContext.Provider>
      </CanvasWiresContext.Provider>
    </WireDragContext.Provider>
  );
}

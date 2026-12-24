// The note graph (Obsidian's graph): every note a dot sized by its links, every link a line, laid out by a
// force that settles. It is drawn on one canvas, so a hub of thousands pans, zooms and drags smoothly, and it is
// laid out before it is shown: it opens fitted once, with nothing jumping, and takes one short breath to rest
// (none with reduced motion), so it reads as live. Labels keep clear of other notes; where they still meet (a
// dense hub zoomed out a little) the better-linked note's label wins. Hover a note and the rest
// dims to its neighbours; drag one and the others follow; the focus (the note open) carries the accent ring.
// Its other layout is a tree read from one note, the root (tree.ts, drawTree.ts): the same notes, view and pointer,
// and the notes glide from one layout to the other, and from one root to the next. There pointing at a note lights up
// all its links, and those that end out of view get a key at that edge that goes there.
// Compact, it is the local graph beside a note: labels only for the focus and what the pointer is on, no wheel
// zoom, no keys. One quiet key fits it to view.
import { useEffect, useMemo, useRef, useState } from "react";
import { Key } from "../controls/Key.tsx";
import { drawDot, type GraphNode, inkOf } from "./dots.ts";
import {
  drawTree,
  type Measure,
  measurer,
  nameRoom,
  outOfView,
  type Side,
  type TreeName,
  type TreePicture,
  type View,
} from "./drawTree.ts";
import { Force, linkDegrees, prepareLinks, type SimNode } from "./force.ts";
import { usePanelShown } from "../layout/panelShown.ts";
import { placeTree, pointAt, type Pointed, type TreeNode, treeOf } from "./tree.ts";

export type { GraphNode };
/** Count defaults to one; finite positives are floored, invalid values use one, and pair totals cap at 64. `back`: the
 *  target links to the source as well (or give the pair twice, once each way). */
export type GraphLink = { source: string; target: string; count?: number; back?: boolean };
export type GraphLayout = "graph" | "tree";

type Props = {
  nodes: readonly GraphNode[];
  links: readonly GraphLink[];
  /** The note open: the accent ring. */
  focus?: string;
  onOpen?: (id: string) => void;
  /** A right-click on a note, at this point of the window: the app shows its menu there. */
  onMenu?: (id: string, at: { x: number; y: number }) => void;
  /** The local graph beside a note: small, labels only where the pointer is, no keys, no wheel zoom. */
  compact?: boolean;
  ariaLabel: string;
  /** How the notes stand: by a force, or as a tree from `root`. The local graph has no tree. */
  layout?: GraphLayout;
  /** The note the tree starts from; without one, the note whose links lead to the most notes. */
  root?: string;
  /** A name to keep the layout under between visits (the hub's id), so a big hub's graph opens at once. */
  keep?: string;
};

// where each graph's notes were, so coming back to it opens where it was left (per graph: the hub's, the local);
// with `keep`, also between visits (localStorage: a few hundred kB for a hub of 10 000 notes)
type Places = Map<string, { x: number; y: number }>;
const memory = new Map<string, Places>();
// v2: layouts from before labels took room (a v1 layout would keep its overlaps), dropped on the next write
const store = (keep: string) => `pb.graph.v2.${keep}`;
function recall(name: string, keep?: string): Places {
  let m = memory.get(name);
  if (!m && keep)
    try {
      const o = JSON.parse(localStorage.getItem(store(keep)) ?? "{}") as Record<string, [number, number]>;
      m = new Map(Object.entries(o).map(([id, [x, y]]) => [id, { x, y }]));
    } catch {
      /* none kept, or unreadable: a fresh layout */
    }
  return m ?? new Map();
}
function keepPlaces(name: string, keep: string | undefined, m: Places) {
  memory.set(name, m);
  if (keep)
    try {
      localStorage.removeItem(`pb.graph.${keep}`);
      localStorage.setItem(
        store(keep),
        JSON.stringify(Object.fromEntries([...m].map(([id, p]) => [id, [Math.round(p.x), Math.round(p.y)]]))),
      );
    } catch {
      /* full: kept for this visit only */
    }
}

type Label = [text: string, x: number, y: number, colour: string, state: string, id: string];
const GLIDE = 560, // ms, from one layout to another
  FLY = 420; // ms, from one view to another
const EDGES: Record<Side, [arrow: string, where: string]> = {
  up: ["↑", "above"],
  down: ["↓", "below"],
  left: ["←", "to the left"],
  right: ["→", "to the right"],
};
const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function NoteGraph({
  nodes,
  links,
  focus,
  onOpen,
  onMenu,
  compact = false,
  ariaLabel,
  keep,
  layout = "graph",
  root,
}: Props) {
  const box = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const sim = useRef<Force | null>(null);
  const view = useRef<View>({ x: 0, y: 0, k: 1 });
  const hover = useRef<string | null>(null);
  const touched = useRef(false); // the user moved the view or a dot: no more fitting by itself
  const [laying, setLaying] = useState(false);
  const busy = useRef(false); // laying, for the frames (they outlive a render)
  const live = useRef({ nodes, focus, compact });
  live.current = { nodes, focus, compact };
  const asTree = layout === "tree" && !compact;
  // the layout drawn: the graph takes over from the tree once it is laid out
  const shown = useRef<GraphLayout>(asTree ? "tree" : "graph");
  const tree = useRef<(TreePicture & { at: string | undefined; low: number }) | null>(null);
  const names = useRef<ReadonlyMap<TreeNode, TreeName>>(new Map());
  const measure = useRef<Measure | null>(null);
  const pointed = useRef<Pointed | null>(null); // the tree's note under the pointer, with its links
  const [edges, setEdges] = useState<{ side: Side; count: number; to: string }[]>([]);
  const edgesNow = useRef("");

  const ids = useMemo(() => nodes.map((node) => node.id), [nodes]);
  const prepared = useMemo(() => prepareLinks(ids, links), [ids, links]);
  const degree = useMemo(() => linkDegrees(ids, prepared), [ids, prepared]);
  const radius = (id: string) => (compact ? 7 : 8) + Math.sqrt(degree.get(id) ?? 0) * (compact ? 1.4 : 2);
  /** The tree's dots are smaller, so that a row holds them. */
  const treeRadius = (n: TreeNode) =>
    n === tree.current?.tree.roots[0] ? 19 : 9 + Math.min(4, Math.sqrt(degree.get(n.id) ?? 0) / 2);
  const r = useRef({ graph: radius, tree: treeRadius });
  r.current = { graph: radius, tree: treeRadius };
  /** What is drawn, where it stands (the layout's units), and the size of a dot of it. */
  const drawn = (): (SimNode | TreeNode)[] =>
    (shown.current === "tree" ? tree.current?.tree.nodes : sim.current?.nodes) ?? [];
  const dotOf = (n: SimNode | TreeNode) => n.r ?? r.current.graph(n.id);

  // ── drawing: one frame at most per animation frame, whatever asked for it
  const frame = useRef(0);
  // in a panel's content that is off nothing is drawn and the notes don't move; `paused`: they were moving
  const panelShown = usePanelShown();
  const drawing = useRef(panelShown);
  drawing.current = panelShown;
  const paused = useRef(false);
  const redraw = () => {
    if (!frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        draw();
      });
  };
  function draw() {
    if (!drawing.current) return;
    const c = canvas.current,
      f = sim.current,
      el = box.current;
    if (!c || !el) return;
    const ctx = c.getContext("2d")!,
      dpr = window.devicePixelRatio || 1,
      w = el.clientWidth,
      h = el.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const ink = inkOf(el),
      { v, sunken, muted, text } = ink;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    const { nodes: ns, focus: fo, compact: small } = live.current,
      { k } = view.current;
    if (shown.current === "tree") {
      if (tree.current)
        names.current = drawTree(ctx, tree.current, ink, view.current, {
          width: w,
          height: h,
          focus: fo,
          pointed: pointed.current,
          moving: !!gliding.current,
          redraw,
        });
      const out = pointed.current ? outOfView(pointed.current, view.current, w, h) : [];
      keysAt(out.map(({ side, count, nearest }) => ({ side, count, to: nearest.id })));
      return;
    }
    if (!f || busy.current) return;
    ctx.translate(view.current.x, view.current.y);
    ctx.scale(k, k);
    // what is on screen, in the layout's units (with a margin for labels)
    const x0 = -view.current.x / k - 60,
      y0 = -view.current.y / k - 60,
      x1 = x0 + w / k + 120,
      y1 = y0 + h / k + 120;
    const seen = (n: SimNode) => n.x > x0 && n.x < x1 && n.y > y0 && n.y < y1;
    const at = hover.current,
      near = at ? new Set([at]) : null;
    if (near)
      for (const { source: a, target: b } of f.pairs) {
        if (a.id === at) near.add(b.id);
        if (b.id === at) near.add(a.id);
      }

    // One stroke per count keeps the bounded widths cheap, constant on screen and clear in both hover states.
    for (const bucket of f.buckets) {
      ctx.lineWidth = (1 + 2.5 * bucket.strength) / k;
      ctx.strokeStyle = v("--line-strong");
      ctx.globalAlpha = near ? 0.15 : 1;
      ctx.beginPath();
      let drawn = false;
      for (const { source: a, target: b } of bucket.pairs)
        if ((seen(a) || seen(b)) && !(near && (a.id === at || b.id === at))) {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          drawn = true;
        }
      if (drawn) ctx.stroke();
    }
    if (near)
      for (const bucket of f.buckets) {
        ctx.lineWidth = (1 + 2.5 * bucket.strength) / k;
        ctx.globalAlpha = 1;
        ctx.strokeStyle = v("--line-ink");
        ctx.beginPath();
        let drawn = false;
        for (const { source: a, target: b } of bucket.pairs)
          if (a.id === at || b.id === at) {
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            drawn = true;
          }
        if (drawn) ctx.stroke();
      }

    const showAll = !small && k >= 0.7;
    const size = ink.size("--size-3xs", 11);
    // labels keep their own size at every zoom: readable zoomed out, and zooming in makes room between them
    ctx.font = `${(small ? 10 : size) / k}px ${ink.face}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const byId = new Map(f.nodes.map((n) => [n.id, n]));
    const labels: Label[] = [];
    for (const g of ns) {
      const n = byId.get(g.id);
      if (!n || !seen(n)) continue;
      const rr = dotOf(n),
        far = !!near && !near.has(g.id);
      drawDot(ctx, ink, g, { x: n.x, y: n.y, r: rr }, { k, far, ring: g.id === fo, redraw });
      if (gliding.current) continue; // names wait until the notes stand
      const state = g.id === fo ? "focus" : near?.has(g.id) ? "near" : far ? "far" : "";
      if (showAll ? !far : g.id === fo || g.id === at || state === "near")
        labels.push([
          g.label,
          n.x,
          n.y + rr + 4 / k,
          state === "focus" || state === "near" ? text : muted,
          state,
          g.id,
        ]);
    }
    // labels over every dot, so a dot never hides a neighbour's name; ringed in the ground's colour, so a link
    // under one never crosses its letters; one that would meet a label already placed waits (the focus and the
    // hovered neighbourhood first, then the best-linked)
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3 / k;
    ctx.lineJoin = "round";
    ctx.strokeStyle = sunken;
    const lh = ((small ? 10 : size) * 1.25) / k,
      placed: [number, number, number, number][] = [];
    const rank = (l: Label) => (l[4] === "focus" ? 1e9 : l[4] === "near" ? 1e8 : 0) + (degree.get(l[5]) ?? 0);
    for (const l of labels.sort((a, b) => rank(b) - rank(a))) {
      const [s, x, y, c] = l,
        hw = ctx.measureText(s).width / 2;
      // ponytail: every label against every placed one (fine for the few hundred on screen); a grid if it shows
      if (placed.some(([a, b, cc, d]) => x - hw < cc && x + hw > a && y < d && y + lh > b)) continue;
      placed.push([x - hw, y, x + hw, y + lh]);
      ctx.strokeText(s, x, y);
      ctx.fillStyle = c;
      ctx.fillText(s, x, y);
    }
  }

  /** The keys at the edges, for the links that end out of view. */
  const keysAt = (now: typeof edges) => {
    const key = JSON.stringify(now);
    if (key === edgesNow.current) return;
    edgesNow.current = key;
    setEdges(now);
  };

  /** The view that shows the tree whole, with room for the key under it. */
  const wholeTree = (): View => {
    const { x, y, width, height } = tree.current!.place.box,
      { clientWidth: w, clientHeight: h } = box.current!,
      k = Math.max(0.002, Math.min(1.1, (w - 16) / width, (h - 50) / height));
    return { k, x: w / 2 - (x + width / 2) * k, y: (h - 34) / 2 - (y + height / 2) * k };
  };
  /** The view that shows the layout whole; a small hub opens at its own size, never blown up past 1.25. */
  const whole = (): View => {
    const ns = sim.current?.nodes,
      el = box.current;
    if (el && shown.current === "tree" && tree.current) return wholeTree();
    if (!ns?.length || !el) return view.current;
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const n of ns) {
      x0 = Math.min(x0, n.x);
      x1 = Math.max(x1, n.x);
      y0 = Math.min(y0, n.y);
      y1 = Math.max(y1, n.y);
    }
    const pad = 40,
      w = el.clientWidth,
      h = el.clientHeight;
    y1 += 16; // a label's height
    const k = Math.max(
      0.05,
      Math.min(1.25, (w - 2 * pad) / Math.max(1, x1 - x0), (h - 2 * pad) / Math.max(1, y1 - y0)),
    );
    return { x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k, k };
  };
  const fit = () => {
    land();
    view.current = whole();
    redraw();
  };

  // ── from one view to another, the layout standing still; the wheel or a press ends it where it is
  const flying = useRef(0);
  const land = () => {
    cancelAnimationFrame(flying.current);
    flying.current = 0;
  };
  /** Moves the view there; at once with reduced motion. */
  const fly = (to: View) => {
    land();
    const from = view.current,
      start = performance.now();
    const step = () => {
      const t = still() || !drawing.current ? 1 : Math.min(1, (performance.now() - start) / FLY),
        e = 1 - (1 - t) ** 3,
        k = from.k * (to.k / from.k) ** e,
        way = Math.abs(to.k - from.k) < 1e-6 ? e : (k - from.k) / (to.k - from.k); // straight, whatever the zoom
      view.current = t < 1 ? { k, x: from.x + (to.x - from.x) * way, y: from.y + (to.y - from.y) * way } : to;
      draw();
      flying.current = t < 1 ? requestAnimationFrame(step) : 0;
    };
    step();
  };
  /** The view with that note of the tree in its middle, as near as now. */
  const flyTo = (id: string) => {
    const n = tree.current?.tree.nodes.find((o) => o.id === id),
      { clientWidth: w, clientHeight: h } = box.current!,
      { k } = view.current;
    if (!n) return;
    touched.current = true;
    fly({ k, x: w / 2 - n.x * k, y: h / 2 - n.y * k });
  };

  // ── from one layout to another: the notes glide from where they stand on the screen to their new places
  const gliding = useRef<{ frame: number; end: () => void } | null>(null);
  /** Where everything stands on the screen now, to glide on from. */
  const standing = () => {
    const { x, y, k } = view.current,
      at = new Map<string, { x: number; y: number; r: number }>();
    if (shown.current === "tree" || !busy.current)
      for (const n of drawn()) at.set(n.id, { x: x + n.x * k, y: y + n.y * k, r: dotOf(n) * k });
    return at;
  };
  /** From there to where the layout shown has them; `then` once they stand. At once with reduced motion. */
  const glideFrom = (was: ReturnType<typeof standing>, then?: () => void) => {
    const { x, y, k } = view.current,
      graph = shown.current === "graph";
    const moves = drawn().flatMap((n) => {
      const o = was.get(n.id);
      if (!o) return [];
      return { n, from: { x: (o.x - x) / k, y: (o.y - y) / k, r: o.r / k }, to: { x: n.x, y: n.y, r: dotOf(n) } };
    });
    const put = (e: number) => {
      for (const { n, from, to } of moves) {
        n.x = from.x + (to.x - from.x) * e;
        n.y = from.y + (to.y - from.y) * e;
        n.r = from.r + (to.r - from.r) * e;
      }
    };
    const end = () => {
      cancelAnimationFrame(gliding.current?.frame ?? 0);
      gliding.current = null;
      for (const { n, to } of moves) {
        Object.assign(n, to);
        if (graph) delete n.r;
      }
      redraw();
      then?.();
    };
    const far = moves.some(({ from, to }) => Math.hypot(from.x - to.x, from.y - to.y) * k > 1);
    if (still() || !far || !drawing.current) return end();
    const start = performance.now();
    const step = () => {
      const t = (performance.now() - start) / GLIDE;
      if (t >= 1 || !drawing.current) return end();
      put(t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
      draw();
      gliding.current!.frame = requestAnimationFrame(step);
    };
    put(0);
    gliding.current = { frame: requestAnimationFrame(step), end };
  };
  /** The graph is laid out: it takes the tree's place, if that shows. */
  const leaveTree = () => {
    if (shown.current === "graph") return false;
    const was = standing();
    gliding.current?.end();
    point(null);
    keysAt([]);
    shown.current = "graph";
    names.current = new Map();
    fit();
    glideFrom(was, () => !still() && animate());
    return true;
  };

  // A topology edit keeps known places in a new layout; a weight-only edit updates the existing springs in place.
  const { topologyKey, linkKey, key } = useMemo(() => {
    const topologyKey = JSON.stringify([
      ids,
      prepared
        .map(({ source, target }) => JSON.stringify(source < target ? [source, target] : [target, source]))
        .sort(),
    ]);
    const linkKey = JSON.stringify(prepared.map(({ source, target, count, back }) => [source, target, count, back]));
    return { topologyKey, linkKey, key: `${topologyKey}\n--\n${linkKey}` };
  }, [ids, prepared]);
  const currentTopology = useRef<string | null>(null);
  const initial = useRef<{ force: Force; fit: boolean } | null>(null);
  useEffect(() => {
    if (asTree) return; // the force rests while the tree shows
    const name = `${keep ?? ""} ${ariaLabel}`;
    const remember = (f: Force) => {
      const m = new Map<string, { x: number; y: number }>();
      for (const n of f.nodes) m.set(n.id, { x: n.x, y: n.y });
      keepPlaces(name, compact ? undefined : keep, m);
    };

    let active = true,
      layoutFrame = 0;
    const cleanup = () => {
      active = false;
      if (layoutFrame) cancelAnimationFrame(layoutFrame);
    };
    const schedule = (f: Force, work: () => void) => {
      layoutFrame = requestAnimationFrame(() => {
        layoutFrame = 0;
        if (active && sim.current === f) work();
      });
    };
    const settle = (f: Force, done: () => void) => {
      const more = () => {
        if (f.settle(24)) done();
        else schedule(f, more);
      };
      more();
    };
    const finishInitial = (f: Force, first: { force: Force; fit: boolean }) => {
      if (!active || sim.current !== f || initial.current !== first) return;
      initial.current = null;
      remember(f);
      busy.current = false;
      setLaying(false);
      if (leaveTree()) return;
      if (first.fit || !touched.current) fit();
      else redraw();
      if (!still()) {
        f.breathe();
        animate();
      } // places kept are the ones at rest, before the breath
    };

    if (sim.current && currentTopology.current === topologyKey) {
      const f = sim.current;
      const changed = f.updateLinks(prepared),
        first = initial.current;
      // The first layout's frame belongs to this effect. A same-topology edit cleans it up, so resume its
      // settling loop on the existing force and keep the one fit for the final counts.
      if (first?.force === f) {
        if (changed) f.settleLinks();
        busy.current = true;
        setLaying(true);
        settle(f, () => finishInitial(f, first));
        return cleanup;
      }
      if (shown.current === "tree") {
        if (changed) f.settleLinks();
        settle(f, () => {
          if (changed) remember(f);
          leaveTree();
        });
        return cleanup;
      }
      if (changed || busy.current) {
        if (changed) f.settleLinks();
        if (still()) {
          cancelAnimationFrame(moving.current);
          moving.current = 0;
          busy.current = true;
          const done = () => {
            if (!active || sim.current !== f) return;
            remember(f);
            busy.current = false;
            setLaying(false);
            redraw();
          };
          settle(f, done);
          return cleanup;
        }
        busy.current = false;
        setLaying(false);
        redraw();
        animate();
      }
      return cleanup;
    }
    currentTopology.current = topologyKey;
    const kept = recall(name, compact ? undefined : keep);
    for (const n of sim.current?.nodes ?? []) kept.set(n.id, { x: n.x, y: n.y });
    // the labels' room at the zoom a small hub opens at (1: labels keep their screen size, so zooming in makes more)
    let label: ((id: string) => { w: number; h: number }) | undefined;
    const el = box.current,
      ctx = !compact && el ? document.createElement("canvas").getContext("2d") : null;
    if (ctx && el) {
      const css = getComputedStyle(el),
        size = parseFloat(css.getPropertyValue("--size-3xs")) || 11;
      ctx.font = `${size}px ${css.getPropertyValue("--font-sans").trim() || "sans-serif"}`;
      const text = new Map(nodes.map((n) => [n.id, n.label]));
      label = (id) => ({ w: ctx.measureText(text.get(id) ?? "").width, h: size * 1.25 });
    }
    const f = (sim.current = new Force(ids, prepared, kept, (id) => r.current.graph(id) + (compact ? 0 : 6), label));
    cancelAnimationFrame(moving.current);
    moving.current = 0;
    const first = { force: f, fit: !nodes.every((n) => kept.has(n.id)) };
    initial.current = first;
    const done = () => finishInitial(f, first);
    if (f.settle(24)) done();
    else {
      busy.current = true;
      setLaying(true);
      schedule(f, () => settle(f, done));
    }
    return cleanup;
    // `key` covers normalized nodes, pairs and counts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, asTree]);

  /** Gives the tree's notes their places in the box as it is. */
  const placeAll = () => {
    const t = tree.current!,
      el = box.current!,
      first = t.tree.roots[0];
    measure.current ??= measurer(inkOf(el).face);
    t.measure = measure.current;
    t.place = placeTree(t.tree, {
      width: el.clientWidth,
      height: el.clientHeight,
      radius: r.current.tree,
      name: (n) => nameRoom(n, t.file.get(n)!.label, n === first, t.measure),
    });
    t.low = Math.min(0.05, wholeTree().k * 0.8);
  };
  const treeKey = useMemo(
    () => asTree && JSON.stringify([root, linkKey, nodes.map((n) => [n.id, n.label])]),
    [asTree, root, linkKey, nodes],
  );
  // `treeKey` covers the root, the notes' names and the links
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const grown = useMemo(() => (treeKey ? treeOf(ids, prepared, root) : null), [treeKey]);
  const start = grown?.roots[0]?.id,
    from = start === undefined ? undefined : nodes.find((n) => n.id === start)?.label;
  useEffect(() => {
    if (!grown) return;
    const was = standing(),
      by = new Map(live.current.nodes.map((n) => [n.id, n])),
      leads = (n: TreeNode) => (n === grown.roots[0] ? Infinity : n.kids.length ? n.size : 0);
    gliding.current?.end();
    land();
    point(null);
    if (shown.current !== "tree" || tree.current?.at !== root) touched.current = false;
    cancelAnimationFrame(moving.current);
    moving.current = 0;
    busy.current = false;
    setLaying(false);
    shown.current = "tree";
    tree.current = {
      tree: grown,
      at: root,
      low: 0,
      file: new Map(grown.nodes.map((n) => [n, by.get(n.id)!])),
      rank: [...grown.nodes].sort((a, b) => leads(b) - leads(a) || degree.get(b.id)! - degree.get(a.id)!),
      place: { box: { x: 0, y: 0, width: 1, height: 1 }, lone: null },
      measure: () => 0,
    };
    placeAll();
    if (!touched.current) fit();
    glideFrom(was);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on another tree
  }, [grown]);
  // an icon, a colour: what the page says of a note, on the tree as it stands
  useEffect(() => {
    const by = new Map(nodes.map((n) => [n.id, n])),
      t = tree.current;
    if (t && asTree) for (const n of t.tree.nodes) t.file.set(n, by.get(n.id) ?? t.file.get(n)!);
  }, [nodes, asTree]);
  useEffect(redraw); // focus, labels, a new laying state

  // the size of the box, and the theme (colours are read from the page's tokens at each frame)
  useEffect(() => {
    const el = box.current!;
    let size = `${el.clientWidth} ${el.clientHeight}`;
    const ro = new ResizeObserver(() => {
      const now = `${el.clientWidth} ${el.clientHeight}`;
      if (touched.current) return redraw();
      if (now !== size && shown.current === "tree" && tree.current) {
        gliding.current?.end();
        placeAll(); // the tree takes the view's shape
      }
      size = now;
      fit();
    });
    ro.observe(el);
    // names measured before the page's face came get their room again
    let here = true;
    if (document.fonts?.status === "loading")
      void document.fonts.ready.then(() => {
        measure.current = null;
        if (!here || !tree.current || shown.current !== "tree") return;
        gliding.current?.end();
        placeAll();
        if (touched.current) redraw();
        else fit();
      });
    const mo = new MutationObserver(redraw);
    mo.observe(document.documentElement, { attributes: true });
    return () => {
      here = false;
      ro.disconnect();
      mo.disconnect();
      cancelAnimationFrame(frame.current);
      cancelAnimationFrame(moving.current);
      cancelAnimationFrame(gliding.current?.frame ?? 0);
      cancelAnimationFrame(flying.current);
      clearTimeout(leaving.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── the pointer: hover, click, drag a dot (the layout follows), drag the ground (pan), wheel (zoom)
  const moving = useRef(0);
  const animate = () => {
    if (moving.current) return;
    const tick = () => {
      if (!drawing.current) {
        paused.current = true;
        moving.current = 0;
        return;
      }
      const go = sim.current?.step() ?? false;
      draw();
      moving.current = go ? requestAnimationFrame(tick) : 0;
    };
    moving.current = requestAnimationFrame(tick);
  };
  useEffect(() => {
    if (!panelShown) return;
    redraw();
    if (paused.current) {
      paused.current = false;
      animate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on showing again
  }, [panelShown]);
  const world = (e: { clientX: number; clientY: number }) => {
    const b = canvas.current!.getBoundingClientRect(),
      { x, y, k } = view.current;
    return { x: (e.clientX - b.left - x) / k, y: (e.clientY - b.top - y) / k };
  };
  const nodeAt = (e: { clientX: number; clientY: number }) => {
    if (gliding.current) return null;
    const p = world(e),
      { x, y, k } = view.current,
      least = shown.current === "tree" ? 8 / k : 0; // a small dot of the tree still takes the pointer
    let best: SimNode | TreeNode | null = null,
      bd = Infinity;
    for (const n of drawn()) {
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < Math.max(dotOf(n) + 3 / k, least) && d < bd) {
        best = n;
        bd = d;
      }
    }
    // in the tree a name stands for its note too, unless a dot is nearer
    for (const o of names.current.values()) {
      const dx = p.x * k + x - o.x,
        dy = Math.abs(p.y * k + y - o.y);
      if (dx > -4 && dx < o.width + 3 && dy < o.height / 2 + 1 && (dy + 6) / k < bd) {
        best = o.n;
        bd = (dy + 6) / k;
      }
    }
    return best;
  };
  /** The pointer is on this note, or on none. */
  const point = (id: string | null) => {
    clearTimeout(leaving.current);
    if (id === hover.current) return;
    hover.current = id;
    const t = shown.current === "tree" ? tree.current : null;
    pointed.current = id && t ? pointAt(t.rank, prepared, id) : null;
    redraw();
  };
  // off a note of the tree its links stay lit for a moment, long enough to reach the key at an edge
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leave = (ms: number) => {
    if (!hover.current) return;
    clearTimeout(leaving.current);
    if (shown.current === "graph") point(null);
    else leaving.current = setTimeout(() => point(null), ms);
  };
  const press = useRef<{ id: string | null; sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(
    null,
  );
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || (busy.current && shown.current === "graph") || gliding.current) return;
    canvas.current!.setPointerCapture(e.pointerId);
    land();
    press.current = {
      id: nodeAt(e)?.id ?? null,
      sx: e.clientX,
      sy: e.clientY,
      vx: view.current.x,
      vy: view.current.y,
      moved: false,
    };
  };
  const move = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p) {
      const id = nodeAt(e)?.id;
      canvas.current!.style.cursor = id ? "pointer" : "grab";
      if (id) point(id);
      else leave(450);
      return;
    }
    if (!p.moved && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 3) return;
    p.moved = touched.current = true;
    if (p.id && shown.current === "graph") {
      const w = world(e);
      sim.current?.hold(p.id, w.x, w.y);
      animate();
    } else {
      canvas.current!.style.cursor = "grabbing";
      view.current = { ...view.current, x: p.vx + e.clientX - p.sx, y: p.vy + e.clientY - p.sy };
      redraw();
    }
  };
  const up = () => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    canvas.current!.style.cursor = p.id ? "pointer" : "grab";
    if (p.id && !p.moved) onOpen?.(p.id);
    else if (p.id && shown.current === "graph") {
      sim.current?.release(p.id);
      animate();
    }
  };
  useEffect(() => {
    const c = canvas.current!;
    if (compact) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (gliding.current) return;
      touched.current = true;
      land();
      const b = c.getBoundingClientRect(),
        mx = e.clientX - b.left,
        my = e.clientY - b.top,
        v = view.current;
      const low = shown.current === "tree" ? tree.current!.low : 0.05;
      const k = Math.min(4, Math.max(low, v.k * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015))));
      view.current = { k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k };
      redraw();
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  }, [compact]);

  return (
    <div ref={box} className={`note-graph${compact ? " compact" : ""}${laying ? " laying" : ""}`}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${ariaLabel}: ${nodes.length} note${nodes.length === 1 ? "" : "s"}, ${prepared.length} link${prepared.length === 1 ? "" : "s"}${from ? `, a tree from ${from}` : ""}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => {
          if (!press.current) leave(200);
        }}
        onContextMenu={(e) => {
          const n = onMenu && nodeAt(e);
          if (!n) return;
          e.preventDefault();
          onMenu(n.id, { x: e.clientX, y: e.clientY });
        }}
      />
      {laying && <span className="note-graph-wait">Laying out {nodes.length} notes…</span>}
      {!compact && (
        <span className="note-graph-keys">
          <Key
            size="sm"
            kind="quiet"
            round
            icon="screen-full"
            label="Fit to view"
            onClick={() => {
              touched.current = false;
              point(null);
              fly(whole());
            }}
          />
        </span>
      )}
      {edges.map(({ side, count, to }) => (
        <Key
          key={side}
          size="sm"
          className={`note-graph-edge ${side}`}
          aria-label={`${count} linked ${EDGES[side][1]}`}
          onPointerEnter={() => clearTimeout(leaving.current)}
          onPointerLeave={() => leave(200)}
          onClick={() => flyTo(to)}
        >
          {EDGES[side][0]} {count} linked
        </Key>
      ))}
    </div>
  );
}

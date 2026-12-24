// The note graph's layout (Obsidian's look), on d3-force: notes repel (Barnes–Hut, so a hub of thousands lays
// out in a moment), links pull their notes together, a weak gravity keeps islands near the middle, and no two
// dots overlap. Linked notes gather into clusters and the clusters push apart. The motion cools until it
// rests. Notes start on a spiral in link order (a note's neighbours beside it), so the layout has little to undo
// and a graph always opens the same way; a node kept from the last layout keeps its place, and a new one starts
// beside a known neighbour. A big hub takes fewer, coarser steps unseen: 3000 notes lay out in about a second.
// Given its labels' sizes, each note's footprint (its dot and the label under it) keeps clear of the others',
// so a long label never runs under a neighbour.
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type ForceLink,
  type Simulation,
  type SimulationNodeDatum,
} from "d3-force";

/** `r`: its dot's size on its way from the tree; else NoteGraph's own. */
export type SimNode = SimulationNodeDatum & { id: string; x: number; y: number; r?: number };
export type SimLink = { source: string; target: string; count?: number; back?: boolean };
export type PreparedLink = { source: string; target: string; count: number; strength: number; back: boolean };
export type LinkPair = { source: SimNode; target: SimNode; count: number; strength: number };
type ForceLinkData = { source: string | SimNode; target: string | SimNode; count: number; strength: number };

const MAX_COUNT = 64;
const MAX_LINK_PULL = 0.35;
const MAX_LINK_STIFFNESS = 0.5;

/** Positive finite values are floored to whole occurrences; invalid values and values under one act like one. */
function safeCount(count: number | undefined) {
  if (typeof count !== "number" || !Number.isFinite(count) || count <= 0) return 1;
  return Math.min(MAX_COUNT, Math.max(1, Math.floor(count)));
}

/** A bounded logarithmic strength shared by the link's rest length, spring and visible width. */
function countStrength(count: number) {
  return Math.log2(count) / Math.log2(MAX_COUNT);
}

const pairKey = (a: string, b: string) => JSON.stringify(a < b ? [a, b] : [b, a]);

/** One link per pair, named as its first entry is; repeated entries and both directions contribute their counts once.
 *  `back`: the target links to the source as well. */
export function prepareLinks(ids: readonly string[], links: readonly SimLink[]): PreparedLink[] {
  const known = new Set(ids),
    pairs = new Map<string, PreparedLink>();
  for (const link of links) {
    if (link.source === link.target || !known.has(link.source) || !known.has(link.target)) continue;
    const key = pairKey(link.source, link.target),
      count = safeCount(link.count),
      pair = pairs.get(key);
    if (pair) {
      pair.count = Math.min(MAX_COUNT, pair.count + count);
      pair.back ||= link.back === true || link.source !== pair.source;
    } else pairs.set(key, { source: link.source, target: link.target, count, strength: 0, back: link.back === true });
  }
  return [...pairs.values()].map((pair) => ({ ...pair, strength: countStrength(pair.count) }));
}

/** Count a neighbour once, regardless of the pair's weight or how many entries named it. */
export function linkDegrees(ids: readonly string[], links: readonly PreparedLink[]) {
  const degree = new Map(ids.map((id) => [id, 0]));
  for (const { source, target } of links) {
    degree.set(source, (degree.get(source) ?? 0) + 1);
    degree.set(target, (degree.get(target) ?? 0) + 1);
  }
  return degree;
}

const REPEL = -220; // how hard two notes push apart (d3: falls off with distance, so clusters separate)
const REACH = 1200; // repulsion stops past this: far clusters don't fling each other off
const LENGTH = 46; // a link's rest length
const GRAVITY = 0.015; // the pull to the middle, so islands and unlinked notes stay in view
// the motion as it shows (malachite#253; Logseq's graph was the model): one step a frame, damped heavily enough
// that a note glides in without overshooting (less damped, the footprints' push and the links' pull made dense
// clusters shake); a drag warms only the notes near the held one; the end eases to a stop, not a freeze mid-glide
const DAMP = 0.6; // velocityDecay: the share of a note's speed lost each step (d3's default 0.4; Logseq 0.5)
const THETA = 0.9; // Barnes–Hut on the frames shown (coarser, the repulsion flickers as notes cross the tree)
const HEAT = 0.05; // how warm a drag keeps the notes near it
const HOPS = 3; // a drag moves the notes this many links from the held one, each link 0.6 as much
const CALM = 90; // steps from letting go of a drag to cooled (1.5 s at 60 frames)
const GRACE = 45; // once cooled, steps at the usual damping (the footprints finish freeing overlaps)...
const EASE = 0.9; // ...then each step keeps this share less of its speed...
const STILL = 0.05; // ...until no note moves more than this a step (or 120 steps on): at rest

export class Force {
  nodes: SimNode[];
  /** Each link's two ends, resolved: what the picture draws. */
  pairs: LinkPair[];
  /** Links grouped by normalized count, for drawing each width in one canvas stroke. */
  buckets: { count: number; strength: number; pairs: LinkPair[] }[];
  private sim: Simulation<SimNode, undefined>;
  private linkForce: ForceLink<SimNode, ForceLinkData>;
  private links: PreparedLink[];
  private repel;
  private decay: number;
  /** Each note's neighbours (indices into `nodes`). */
  private near: number[][];
  /** From a drag until rest: how freely each note moves (by its links from the held one), and which was held. */
  private weight: Float64Array | null = null;
  private held = -1;
  /** Steps since the layout cooled. */
  private easing = 0;

  /** `label`: the size of a note's label, drawn centred under its dot (layout units). */
  constructor(
    ids: readonly string[],
    links: readonly PreparedLink[],
    from?: ReadonlyMap<string, { x: number; y: number }>,
    radius: (id: string) => number = () => 10,
    label?: (id: string) => { w: number; h: number },
  ) {
    this.nodes = ids.map((id) => ({ id, ...from?.get(id) }) as SimNode);
    const by = new Map(this.nodes.map((n) => [n.id, n]));
    const known = links
      .filter((l) => l.source !== l.target && by.has(l.source) && by.has(l.target))
      .map((l) => ({ ...l }));
    this.links = known;
    place(this.nodes, known, by);
    const index = new Map(this.nodes.map((m, i) => [m.id, i]));
    this.near = this.nodes.map(() => []);
    for (const l of known) {
      this.near[index.get(l.source)!].push(index.get(l.target)!);
      this.near[index.get(l.target)!].push(index.get(l.source)!);
    }
    const n = this.nodes.length,
      steps = n < 1000 ? 300 : n < 3000 ? 200 : 120;
    this.decay = 1 - 0.001 ** (1 / steps);
    // unseen, a big hub lays out on a coarser tree (faster); the frames shown use THETA
    this.repel = forceManyBody<SimNode>()
      .strength(REPEL)
      .distanceMax(REACH)
      .theta(n > 1000 ? 1.2 : THETA);
    const degree = linkDegrees(ids, known);
    const forceLinks: ForceLinkData[] = known.map((link) => ({
      ...link,
      source: by.get(link.source)!,
      target: by.get(link.target)!,
    }));
    this.linkForce = forceLink<SimNode, ForceLinkData>(forceLinks)
      .id((n) => n.id)
      .distance((link) => LENGTH * (1 - MAX_LINK_PULL * link.strength))
      .strength((link) => {
        const source = link.source as SimNode,
          target = link.target as SimNode;
        return (
          (1 / Math.min(degree.get(source.id)!, degree.get(target.id)!)) * (1 + MAX_LINK_STIFFNESS * link.strength)
        );
      });
    this.pairs = forceLinks as LinkPair[];
    this.buckets = this.group(this.pairs);
    this.sim = forceSimulation(this.nodes)
      .stop()
      .alphaDecay(this.decay)
      .velocityDecay(DAMP)
      .force("repel", this.repel)
      .force("link", this.linkForce)
      .force("x", forceX<SimNode>(0).strength(GRAVITY))
      .force("y", forceY<SimNode>(0).strength(GRAVITY))
      // ponytail: no overlap check past 2000 notes (its cost grows fastest); dots may touch there
      .force(
        "apart",
        n > 2000 ? null : label ? footprints(radius, label) : forceCollide<SimNode>((m) => radius(m.id) + 3),
      );
    // last: in a drag, each note's step weighed by how near it is to the held one (the far ones keep still)
    this.sim.force("near", () => {
      const w = this.weight;
      if (w)
        for (let i = 0; i < w.length; i++) {
          this.nodes[i].vx! *= w[i];
          this.nodes[i].vy! *= w[i];
        }
    });
    if (from && ids.length && ids.every((id) => from.has(id))) this.sim.alpha(0); // a known layout shows as it was left
  }

  /** Update weights on the same topology without replacing nodes or their places. */
  updateLinks(links: readonly PreparedLink[]) {
    if (links.length !== this.links.length) return false;
    const current = new Map(this.links.map((link) => [pairKey(link.source, link.target), link]));
    if (links.some((link) => !current.has(pairKey(link.source, link.target)))) return false;
    const changed = links.some((link) => {
      const old = current.get(pairKey(link.source, link.target))!;
      return old.count !== link.count || old.source !== link.source || old.target !== link.target;
    });
    if (!changed) return false;

    this.links = links.map((link) => ({ ...link }));
    const by = new Map(this.nodes.map((node) => [node.id, node]));
    const forceLinks: ForceLinkData[] = this.links.map((link) => ({
      ...link,
      source: by.get(link.source)!,
      target: by.get(link.target)!,
    }));
    this.linkForce.links(forceLinks);
    this.pairs = forceLinks as LinkPair[];
    this.buckets = this.group(this.pairs);
    return true;
  }

  /** Warm a sleeping layout gently after a weight edit; the current positions and view stay intact. */
  settleLinks(steps = 90, alpha = 0.12) {
    const heat = Math.max(this.sim.alpha(), alpha);
    this.easing = 0;
    this.weight = this.held >= 0 ? this.weight : null;
    this.sim
      .alphaTarget(0)
      .velocityDecay(DAMP)
      .alphaDecay(1 - (this.sim.alphaMin() / heat) ** (1 / steps))
      .alpha(heat);
  }

  private group(pairs: LinkPair[]) {
    const groups = new Map<number, { count: number; strength: number; pairs: LinkPair[] }>();
    for (const pair of pairs) {
      let group = groups.get(pair.count);
      if (!group) groups.set(pair.count, (group = { count: pair.count, strength: pair.strength, pairs: [] }));
      group.pairs.push(pair);
    }
    return [...groups.values()];
  }

  /** One step; false once the layout has come to rest: cooled, and then eased to a stop (no note moving more
   *  than STILL a step), not frozen mid-glide. */
  step(): boolean {
    if (this.sim.alpha() <= this.sim.alphaMin())
      this.sim.velocityDecay(1 - (1 - DAMP) * EASE ** Math.max(0, ++this.easing - GRACE));
    this.sim.tick();
    if (this.sim.alpha() > this.sim.alphaMin()) return true;
    let most = 0;
    for (const m of this.nodes) if (m.fx == null) most = Math.max(most, Math.hypot(m.vx!, m.vy!)); // this step's move
    if (most > STILL && this.easing < GRACE + 75) return true;
    for (const m of this.nodes) m.vx = m.vy = 0;
    this.easing = 0;
    this.weight = null;
    this.sim.velocityDecay(DAMP).alphaDecay(this.decay); // after a breath or a drag, the usual cooling
    return false;
  }

  /** From rest, a short visible warm-up: the notes drawn in a little toward their middle, then let go, back at
   *  rest in about `steps` steps (a second at 60 frames), so a graph that opens shows it is live. */
  breathe(steps = 60, by = 0.06) {
    const free = this.nodes.filter((n) => n.fx == null);
    if (!free.length) return;
    const cx = free.reduce((t, n) => t + n.x, 0) / free.length,
      cy = free.reduce((t, n) => t + n.y, 0) / free.length;
    for (const n of free) {
      n.x -= (n.x - cx) * by;
      n.y -= (n.y - cy) * by;
    }
    const a = 0.1;
    this.repel.theta(THETA);
    this.sim.alpha(a).alphaDecay(1 - (this.sim.alphaMin() / a) ** (1 / steps));
  }

  /** Runs to rest, or for `ms` at most (then false: call again); for a still picture, or a frame's share. */
  settle(ms = Infinity): boolean {
    const until = performance.now() + ms;
    while (performance.now() < until) if (!this.step()) return true;
    return false;
  }

  /** Moves a node by hand (a drag): it stays where it is put while held, and the notes near it follow, those
   *  further along its links less; the rest of the graph keeps still. */
  hold(id: string, x: number, y: number) {
    const i = this.nodes.findIndex((m) => m.id === id);
    if (i < 0) return;
    const n = this.nodes[i];
    n.fx = n.x = x;
    n.fy = n.y = y;
    if (!this.weight || this.held !== i) this.weight = this.around((this.held = i));
    this.repel.theta(THETA);
    this.easing = 0;
    this.sim.velocityDecay(DAMP).alphaTarget(HEAT).alpha(Math.max(this.sim.alpha(), HEAT));
  }
  /** Lets go of a held node: the notes near it settle, at rest in about CALM steps. */
  release(id: string) {
    const n = this.nodes.find((m) => m.id === id);
    if (n) n.fx = n.fy = null;
    this.sim.alphaTarget(0).alphaDecay(1 - (this.sim.alphaMin() / Math.max(this.sim.alpha(), HEAT)) ** (1 / CALM));
  }

  /** How freely each note moves while note `i` is dragged: 1 for it and its neighbours, 0.6 less each link
   *  further, nothing past HOPS links (the layout cools as Logseq drags: the near ones move, the far ones not). */
  private around(i: number) {
    const w = new Float64Array(this.nodes.length),
      depth = new Int32Array(this.nodes.length).fill(-1),
      queue = [i];
    depth[i] = 0;
    for (let q = 0; q < queue.length; q++) {
      const a = queue[q];
      w[a] = 0.6 ** Math.max(0, depth[a] - 1);
      if (depth[a] < HOPS)
        for (const b of this.near[a])
          if (depth[b] < 0) {
            depth[b] = depth[a] + 1;
            queue.push(b);
          }
    }
    return w;
  }
}

/** Two notes' footprints (the dot, and the label under it) pushed apart where they overlap, along the line
 *  between them; boxes swept along x, so it is cheap at every step. Like forceCollide, it acts at full strength
 *  whatever the layout's heat. */
function footprints(radius: (id: string) => number, label: (id: string) => { w: number; h: number }) {
  const PAD = 3,
    GAP = 4; // room around a footprint; the label's gap under its dot (NoteGraph draws it there)
  let nodes: SimNode[] = [],
    half: number[] = [],
    up: number[] = [],
    down: number[] = [];
  const force = () => {
    const left = (i: number) => nodes[i].x - half[i];
    const order = nodes.map((_, i) => i).sort((i, j) => left(i) - left(j));
    for (let a = 0; a < order.length; a++) {
      const i = order[a],
        p = nodes[i],
        right = p.x + half[i];
      for (let b = a + 1; b < order.length; b++) {
        const j = order[b],
          q = nodes[j];
        if (left(j) >= right) break;
        const ox = Math.min(right, q.x + half[j]) - left(j);
        const oy = Math.min(p.y + down[i], q.y + down[j]) - Math.max(p.y - up[i], q.y - up[j]);
        if (ox <= 0 || oy <= 0) continue;
        // apart along the line between the footprints' middles (not the shorter axis, which stacks wide labels
        // into a column): as far along it as frees one axis, half each
        let ux = q.x - p.x,
          uy = q.y + (down[j] - up[j]) / 2 - (p.y + (down[i] - up[i]) / 2);
        if (!ux && !uy) ux = 1; // one on top of the other: apart sideways
        const len = Math.hypot(ux, uy);
        ux /= len;
        uy /= len;
        const t =
          Math.min(
            Math.abs(ux) > 1e-6 ? ox / Math.abs(ux) : Infinity,
            Math.abs(uy) > 1e-6 ? oy / Math.abs(uy) : Infinity,
          ) / 2;
        p.vx! -= ux * t;
        p.vy! -= uy * t;
        q.vx! += ux * t;
        q.vy! += uy * t;
      }
    }
  };
  force.initialize = (ns: SimNode[]) => {
    nodes = ns;
    half = ns.map((n) => Math.max(radius(n.id), label(n.id).w / 2) + PAD);
    up = ns.map((n) => radius(n.id) + PAD);
    down = ns.map((n) => radius(n.id) + GAP + label(n.id).h + PAD);
  };
  return force;
}

/** Where the notes without a place start: beside a placed neighbour, else on the spiral in link order (from the
 *  best-linked note out, breadth first), so linked notes start together. */
function place(nodes: SimNode[], links: { source: string; target: string }[], by: Map<string, SimNode>) {
  const near = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const l of links) {
    near.get(l.source)!.push(l.target);
    near.get(l.target)!.push(l.source);
  }
  const open = nodes.filter((n) => n.x === undefined);
  if (!open.length) return;
  const order: SimNode[] = [],
    seen = new Set<string>();
  for (const s of [...open].sort((a, b) => near.get(b.id)!.length - near.get(a.id)!.length)) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const queue = [s];
    for (let i = 0; i < queue.length; i++) {
      order.push(queue[i]);
      for (const m of near.get(queue[i].id)!) {
        const o = by.get(m)!;
        if (!seen.has(m) && o.x === undefined) {
          seen.add(m);
          queue.push(o);
        }
      }
    }
  }
  order.forEach((n, i) => {
    const a = i * Math.PI * (3 - Math.sqrt(5)),
      beside = near
        .get(n.id)!
        .map((m) => by.get(m)!)
        .find((o) => o.x !== undefined && !open.includes(o));
    if (beside) {
      n.x = beside.x + 20 * Math.cos(a);
      n.y = beside.y + 20 * Math.sin(a);
      return;
    } // a new note: by its neighbour
    const r = 10 * Math.sqrt(0.5 + i);
    n.x = r * Math.cos(a);
    n.y = r * Math.sin(a);
  });
}

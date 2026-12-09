// Frame-to-frame motion of the note graph's layout, as NoteGraph shows it (one step a frame): how far each note
// moves between frames, how often a moving note turns back (jitter), and how much moves away from a drag
// (malachite#253). Used by test/graphMotion.test.ts; `node test/fixtures/graphMotion.ts` prints the numbers.
import { Force, type SimNode } from "../../src/graph/force.ts";
import { generateHub, type Hub } from "./graphHub.ts";

/** What NoteGraph gives the layout for a hub that is not compact: a dot's room and its label's size. */
export function forceFor(hub: Hub) {
  const degree = new Map<string, number>();
  for (const l of hub.links) {
    degree.set(l.source, (degree.get(l.source) ?? 0) + 1);
    degree.set(l.target, (degree.get(l.target) ?? 0) + 1);
  }
  const radius = (id: string) => 8 + Math.sqrt(degree.get(id) ?? 0) * 2 + 6;
  const label = (id: string) => ({ w: (hub.labels.get(id) ?? "").length * 6, h: 11 * 1.25 });
  return { force: new Force(hub.ids, hub.links, undefined, radius, label), radius, label, degree };
}

export type Motion = {
  frames: number;
  /** Turns back: a note moving more than MOVING in two frames running, the second against the first (cos < −0.5),
   *  per moving note-frame. */
  reversals: number;
  /** Notes that turned back three times or more. */
  shaking: number;
  /** The most any note moved in one frame, and in the last frame before rest (a stop while still moving). */
  peak: number;
  last: number;
  /** The most any note in `watch` moved in one frame. */
  watched: number;
};

const MOVING = 0.3; // layout units a frame (a third of a pixel at zoom 1): a smaller turn back is not seen

/** Steps `f` once a frame for `frames` frames (or until it rests, when `untilRest`), calling `each` before a step,
 *  and measures the motion. */
export function track(
  f: Force,
  frames: number,
  { each, untilRest = false, watch }: { each?: (i: number) => void; untilRest?: boolean; watch?: Set<string> } = {},
): Motion {
  const ns = f.nodes,
    n = ns.length;
  let px = ns.map((m) => m.x),
    py = ns.map((m) => m.y);
  let dx = new Float64Array(n),
    dy = new Float64Array(n);
  const turns = new Uint16Array(n);
  let reversals = 0,
    moving = 0,
    peak = 0,
    last = 0,
    watched = 0,
    i = 0;
  for (; i < frames; i++) {
    each?.(i);
    const go = f.step();
    const ex = new Float64Array(n),
      ey = new Float64Array(n);
    last = 0;
    for (let j = 0; j < n; j++) {
      const m = ns[j] as SimNode;
      ex[j] = m.x - px[j];
      ey[j] = m.y - py[j];
      const d = Math.hypot(ex[j], ey[j]),
        e = Math.hypot(dx[j], dy[j]);
      if (m.fx == null) {
        last = Math.max(last, d);
        peak = Math.max(peak, d);
        if (watch?.has(m.id)) watched = Math.max(watched, d);
      }
      if (d > MOVING && e > MOVING) {
        moving++;
        if ((ex[j] * dx[j] + ey[j] * dy[j]) / (d * e) < -0.5) {
          reversals++;
          turns[j]++;
        }
      }
    }
    px = ns.map((m) => m.x);
    py = ns.map((m) => m.y);
    dx = ex;
    dy = ey;
    if (untilRest && !go) {
      i++;
      break;
    }
  }
  return {
    frames: i,
    reversals: moving ? reversals / moving : 0,
    shaking: turns.filter((t) => t >= 3).length,
    peak,
    last,
    watched,
  };
}

/** Notes more than `hops` links from `id`. */
export function farFrom(hub: Hub, id: string, hops: number) {
  const near = new Map<string, string[]>(hub.ids.map((x) => [x, []]));
  for (const l of hub.links) {
    near.get(l.source)!.push(l.target);
    near.get(l.target)!.push(l.source);
  }
  const seen = new Set([id]);
  let ring = [id];
  for (let h = 0; h < hops; h++) {
    ring = ring.flatMap((x) => near.get(x)!).filter((x) => !seen.has(x) && seen.add(x));
  }
  return new Set(hub.ids.filter((x) => !seen.has(x)));
}

/** The three scenes: the opening (laid out unseen, then the breath to rest), staying still once at rest, and a
 *  drag (a topic note pulled 160 units over a second, held half a second, let go, to rest). */
export function scenes(size: number) {
  const hub = generateHub(size);
  const { force: f, degree } = forceFor(hub);
  const t = performance.now();
  f.settle();
  const layout = performance.now() - t;
  f.breathe();
  const open = track(f, 600, { untilRest: true });
  // at rest: let it run on as if warmed a little without being pulled; a resting layout barely moves
  f.breathe(60, 0);
  const rest = track(f, 600, { untilRest: true });
  // a drag: the best-linked topic note in the hub's middle topic
  const mid = hub.ids.filter((id) => hub.topic.get(id) === hub.topic.get(hub.ids[Math.floor(size / 2)]));
  const id = mid.sort((a, b) => (degree.get(b) ?? 0) - (degree.get(a) ?? 0))[0];
  const node = f.nodes.find((m) => m.id === id)!,
    x0 = node.x,
    y0 = node.y;
  const far = farFrom(hub, id, 3);
  const drag = track(f, 90, {
    watch: far,
    each: (i) => {
      const s = Math.min(1, i / 60);
      f.hold(id, x0 + 160 * s, y0 + 60 * s);
    },
  });
  f.release(id);
  const after = track(f, 1200, { untilRest: true, watch: far });
  return { layout, open, rest, drag, after };
}

if (import.meta.main)
  for (const size of [200, 1000, 3000]) {
    const r = scenes(size);
    const fmt = (m: Motion) =>
      `${m.frames}f rev ${(100 * m.reversals).toFixed(1)}% shaking ${m.shaking} peak ${m.peak.toFixed(2)} last ${m.last.toFixed(3)} far ${m.watched.toFixed(2)}`;
    console.log(`${size}: layout ${r.layout.toFixed(0)} ms`);
    for (const k of ["open", "rest", "drag", "after"] as const) console.log(`  ${k.padEnd(5)} ${fmt(r[k])}`);
  }

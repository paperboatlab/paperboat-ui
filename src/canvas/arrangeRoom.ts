// Arrange for a network without a direction, a physical model say: make room and keep the drawing. Only where parts
// stand on one another are columns and rows pushed apart; the wires' corners and whatever else is drawn go through the
// same mapping, so straight stays straight and nothing changes sides. What is drawn small moves as it is. No part is turned and none is laid out anew. A
// drawing with no part on another is left as it is, and so is what comes out: a second Arrange does nothing. No DOM, no
// React, and quick enough for the page's own thread.
import type { Point, Side } from "./wireRouting.ts";

export type RoomBlock = {
  id: string;
  /** Where the part stands and how large it is, a name beside or under it included. */
  x: number;
  y: number;
  width: number;
  height: number;
  /**
   * Its card in that box: from the left edge, at the top. A part's middle and its wires' room are the card's. Left out,
   * the box is the card.
   */
  card?: { x: number; width: number; height: number };
  /** Where each port's wire ends, from the box's top left. */
  ports: readonly { id: string; side: Side; x: number; y: number }[];
};

export type RoomWire = {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
  /** Its saved line where it has one, from the source: an end, the corners a person drew, the other end. */
  points?: readonly Point[];
};

export type RoomDrawing = {
  blocks: readonly RoomBlock[];
  wires: readonly RoomWire[];
  /** What else the diagram draws (a frame, a text, a picture), each by the points that place it. `text`: it is a
   *  label, which stays by the drawn shape it stands by. */
  marks?: readonly { id: string; points: readonly Point[]; text?: boolean }[];
};

/** An app's own: the grid its parts stand on, and the room between two of them. */
export type RoomMetrics = { grid?: number; gap?: number };

export type Room = {
  /** Every part's place. */
  blocks: Map<string, { x: number; y: number }>;
  /** The line of every wire that had one, ends and corners. Its ends alone: the corners go, and the router draws it. */
  wires: Map<string, Point[]>;
  marks: Map<string, Point[]>;
};

const GRID = 20;
const GAP = 16;
/** Parts whose middles are this near are one column (or row). */
const NEAR = 30;
/** The room a wire needs beside a part it runs past. */
const PAST = 40;
/** What the diagram draws this near along an axis keeps its form: a label's box, an arrow's head. */
const SMALL = 60;
/** How far from a drawn shape its label stands at most. */
const BESIDE = 40;
/** A text wider or taller than this is a title of the drawing, and no shape's label. */
const TITLE = 160;

/** A part by the middle of its card, and how far its box reaches from there. */
type Part = { block: RoomBlock; x: number; y: number; left: number; right: number; top: number; bottom: number };
type Axis = "x" | "y";

const cardOf = (b: RoomBlock) => b.card ?? { x: 0, width: b.width, height: b.height };
const partOf = (b: RoomBlock): Part => {
  const card = cardOf(b);
  const [w, h] = [card.x + card.width / 2, card.height / 2];
  return { block: b, x: b.x + w, y: b.y + h, left: w, right: b.width - w, top: h, bottom: b.height - h };
};

const portAt = (b: RoomBlock | undefined, id: string) => {
  const p = b?.ports.find((p) => p.id === id);
  return b && p ? { x: b.x + p.x, y: b.y + p.y, side: p.side } : undefined;
};

/** Whether two boxes stand on one another. */
const on = (a: RoomBlock, b: RoomBlock) =>
  a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
const crowded = (blocks: readonly RoomBlock[]) => blocks.some((a, i) => blocks.slice(i + 1).some((b) => on(a, b)));

/** Parts on one point, which no mapping of the drawing could ever part, spread on a grid in the model's order. */
function fanned(blocks: readonly RoomBlock[], metrics: Required<RoomMetrics>): RoomBlock[] {
  const piles = new Map<string, RoomBlock[]>();
  for (const b of blocks) {
    const m = partOf(b);
    const key = `${Math.round(m.x / metrics.grid)} ${Math.round(m.y / metrics.grid)}`;
    piles.set(key, [...(piles.get(key) ?? []), b]);
  }
  const moved = new Map<RoomBlock, { x: number; y: number }>();
  const up = (v: number) => Math.ceil(v / metrics.grid) * metrics.grid;
  for (const pile of piles.values()) {
    if (pile.length < 2) continue;
    const columns = Math.ceil(Math.sqrt(pile.length));
    const step = {
      x: up(Math.max(...pile.map((b) => b.width)) + metrics.gap),
      y: up(Math.max(...pile.map((b) => b.height)) + metrics.gap),
    };
    pile.forEach((b, i) => {
      moved.set(b, { x: b.x + (i % columns) * step.x, y: b.y + Math.floor(i / columns) * step.y });
    });
  }
  return blocks.map((b) => ({ ...b, ...moved.get(b) }));
}

/** The pairs of parts a wire joins in one straight line, up and down or level: its ports and corners all on it. */
function joins(blocks: readonly RoomBlock[], wires: readonly RoomWire[]) {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const upright: [string, string][] = [];
  const level: [string, string][] = [];
  for (const w of wires) {
    const a = portAt(byId.get(w.source), w.sourceHandle);
    const b = portAt(byId.get(w.target), w.targetHandle);
    if (!a || !b || w.source === w.target) continue;
    const through: Point[] = [...(w.points?.slice(1, -1) ?? []), [b.x, b.y]];
    if (through.every(([x]) => Math.abs(x - a.x) < 1.5)) upright.push([w.source, w.target]);
    else if (through.every(([, y]) => Math.abs(y - a.y) < 1.5)) level.push([w.source, w.target]);
  }
  return { upright, level };
}
type Straight = ReturnType<typeof joins>;

/** Parts whose coordinates nearly agree become one line of an axis, unless they share the other coordinate too. */
function lines(parts: Part[], key: Axis, other: Axis, joined: [string, string][]) {
  const same = new Map<number, Part[]>();
  for (const p of parts) {
    const at = Math.round(p[key]);
    same.set(at, [...(same.get(at) ?? []), p]);
  }
  const at: Part[][] = [];
  for (const [, group] of [...same].sort((a, b) => a[0] - b[0])) {
    const line = at.at(-1);
    if (
      line &&
      group[0][key] - line[0][key] <= NEAR &&
      !line.some((q) => group.some((p) => Math.abs(q[other] - p[other]) <= NEAR))
    )
      line.push(...group);
    else at.push([...group]);
  }
  const of = new Map(at.flatMap((l, k) => l.map((p) => [p.block.id, k])));
  return {
    of,
    at,
    // the lines a straight wire joins, which have to move by as much as each other for it to stay straight
    ties: joined.map(([a, b]) => [of.get(a)!, of.get(b)!] as const).filter(([i, j]) => i !== j),
    was: at.map((l) => l.map((p) => p[key]).sort((a, b) => a - b)[l.length >> 1]),
  };
}
type Lines = ReturnType<typeof lines>;

/**
 * The least places with every line where it was among the others and no two nearer than `room` asks, moved by whole
 * steps of the grid. No line moves less than the one before it, so a tie is held by moving every line from the one to
 * the other by as much, where none of those needs more room from another of them.
 */
function solve(line: Lines, room: (i: number, k: number) => number, grid: number): number[] {
  // how much further line k has to move than line i before it
  const more = line.was.map((at, k) =>
    line.was.slice(0, k).map((was, i) => Math.max(0, Math.ceil((room(i, k) - (at - was) - 0.01) / grid) * grid)),
  );
  // the nearest line before k that has to move less than it
  const short = more.map((row) => row.reduce((last, v, i) => (v > 0 ? i : last), -1));
  // the first of the lines each line moves with
  const first = line.was.map((_, k) => k);
  for (const tie of line.ties) {
    const [lo, hi] = [first[Math.min(...tie)], first.lastIndexOf(first[Math.max(...tie)])];
    if (short.slice(lo + 1, hi + 1).every((i) => i < lo)) first.fill(lo, lo, hi + 1);
  }
  const shift = line.was.map(() => 0);
  for (let lo = 0; lo < first.length; ) {
    const end = first.lastIndexOf(lo) + 1;
    let by = 0;
    for (let k = lo; k < end; k++) for (let i = 0; i < lo; i++) by = Math.max(by, shift[i] + more[k][i]);
    shift.fill(by, lo, end);
    lo = end;
  }
  return line.was.map((was, k) => was + shift[k]);
}

/** The mapping of one axis: each line's shift, the same across its parts, and even between two lines. */
function mapping(line: Lines, key: Axis, to: number[]): (v: number) => number {
  const [before, after] = key === "x" ? (["left", "right"] as const) : (["top", "bottom"] as const);
  const knots: [number, number][] = [];
  line.at.forEach((l, k) => {
    const d = to[k] - line.was[k];
    const lo = Math.min(...l.map((p) => p[key] - p[before]));
    const hi = Math.max(...l.map((p) => p[key] + p[after]));
    const from = k ? (line.was[k - 1] + line.was[k]) / 2 : -Infinity;
    const till = k + 1 < line.was.length ? (line.was[k] + line.was[k + 1]) / 2 : Infinity;
    knots.push([Math.max(lo, from), d], [Math.min(hi, till), d]);
  });
  return (v) => {
    if (v <= knots[0][0]) return v + knots[0][1];
    for (let i = 0; i + 1 < knots.length; i++) {
      const [a, da] = knots[i];
      const [b, db] = knots[i + 1];
      if (v >= a && v <= b) return v + (b > a ? da + ((db - da) * (v - a)) / (b - a) : db);
    }
    return v + knots[knots.length - 1][1];
  };
}

/** One push apart of what stands close: how far every part goes, and the mapping for everything else. */
function push(blocks: readonly RoomBlock[], straight: Straight, metrics: Required<RoomMetrics>) {
  const parts = blocks.map(partOf);
  const byId = new Map(parts.map((p) => [p.block.id, p]));
  const cols = lines(parts, "x", "y", straight.upright);
  const rows = lines(parts, "y", "x", straight.level);
  /** The pairs of lines where a straight wire that stays in the one runs past a part of the other. */
  const passed = (line: Lines, wires: [string, string][], along: Axis) => {
    const pairs = new Set<string>();
    for (const [a, b] of wires) {
      const [from, to] = [byId.get(a)![along], byId.get(b)![along]];
      for (const c of parts) {
        if ((c[along] - from) * (c[along] - to) >= 0) continue;
        const [i, k] = [line.of.get(a)!, line.of.get(c.block.id)!];
        pairs.add(`${i} ${k}`).add(`${k} ${i}`);
      }
    }
    return (i: number, k: number) => pairs.has(`${i} ${k}`);
  };
  const besideUpright = passed(cols, straight.upright, "y");
  const besideLevel = passed(rows, straight.level, "x");
  // parts beside each other keep their names clear of each other; a part may stand off its line's own place
  const across = solve(
    cols,
    (i, k) => {
      let room = besideUpright(i, k) ? PAST * 2 : 0;
      for (const a of cols.at[i])
        for (const b of cols.at[k])
          if (a.y - a.top < b.y + b.bottom + metrics.gap && b.y - b.top < a.y + a.bottom + metrics.gap)
            room = Math.max(room, a.right + b.left + metrics.gap + (a.x - cols.was[i]) - (b.x - cols.was[k]));
      return room;
    },
    metrics.grid,
  );
  const xOf = (p: Part) => p.x + across[cols.of.get(p.block.id)!] - cols.was[cols.of.get(p.block.id)!];
  const down = solve(
    rows,
    (i, k) => {
      let room = besideLevel(i, k) ? PAST * 1.5 : 0;
      for (const a of rows.at[i])
        for (const b of rows.at[k])
          if (xOf(a) - a.left < xOf(b) + b.right + metrics.gap && xOf(b) - b.left < xOf(a) + a.right + metrics.gap)
            room = Math.max(room, a.bottom + b.top + metrics.gap + (a.y - rows.was[i]) - (b.y - rows.was[k]));
      return room;
    },
    metrics.grid,
  );
  return {
    fx: mapping(cols, "x", across),
    fy: mapping(rows, "y", down),
    by: new Map(
      parts.map((p) => {
        const [c, r] = [cols.of.get(p.block.id)!, rows.of.get(p.block.id)!];
        return [p.block.id, { x: across[c] - cols.was[c], y: down[r] - rows.was[r] }];
      }),
    ),
  };
}

/**
 * One axis of what a mark draws after the mapping. Points near each other move as one, by what their middle moves, so
 * that a small shape keeps its size and form; what reaches further stretches with the drawing.
 */
function together(values: readonly number[], to: (v: number) => number): number[] {
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
  const out = new Array<number>(values.length);
  for (let i = 0, end = 0; i < order.length; i = end) {
    // at least this one, also where it is no number
    do end++;
    while (end < order.length && values[order[end]] - values[order[i]] <= SMALL);
    const middle = (values[order[i]] + values[order[end - 1]]) / 2;
    const by = to(middle) - middle;
    for (const k of order.slice(i, end)) out[k] = Math.round(values[k] + by);
  }
  return out;
}

type Mark = NonNullable<RoomDrawing["marks"]>[number];

const boxOf = (points: readonly Point[]) => {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};
const inside = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) =>
  a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;

/**
 * The drawn shape a text stands by, the nearest within BESIDE of its box, and where: `t` of the way along its stroke
 * from point `i`. A frame, wide and tall, is no such shape, and from inside one only a shape inside it too is stood by.
 */
function standsBy(text: Mark, marks: readonly Mark[]) {
  const box = boxOf(text.points);
  if (box.right - box.left > TITLE || box.bottom - box.top > TITLE) return;
  const [cx, cy] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  const shapes = marks.filter((m) => !m.text).map((mark) => ({ mark, box: boxOf(mark.points) }));
  const frame = (b: typeof box) => b.right - b.left > SMALL && b.bottom - b.top > SMALL;
  const around = shapes.filter((s) => frame(s.box) && inside(box, s.box));
  let best: { mark: Mark; i: number; t: number; far: number; off: number } | undefined;
  for (const shape of shapes) {
    if (frame(shape.box) || !around.every((f) => inside(shape.box, f.box))) continue;
    const { points } = shape.mark;
    for (let i = 0; i < points.length; i++) {
      const [[ax, ay], [bx, by]] = [points[i], points[i + 1] ?? points[i]];
      const stroke = boxOf([points[i], points[i + 1] ?? points[i]]);
      const far = Math.hypot(
        Math.max(stroke.left - box.right, box.left - stroke.right, 0),
        Math.max(stroke.top - box.bottom, box.top - stroke.bottom, 0),
      );
      const long = (bx - ax) ** 2 + (by - ay) ** 2;
      const t = long ? Math.min(1, Math.max(0, ((cx - ax) * (bx - ax) + (cy - ay) * (by - ay)) / long)) : 0;
      // of strokes as near, the one that runs closest to the text's middle
      const off = Math.hypot(cx - ax - t * (bx - ax), cy - ay - t * (by - ay));
      if (far <= BESIDE && (!best || far < best.far || (far === best.far && off < best.off)))
        best = { mark: shape.mark, i, t, far, off };
    }
  }
  return best;
}

/** Every drawn thing's points after the mapping: a text goes where the shape it stands by went, at its own size. */
function redrawn(marks: readonly Mark[], to: { fx: (v: number) => number; fy: (v: number) => number }) {
  const out = new Map(
    marks.map((mark) => {
      const xs = together(
        mark.points.map(([x]) => x),
        to.fx,
      );
      const ys = together(
        mark.points.map(([, y]) => y),
        to.fy,
      );
      return [mark.id, xs.map((x, i): Point => [x, ys[i]])];
    }),
  );
  for (const text of marks.filter((m) => m.text)) {
    const by = standsBy(text, marks);
    if (!by) continue;
    const { mark, i, t } = by;
    const next = Math.min(i + 1, mark.points.length - 1);
    const went = (k: number, a: 0 | 1) => out.get(mark.id)![k][a] - mark.points[k][a];
    const [dx, dy] = ([0, 1] as const).map((a) => went(i, a) * (1 - t) + went(next, a) * t);
    out.set(
      text.id,
      text.points.map(([x, y]): Point => [Math.round(x + dx), Math.round(y + dy)]),
    );
  }
  return out;
}

/**
 * A saved line after the mapping: its ends and corners go where the drawing went, and its first and last runs take the
 * ports' lines. Its ends alone where a run would then tilt or go through a part: the router draws that wire.
 */
function carried(
  w: RoomWire & { points: readonly Point[] },
  after: ReadonlyMap<string, RoomBlock>,
  to: { fx: (v: number) => number; fy: (v: number) => number },
  grid: number,
): Point[] {
  const all = w.points;
  const ends: Point[] = [all[0], all[all.length - 1]].map(([x, y]) => [Math.round(to.fx(x)), Math.round(to.fy(y))]);
  // a point drawn twice says nothing about which way its run goes
  const saved = all.filter(
    (p, i) => !i || Math.abs(p[0] - all[i - 1][0]) > 0.5 || Math.abs(p[1] - all[i - 1][1]) > 0.5,
  );
  const corners = saved.slice(1, -1);
  if (!corners.length) return ends;
  const is = [portAt(after.get(w.source), w.sourceHandle), portAt(after.get(w.target), w.targetHandle)];
  if (!is[0] || !is[1]) return ends;
  const snap = (v: number) => Math.round(v / grid) * grid;
  const mid: Point[] = corners.map(([x, y]) => [snap(to.fx(x)), snap(to.fy(y))]);
  // a turn of its own out of a port that faces across the saved run
  const turns: Point[][] = [[], []];
  for (const end of [0, 1] as const) {
    const order = corners.map((_, i) => (end ? corners.length - 1 - i : i));
    const first = order[0];
    const [p, q] = end ? [saved[saved.length - 1], saved[saved.length - 2]] : [saved[0], saved[1]];
    const along = Math.abs(p[1] - q[1]) < 0.5 ? 0 : 1;
    const at = is[end]!;
    const pos = [at.x, at.y];
    if ((at.side === "left" || at.side === "right" ? 0 : 1) !== along) {
      turns[end].push(along === 0 ? [at.x, mid[first][1]] : [mid[first][0], at.y]);
      continue;
    }
    const across = 1 - along;
    for (const i of order) {
      if (Math.abs(corners[i][across] - corners[first][across]) > 0.5) break;
      mid[i][across] = pos[across];
    }
    // a corner inside the card, between the port and its corner: the whole run moves out
    const ahead = at.side === "right" || at.side === "bottom" ? 1 : -1;
    if ((mid[first][along] - pos[along]) * ahead < grid / 2) {
      const was = corners[first][along];
      const round = ahead > 0 ? Math.ceil : Math.floor;
      const out = round((pos[along] + (ahead * grid) / 2) / grid) * grid;
      corners.forEach((c, i) => {
        if (Math.abs(c[along] - was) < 0.5) mid[i][along] = out;
      });
    }
  }
  const route: Point[] = [[is[0].x, is[0].y], ...turns[0], ...mid, ...turns[1], [is[1].x, is[1].y]];
  for (let i = 0; i + 1 < route.length; i++) {
    const [p, q] = [route[i], route[i + 1]];
    if (Math.abs(p[0] - q[0]) > 1 && Math.abs(p[1] - q[1]) > 1) return ends;
    for (const b of after.values()) {
      if ((i === 0 && b.id === w.source) || (i === route.length - 2 && b.id === w.target)) continue;
      const card = cardOf(b);
      const [left, right] = [b.x + card.x, b.x + card.x + card.width];
      if (
        Math.max(p[0], q[0]) > left + 2 &&
        Math.min(p[0], q[0]) < right - 2 &&
        Math.max(p[1], q[1]) > b.y + 2 &&
        Math.min(p[1], q[1]) < b.y + card.height - 2
      )
        return ends;
    }
  }
  return [ends[0], ...route.slice(1, -1), ends[1]];
}

/**
 * The drawing with room made, or null where no part stands on another: then nothing is to change. A part with no place
 * of its own yet is given where the app draws it, and the app writes that place whatever the answer.
 */
export function arrangeRoom(drawing: RoomDrawing, metrics: RoomMetrics = {}): Room | null {
  const m = { grid: GRID, gap: GAP, ...metrics };
  if (!crowded(drawing.blocks)) return null;
  const straight = joins(drawing.blocks, drawing.wires);
  let blocks = fanned(drawing.blocks, m);
  let fx = (v: number) => v;
  let fy = (v: number) => v;
  // once is nearly always enough; parts of unusual sizes may need another push
  for (let round = 0; round < 4 && crowded(blocks); round++) {
    const to = push(blocks, straight, m);
    blocks = blocks.map((b) => ({ ...b, x: b.x + to.by.get(b.id)!.x, y: b.y + to.by.get(b.id)!.y }));
    const [ax, ay] = [fx, fy];
    fx = (v) => to.fx(ax(v));
    fy = (v) => to.fy(ay(v));
  }
  // the part in the middle of the drawing stays where it was, so that the drawing stays in view and most of it unwritten
  const centre = (key: Axis) => {
    const at = drawing.blocks.map((b) => partOf(b)[key]);
    return (Math.min(...at) + Math.max(...at)) / 2;
  };
  const [cx, cy] = [centre("x"), centre("y")];
  const far = (b: RoomBlock) => Math.hypot(partOf(b).x - cx, partOf(b).y - cy);
  const anchor = drawing.blocks.reduce((best, b) => (far(b) < far(best) ? b : best));
  const stays = blocks.find((b) => b.id === anchor.id)!;
  const [dx, dy] = [anchor.x - stays.x, anchor.y - stays.y];
  blocks = blocks.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy }));
  const to = { fx: (v: number) => fx(v) + dx, fy: (v: number) => fy(v) + dy };

  const after = new Map(blocks.map((b) => [b.id, b]));
  return {
    blocks: new Map(blocks.map((b) => [b.id, { x: b.x, y: b.y }])),
    wires: new Map(
      drawing.wires.flatMap((w) =>
        w.points?.length ? [[w.id, carried({ ...w, points: w.points }, after, to, m.grid)]] : [],
      ),
    ),
    marks: redrawn(drawing.marks ?? [], to),
  };
}

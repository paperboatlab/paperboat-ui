// Draws the note graph's tree (tree.ts gives the places): the chains as curves and lines with an arrow at the linked
// file, the dots (dots.ts, as the graph's), and as many names as there is room for. The lines and the names keep their
// size on the screen at every zoom, so this works in screen px; only the dots grow with it. The names go by the size of
// the branch, the largest first, and one that would meet a name already placed waits until zooming in makes room.
// Pointing at a file lights all its links up, the chains and the others, with its chain from the root, and dims the rest.
import { drawDot, drawRing, type GraphNode, type Ink } from "./dots.ts";
import type { Pointed, Tree, TreeNode, TreePlace } from "./tree.ts";

export type View = { x: number; y: number; k: number }; // screen = layout × k + (x, y)

/** A name as it stands on the screen: its left edge, its middle, and what is written. */
export type TreeName = {
  n: TreeNode;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  size: number;
  weight: 400 | 500 | 600;
};

/** A tree ready to be drawn: its files by their names' rank, each with what the page says about it. */
export type TreePicture = {
  tree: Tree;
  place: TreePlace;
  rank: TreeNode[];
  file: Map<TreeNode, GraphNode>;
  measure: Measure;
};

export type Measure = (text: string, weight: 400 | 500 | 600) => number;

/** Measures names in the page's face: their width at 1 px, each once. */
export function measurer(face: string): Measure {
  const ctx = document.createElement("canvas").getContext("2d")!,
    known = new Map([400, 500, 600].map((weight) => [weight, new Map<string, number>()]));
  return (text, weight) => {
    const same = known.get(weight)!;
    let w = same.get(text);
    if (w === undefined) {
      ctx.font = `${weight} 100px ${face}`;
      same.set(text, (w = ctx.measureText(text).width / 100));
    }
    return w;
  };
}

const cut = (s: string, most: number) => (s.length > most ? `${s.slice(0, most - 1).trimEnd()}…` : s);
const ROOT = 15, // --size-md
  FILE = 12.5; // --size-xs
/** A name as the layout gives it room: cut at so many letters. */
const written = (n: TreeNode, label: string, root: boolean) =>
  ({
    text: cut(label, root ? 40 : 34),
    weight: root ? 600 : n.kids.length ? 500 : 400,
    size: root ? ROOT : FILE,
  }) as const;
/** The room a name takes in the layout. */
export function nameRoom(n: TreeNode, label: string, root: boolean, measure: Measure) {
  const { text, weight, size } = written(n, label, root);
  return measure(text, weight) * size;
}

const BIG = 150; // a branch of more files is a large one: a heavier line, a larger name
const CLOSE = 0.8, // the zoom from which names have the size the layout gave them room for
  DOTS = 0.5, // from which the dots are more than points
  ARROWS = 0.35,
  CURVE = 12, // kept from a name to the files it fans out to, for the lines between them
  CROWD = 60, // a file with more links than this keeps the names of the root's branches...
  NAMED = 26; // ...and names only so many of the files it is linked to
const crowded = (pointed?: Pointed | null) => !!pointed && pointed.links.length > CROWD;

type About = { focus?: string; pointed?: Pointed | null };

/** The names there is room for, the most important first: what the pointer is about, or else the open note. */
function placeNames(p: TreePicture, view: View, width: number, height: number, { focus, pointed }: About) {
  const { k } = view,
    close = k >= CLOSE,
    placed = new Map<TreeNode, TreeName>(),
    rows = new Map<number, TreeName[]>();
  /** Whether it is written now; `whole`: not cut to its room, over names that are dimmed. */
  const place = (n: TreeNode, whole = false) => {
    const x0 = view.x + n.x * k,
      y = view.y + n.y * k;
    if (x0 < -260 || x0 > width + 20 || y < -20 || y > height + 20 || placed.has(n)) return false;
    const root = n === p.tree.roots[0],
      leads = n.kids.length > 0,
      label = p.file.get(n)!.label,
      as = written(n, label, root),
      weight = n.columns && !close ? 600 : as.weight,
      size = root || close ? as.size : n.columns ? (n.size > BIG ? 13 : 12) : leads ? 11.5 : 11,
      x = x0 + Math.max(n.r * k, 2) + (close ? 8 * k : n.id === focus ? 9 : 4); // clear of the open note's ring
    let text = k < DOTS ? label : as.text,
      w = p.measure(text, weight) * size;
    if (!root && !whole) {
      // no further than its room, nor onto the files it fans out to while these are more than points
      const fan = !close && k > ARROWS && leads && !n.columns,
        end = fan ? Math.min(n.room, n.kids[0].x - n.kids[0].r - CURVE) : n.room,
        room = view.x + end * k - x - 2;
      // one that is only a little too long stays whole, up to the dots: "Run 4…" would say nothing
      if (w > room + (fan ? CURVE * k : 0)) {
        const letters = Math.floor((text.length * room) / w) - 1;
        if (letters < (close || fan ? 5 : 11)) return false;
        text = `${text.slice(0, letters).trimEnd()}…`;
        w = p.measure(text, weight) * size;
      }
    }
    const row = Math.floor(y / 14),
      h = size * 1.12;
    for (let r = row - 2; r <= row + 2; r++)
      for (const o of rows.get(r) ?? [])
        if (Math.abs(o.y - y) < (h + o.height) / 2 && x < o.x + o.width + 5 && o.x < x + w + 5) return false;
    const name = { n, x, y, width: w, height: h, text, size, weight };
    placed.set(n, name);
    const same = rows.get(row);
    if (same) same.push(name);
    else rows.set(row, [name]);
    return true;
  };
  if (pointed) {
    for (let n: TreeNode | null = pointed.n; n; n = n.parent) place(n, true);
    const crowd = crowded(pointed);
    if (crowd) for (const n of p.rank) if (n.parent === p.tree.roots[0]) place(n);
    let left = crowd ? NAMED : Infinity;
    for (const { to } of pointed.links) if (left > 0 && place(to, true)) left--;
    if (crowd) return placed;
  } else for (const n of p.rank) if (n.id === focus) place(n);
  for (const n of p.rank) place(n);
  return placed;
}

/** Draws the tree, in screen px, and gives the names it wrote. `moving`: files on their way to their places, so only
 *  the dots and a curve for each chain. */
export function drawTree(
  ctx: CanvasRenderingContext2D,
  p: TreePicture,
  ink: Ink,
  view: View,
  o: About & { width: number; height: number; moving: boolean; redraw: () => void },
): Map<TreeNode, TreeName> {
  const { k } = view,
    { width, height, pointed } = o,
    dim = pointed ? 0.2 : 1, // what the pointer isn't about
    { nodes } = p.tree,
    X = (x: number) => view.x + x * k,
    Y = (y: number) => view.y + y * k,
    names = o.moving ? new Map<TreeNode, TreeName>() : placeNames(p, view, width, height, o);

  const point = Math.min(1.5, 27 * k * 0.46), // the least a dot shows: rows of them never touch
    dot = (n: TreeNode) => Math.max(n.r * k, pointed?.keep.has(n) ? 2.6 : point),
    off = (x0: number, y0: number, x1: number, y1: number) =>
      Math.max(x0, x1) < -9 || Math.min(x0, x1) > width + 9 || Math.max(y0, y1) < -9 || Math.min(y0, y1) > height + 9,
    arrow = Math.min(1, Math.max(0.45, k * 1.15)),
    /** Where the line to a file ends, and where the lines from it start: after its name. */
    into = (n: TreeNode) => X(n.x) - dot(n) - 2,
    from = (n: TreeNode) => {
      const name = names.get(n);
      return name ? name.x + name.width + 4 : X(n.x) + dot(n) + 2;
    },
    tip = (n: TreeNode) => into(n) - (k > ARROWS && !o.moving ? 5 * arrow : 0);

  const bend = Math.min(16 * k, 16);
  /** The line from a file's parent to it: a fan's curve, a column's branch, or back to the start of a further row. */
  const chain = (n: TreeNode) => {
    const parent = n.parent!,
      y0 = Y(parent.y),
      y1 = Y(n.y),
      end = tip(n);
    if (o.moving || (n.stem === null && n.turn === null)) {
      const start = Math.min(from(parent), into(n) - 6),
        mid = (start + end) / 2;
      if (off(start, y0, end, y1)) return;
      ctx.moveTo(start, y0);
      ctx.bezierCurveTo(mid, y0, mid, y1, end, y1);
    } else if (n.stem !== null) {
      const x = X(n.stem);
      if (off(x, y1 - bend, end, y1)) return;
      ctx.moveTo(x, y1 - bend);
      ctx.quadraticCurveTo(x, y1, x + bend, y1);
      ctx.lineTo(end, y1);
    } else {
      const start = from(parent),
        right = start + 14 * k,
        left = into(n) - 26 * k,
        over = Y(n.turn!);
      if (off(Math.min(left, start), Math.min(y0, over), Math.max(right, end), Math.max(y0, y1))) return;
      ctx.moveTo(start, y0);
      ctx.arcTo(right, y0, right, over, bend / 2);
      ctx.arcTo(right, over, left, over, bend / 2);
      ctx.arcTo(left, over, left, y1, bend / 2);
      ctx.arcTo(left, y1, end, y1, bend / 2);
      ctx.lineTo(end, y1);
    }
  };
  /** Down a column's line: from the line at the top, or from under the file itself. */
  const stem = (n: TreeNode, x: number, to: number) => {
    const y = Y(n.y),
      start = x < from(n) - 2 ? y + (names.has(n) ? 9 : Math.max(n.r * k, 1)) : y;
    ctx.moveTo(x, Math.min(start, to));
    ctx.lineTo(x, to);
  };

  /** The arrows of the link a file hangs on, at its end. */
  const heads = (n: TreeNode) => {
    const x = into(n),
      y = Y(n.y);
    if (k <= ARROWS || off(x, y, x, y)) return;
    if (n.out) head(ctx, x, y, arrow);
    if (n.back) head(ctx, x - (n.out ? 14 : 7) * arrow, y, -arrow);
  };

  // the chains: one stroke for all of them keeps 7 000 cheap
  ctx.lineJoin = "round";
  ctx.strokeStyle = ctx.fillStyle = ink.v("--graph-chain");
  ctx.globalAlpha = (pointed ? 0.16 : 1) * (k < 0.12 ? 0.6 : k < 0.2 ? 0.75 : 1);
  const line = k < CLOSE ? Math.max(0.55, Math.min(1, k * 2.4)) : 1.5;
  ctx.lineWidth = line;
  ctx.beginPath();
  for (const n of nodes) if (n.parent) chain(n);
  ctx.stroke();
  if (!o.moving) {
    for (const big of [false, true]) {
      ctx.lineWidth = (k < CLOSE ? 1 : 1.5) * (big ? 1.5 : 1);
      ctx.beginPath();
      for (const n of nodes) {
        if (!n.columns || (n.size > BIG || !n.parent) !== big) continue;
        const y = Y(n.y),
          last = X(n.columns.at(-1)!.x);
        if (off(X(n.x), y, Math.max(X(n.room), last), Y(Math.max(...n.columns.map((c) => c.y))))) continue;
        if (last > from(n)) {
          ctx.moveTo(from(n), y);
          ctx.lineTo(last, y);
        }
        for (const c of n.columns) stem(n, X(c.x), Y(c.y) - bend / 2);
      }
      ctx.stroke();
    }
    ctx.beginPath();
    for (const n of nodes) if (n.parent) heads(n);
    ctx.fill();
  }

  if (pointed) {
    const { n, links } = pointed,
      many = links.length,
      tips: [x: number, y: number, size: number][] = [];
    /** The whole line from a file's parent to it, with its part of the column's line. */
    const way = (c: TreeNode) => {
      if (c.stem !== null) {
        const parent = c.parent!,
          x = X(c.stem),
          to = Y(c.y) - bend / 2;
        if (x > from(parent)) {
          ctx.moveTo(from(parent), Y(parent.y));
          ctx.lineTo(x, Y(parent.y));
          ctx.lineTo(x, to);
        } else stem(parent, x, to);
      }
      chain(c);
    };
    ctx.strokeStyle = ctx.fillStyle = ink.v("--accent");
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let c = n; c.parent; c = c.parent) way(c);
    ctx.stroke();
    // its links: thinner and lighter the more there are
    ctx.lineWidth = many > CROWD ? 0.8 : many > 20 ? 1.1 : 1.4;
    ctx.globalAlpha = many > 200 ? 0.32 : many > CROWD ? 0.5 : many > 20 ? 0.85 : 1;
    ctx.beginPath();
    for (const { to, out, back } of links) {
      if (to === n.parent) continue; // on its chain
      if (to.parent === n) {
        way(to);
        continue;
      }
      // from the end of the left one's name to the right one, or round the left of both where one stands over the other
      const [a, b, there, here] = into(to) > from(n) ? [n, to, out, back] : [to, n, back, out],
        y0 = Y(a.y),
        y1 = Y(b.y);
      if (into(b) > from(a) + 24) {
        const x0 = from(a) + 1,
          x1 = into(b),
          reach = Math.max(26, Math.min(260, (x1 - x0) / 2));
        ctx.moveTo(x0 + (here ? 5 : 0), y0);
        ctx.bezierCurveTo(x0 + reach, y0, x1 - reach, y1, x1 - (there ? 5 : 0), y1);
        if (there) tips.push([x1, y1, 1.15]);
        if (here) tips.push([x0, y0, -1.15]);
      } else {
        const x0 = into(a),
          x1 = into(b),
          left = Math.min(x0, x1) - 16 - Math.min(90, Math.abs(y0 - y1) * 0.3);
        ctx.moveTo(x0 - (here ? 5 : 0), y0);
        ctx.bezierCurveTo(left, y0, left, y1, x1 - (there ? 5 : 0), y1);
        if (there) tips.push([x1, y1, 1.15]);
        if (here) tips.push([x0, y0, 1.15]);
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    for (let c = n; c.parent; c = c.parent) heads(c);
    for (const c of n.kids) heads(c);
    for (const [x, y, size] of tips) head(ctx, x, y, size);
    ctx.fill();
  }

  // the files: far out as points, a stroke of each colour; what the pointer is about over the rest
  for (const on of pointed ? [false, true] : [true]) {
    const some = pointed ? nodes.filter((n) => pointed.keep.has(n) === on) : nodes;
    if (k >= DOTS) {
      ctx.save();
      ctx.translate(view.x, view.y);
      ctx.scale(k, k);
      for (const n of some)
        if (!off(X(n.x - n.r), Y(n.y - n.r), X(n.x + n.r), Y(n.y + n.r)))
          drawDot(ctx, ink, p.file.get(n)!, n, { k, far: !on, ring: n.id === o.focus, redraw: o.redraw });
      ctx.restore();
      continue;
    }
    const tones = new Map<string, TreeNode[]>();
    for (const n of some) {
      const g = p.file.get(n)!,
        colour = g.missing ? ink.muted : ink.tone(g.tone),
        same = tones.get(colour);
      if (same) same.push(n);
      else tones.set(colour, [n]);
    }
    ctx.globalAlpha = on ? 1 : dim;
    for (const [colour, same] of tones) {
      ctx.fillStyle = colour;
      ctx.beginPath();
      for (const n of same) {
        const x = X(n.x),
          y = Y(n.y),
          r = dot(n);
        if (off(x, y, x, y)) continue;
        if (r < 1.8) ctx.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
        else {
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, 2 * Math.PI);
        }
      }
      ctx.fill();
    }
    for (const n of some) if (n.id === o.focus) drawRing(ctx, ink, { x: X(n.x), y: Y(n.y), r: dot(n) }, true);
  }

  // the names over them, ringed in the ground's colour, so no line crosses a letter
  ctx.globalAlpha = 1;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.strokeStyle = ink.sunken;
  for (const { n, x, y, size, weight, text } of names.values()) {
    const on = !pointed || crowded(pointed) || pointed.keep.has(n);
    ctx.globalAlpha = on ? 1 : dim;
    ctx.font = `${weight} ${size}px ${ink.face}`;
    ctx.lineWidth = size * (n.kids.length ? 0.5 : 0.34);
    if (on) ctx.strokeText(text, x, y + size * 0.35);
    ctx.fillStyle = n === pointed?.n || p.file.get(n)!.icon === "markdown" ? ink.text : ink.muted;
    ctx.fillText(text, x, y + size * 0.35);
  }
  const { lone } = p.place;
  if (lone && !o.moving && X(lone.x) < width - 20) {
    const words = "Not linked",
      size = 12;
    ctx.globalAlpha = dim;
    ctx.font = `600 ${size}px ${ink.face}`;
    ctx.fillStyle = ink.muted;
    ctx.fillText(
      words,
      Math.min(X(lone.x), width - 8 - ctx.measureText(words).width),
      Math.min(Y(lone.y), Y(lone.y + 21) - 13),
    );
  }
  return names;
}

export type Side = "up" | "down" | "left" | "right";

/** The linked files that are out of view: on which side, how many, and the nearest of them. */
export function outOfView({ n, links }: Pointed, view: View, width: number, height: number) {
  const sides = new Map<Side, { side: Side; count: number; nearest: TreeNode }>(),
    way = (to: TreeNode) => Math.hypot(to.x - n.x, to.y - n.y);
  for (const { to } of links) {
    const x = view.x + to.x * view.k,
      y = view.y + to.y * view.k,
      side = y < 4 ? "up" : y > height - 4 ? "down" : x < 4 ? "left" : x > width - 4 ? "right" : null;
    if (!side) continue;
    const s = sides.get(side);
    if (!s) sides.set(side, { side, count: 1, nearest: to });
    else {
      s.count++;
      if (way(to) < way(s.nearest)) s.nearest = to;
    }
  }
  return [...sides.values()];
}

/** An arrow head with its tip at (x, y), pointing right; left with a size below 0. */
function head(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.moveTo(x, y);
  ctx.lineTo(x - 6 * size, y - 3.4 * size);
  ctx.lineTo(x - 6 * size, y + 3.4 * size);
  ctx.closePath();
}

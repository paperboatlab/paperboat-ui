// Draws the note graph's tree (tree.ts gives the places): the chains as curves and lines with an arrow at the linked
// file, the dots (dots.ts, as the graph's), and as many names as there is room for. The lines and the names keep their
// size on the screen at every zoom, so this works in screen px; only the dots grow with it. The names go by the size of
// the branch, the largest first, and one that would meet a name already placed waits until zooming in makes room.
import { drawDot, drawRing, type GraphNode, type Ink } from "./dots.ts";
import type { Tree, TreeNode, TreePlace } from "./tree.ts";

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
  ARROWS = 0.35;

/** The names there is room for, the most important first. `first`: those before all others. */
function placeNames(
  p: TreePicture,
  view: View,
  width: number,
  height: number,
  first: readonly TreeNode[],
  focus?: string,
) {
  const { k } = view,
    close = k >= CLOSE,
    placed = new Map<TreeNode, TreeName>(),
    rows = new Map<number, TreeName[]>();
  const place = (n: TreeNode) => {
    const x0 = view.x + n.x * k,
      y = view.y + n.y * k;
    if (x0 < -260 || x0 > width + 20 || y < -20 || y > height + 20 || placed.has(n)) return;
    const root = n === p.tree.roots[0],
      leads = n.kids.length > 0,
      label = p.file.get(n)!.label,
      as = written(n, label, root),
      weight = n.columns && !close ? 600 : as.weight,
      size = root || close ? as.size : n.columns ? (n.size > BIG ? 13 : 12) : leads ? 11.5 : 11,
      x = x0 + Math.max(n.r * k, 2) + (close ? 8 * k : n.id === focus ? 9 : 4); // clear of the open note's ring
    let text = k < DOTS ? label : as.text,
      w = p.measure(text, weight) * size;
    if (!root) {
      // no further than its room, nor onto the files it fans out to
      let room = view.x + n.room * k - x - 2;
      if (!close && k >= DOTS && leads && !n.columns)
        room = Math.min(room, view.x + (n.kids[0].x - n.kids[0].r) * k - x - 20);
      if (w > room) {
        const letters = Math.floor((text.length * room) / w) - 1;
        if (letters < (close ? 5 : 11)) return;
        text = `${text.slice(0, letters).trimEnd()}…`;
        w = p.measure(text, weight) * size;
      }
    }
    const row = Math.floor(y / 14),
      h = size * 1.12;
    for (let r = row - 2; r <= row + 2; r++)
      for (const o of rows.get(r) ?? [])
        if (Math.abs(o.y - y) < (h + o.height) / 2 && x < o.x + o.width + 5 && o.x < x + w + 5) return;
    const name = { n, x, y, width: w, height: h, text, size, weight };
    placed.set(n, name);
    const same = rows.get(row);
    if (same) same.push(name);
    else rows.set(row, [name]);
  };
  for (const n of first) place(n);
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
  o: { width: number; height: number; focus?: string; moving: boolean; redraw: () => void },
): Map<TreeNode, TreeName> {
  const { k } = view,
    { width, height } = o,
    { nodes } = p.tree,
    X = (x: number) => view.x + x * k,
    Y = (y: number) => view.y + y * k,
    focus = nodes.filter((n) => n.id === o.focus),
    names = o.moving ? new Map<TreeNode, TreeName>() : placeNames(p, view, width, height, focus, o.focus);

  const point = Math.min(1.5, 27 * k * 0.46), // the least a dot shows: rows of them never touch
    dot = (n: TreeNode) => Math.max(n.r * k, point),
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

  // the chains: one stroke for all of them keeps 7 000 cheap
  ctx.lineJoin = "round";
  ctx.strokeStyle = ctx.fillStyle = ink.v("--graph-chain");
  ctx.globalAlpha = k < 0.12 ? 0.6 : k < 0.2 ? 0.75 : 1;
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
    if (k > ARROWS) {
      ctx.beginPath();
      for (const n of nodes) {
        if (!n.parent) continue;
        const x = into(n),
          y = Y(n.y);
        if (off(x, y, x, y)) continue;
        if (n.out) head(ctx, x, y, arrow);
        if (n.back) head(ctx, x - (n.out ? 14 : 7) * arrow, y, -arrow);
      }
      ctx.fill();
    }
  }

  // the files: far out as points, a stroke of each colour
  ctx.globalAlpha = 1;
  if (k < DOTS) {
    const tones = new Map<string, TreeNode[]>();
    for (const n of nodes) {
      const g = p.file.get(n)!,
        colour = g.missing ? ink.muted : ink.tone(g.tone),
        same = tones.get(colour);
      if (same) same.push(n);
      else tones.set(colour, [n]);
    }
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
    for (const n of focus) drawRing(ctx, ink, { x: X(n.x), y: Y(n.y), r: dot(n) }, true);
  } else {
    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(k, k);
    for (const n of nodes)
      if (!off(X(n.x - n.r), Y(n.y - n.r), X(n.x + n.r), Y(n.y + n.r)))
        drawDot(ctx, ink, p.file.get(n)!, n, { k, far: false, ring: n.id === o.focus, redraw: o.redraw });
    ctx.restore();
  }

  // the names over them, ringed in the ground's colour, so no line crosses a letter
  ctx.globalAlpha = 1;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.strokeStyle = ink.sunken;
  for (const { n, x, y, size, weight, text } of names.values()) {
    ctx.font = `${weight} ${size}px ${ink.face}`;
    ctx.lineWidth = size * (n.kids.length ? 0.5 : 0.34);
    ctx.strokeText(text, x, y + size * 0.35);
    ctx.fillStyle = p.file.get(n)!.icon === "markdown" ? ink.text : ink.muted;
    ctx.fillText(text, x, y + size * 0.35);
  }
  const { lone } = p.place;
  if (lone && !o.moving && X(lone.x) < width - 20) {
    const words = "Not linked",
      size = 12;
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

/** An arrow head with its tip at (x, y), pointing right; left with a size below 0. */
function head(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.moveTo(x, y);
  ctx.lineTo(x - 6 * size, y - 3.4 * size);
  ctx.lineTo(x - 6 * size, y + 3.4 * size);
  ctx.closePath();
}

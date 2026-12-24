// The note graph's other layout, a tree read from one file, the root, at the left: pure, so test/graphTree.test.ts runs
// it (NoteGraph draws it). `treeOf` hangs every file on its chain from the root, `placeTree` gives each its place.
// A chain follows the links a file makes, the shortest way; only a file that no such chain reaches hangs from a file it
// links to, or a note that everybody links to (a list of symbols) would pull hundreds of files off their own branch.
// A file's own files fan out to its right while the fan is short. Past about 40 rows the file's line runs along the
// top, and they stand in columns under it: the same rule at every depth, so a branch looks like a small hub. A chain
// that goes on and on (a logbook whose notes each link the one before) goes on in the next row, as text does.
// Files linked to each other but not to the root are trees of their own after the first; a file with no link at all
// stands at the end.

export type TreeLink = { source: string; target: string; back?: boolean };

export type TreeNode = {
  id: string;
  parent: TreeNode | null;
  kids: TreeNode[];
  /** Links from its tree's first file; -1 for a file with no link at all. */
  level: number;
  /** The link it hangs on: its parent links to it (`out`), it links to its parent (`back`), or both. */
  out: boolean;
  back: boolean;
  /** The files on its branch, itself included. */
  size: number;
  /** Its dot, and where the room for its name ends. */
  x: number;
  y: number;
  r: number;
  room: number;
  /** The line of the column it stands in (x); null in a fan, and for a tree's first file. */
  stem: number | null;
  /** It begins the next row of a long chain: the height at which the line from its parent comes back to the left. */
  turn: number | null;
  /** Its files stand in columns: each one's line (x) and where that ends (y). Null while they fan out. */
  columns: { x: number; y: number }[] | null;
  /** How its branch is put together: placeTree's own. */
  branch: Branch;
};

export type Tree = {
  /** Every file, once; a parent stands before its files. */
  nodes: TreeNode[];
  /** Each tree's first file: the root, then the ones of files linked to each other but not to it, the largest first. */
  roots: TreeNode[];
  /** The files with no link at all. */
  lone: TreeNode[];
};

export type TreeRoom = {
  /** The view, px: the picture takes its shape, and large branches keep room for their names at the zoom that shows it whole. */
  width: number;
  height: number;
  radius: (n: TreeNode) => number;
  /** The width of its name as drawn at zoom 1. */
  name: (n: TreeNode) => number;
};

export type TreePlace = {
  /** What the picture fills. */
  box: { x: number; y: number; width: number; height: number };
  /** Where the words over the files with no link stand; null without such files. */
  lone: { x: number; y: number } | null;
};

const ROW = 27, // a file's row
  GAP = 9, // under a fan, before the next branch
  NAME = 8, // from a dot to its name
  AFTER = 6, // from a name to the line that leaves it
  FAN = 84, // a fan's curves, from a name to its files
  JOINT = 62, // from a column's line to its files
  SIDE = 34, // between two columns
  TALL = 40 * ROW, // a fan taller than this becomes columns...
  WIDE = 2600, // ...and so does one wider than this; a row of a long chain ends here
  COLUMNS = 16, // at most
  TOP = 18, // from the top of a branch in columns to its file
  FOOT = 30, // under it
  BRANCH = 1.7; // the shape (width by height) a branch's columns aim at; a tree's own aim at the view's

/** Files are told apart by their place in `ids`; `both`: the link goes both ways. */
type Way = { to: number; both: boolean };

/** Every file on its chain from `root`. No root, or one that isn't there: the file whose links lead to the most files. */
export function treeOf(ids: readonly string[], links: readonly TreeLink[], root?: string): Tree {
  const index = new Map(ids.map((id, i) => [id, i])),
    out: Way[][] = ids.map(() => []),
    into: Way[][] = ids.map(() => []);
  for (const l of links) {
    const a = index.get(l.source),
      b = index.get(l.target);
    if (a === undefined || b === undefined || a === b) continue;
    const both = !!l.back;
    out[a].push({ to: b, both });
    into[b].push({ to: a, both });
    if (both) {
      out[b].push({ to: a, both });
      into[a].push({ to: b, both });
    }
  }
  const all: TreeNode[] = ids.map((id) => ({
    id,
    parent: null,
    kids: [],
    level: -1,
    out: false,
    back: false,
    size: 1,
    x: 0,
    y: 0,
    r: 0,
    room: 0,
    stem: null,
    turn: null,
    columns: null,
    branch: { ...EMPTY },
  }));

  /** The tree of `start`: a parent before its files. It takes in every file linked to it by any way round. */
  const hang = (start: number) => {
    const tree = [start];
    all[start].level = 0;
    const take = (from: number, { to, both }: Way, outward: boolean) => {
      const n = all[to],
        parent = all[from];
      if (n.level >= 0) return;
      n.level = parent.level + 1;
      n.parent = parent;
      n.out = outward || both;
      n.back = !outward || both;
      parent.kids.push(n);
      tree.push(to);
    };
    // `i`: whose own links were followed; `j`: who was asked which files link to it, once nothing else is left
    for (let i = 0, j = 0; ; ) {
      for (; i < tree.length; i++) for (const w of out[tree[i]]) take(tree[i], w, true);
      const end = tree.length;
      for (; j < end; j++) for (const w of into[tree[j]]) take(tree[j], w, false);
      if (tree.length === end) break;
    }
    for (let k = tree.length; --k > 0; ) all[tree[k]].parent!.size += all[tree[k]].size;
    return tree;
  };

  const trees: number[][] = [],
    asked = root === undefined ? undefined : index.get(root);
  if (asked !== undefined) trees.push(hang(asked));
  const others = groups(out, into, (i) => all[i].level >= 0)
    .sort((a, b) => b.length - a.length)
    .map((g) => hang(startOf(g, out)));
  trees.push(...others);
  return {
    nodes: [...trees.flat().map((i) => all[i]), ...all.filter((n) => n.level < 0)],
    roots: trees.map((t) => all[t[0]]),
    lone: all.filter((n) => n.level < 0),
  };
}

/** The file a tree starts from when none is asked for: the one whose links lead to the most files. */
export const firstRoot = (ids: readonly string[], links: readonly TreeLink[]) => treeOf(ids, links).roots[0]?.id;

/** What pointing at a file is about. */
export type Pointed = {
  n: TreeNode;
  /** Its links, in the order given to `pointAt`: it links to the file (`out`), the file links to it (`back`), or both. */
  links: { to: TreeNode; out: boolean; back: boolean }[];
  /** The files the rest dims to: it, the files it is linked to, and its chain from the root. */
  keep: ReadonlySet<TreeNode>;
};

/** What pointing at the file `id` is about; `files` in the order their names matter. */
export function pointAt(files: readonly TreeNode[], links: readonly TreeLink[], id: string): Pointed | null {
  const n = files.find((f) => f.id === id),
    ways = new Map<string, { out: boolean; back: boolean }>();
  if (!n) return null;
  for (const l of links) {
    const out = l.source === id;
    if (out === (l.target === id)) continue;
    const other = out ? l.target : l.source,
      known = ways.get(other);
    ways.set(other, { out: out || !!l.back || !!known?.out, back: !out || !!l.back || !!known?.back });
  }
  const linked = files.flatMap((to) => {
      const way = ways.get(to.id);
      return way ? [{ to, ...way }] : [];
    }),
    keep = new Set([n, ...linked.map((l) => l.to)]);
  for (let up = n.parent; up; up = up.parent) keep.add(up);
  return { n, links: linked, keep };
}

/** The files linked to each other, whichever way, group by group; those `done`, and those with no link, left out. */
function groups(out: Way[][], into: Way[][], done: (i: number) => boolean) {
  const seen = out.map((_, i) => done(i)),
    found: number[][] = [];
  for (let i = 0; i < out.length; i++) {
    if (seen[i] || !(out[i].length || into[i].length)) continue;
    const g = [i];
    seen[i] = true;
    for (let k = 0; k < g.length; k++)
      for (const ways of [out[g[k]], into[g[k]]])
        for (const { to } of ways)
          if (!seen[to]) {
            seen[to] = true;
            g.push(to);
          }
    found.push(g.sort((a, b) => a - b)); // in the order given
  }
  return found;
}

/** The file of a group whose links lead to the most of it; of those that lead to as many, the one with the most links. */
function startOf(group: number[], out: Way[][]) {
  const TRIES = 24,
    mark = new Map<number, number>(); // the last walk that came by a file
  let walk = 0;
  const reach = (from: number, fresh: boolean) => {
    const at = fresh ? ++walk : walk,
      found = [from];
    mark.set(from, at);
    for (let k = 0; k < found.length; k++)
      for (const { to } of out[found[k]])
        if (mark.get(to) !== at) {
          mark.set(to, at);
          found.push(to);
        }
    return found.length;
  };
  // One walk over all of them, the best linked first: a file that another leads to can't lead to more than that one
  // does, and if any file leads to all, so does the last one that nothing before it led to.
  walk = 1;
  const first: number[] = [];
  for (const i of [...group].sort((a, b) => out[b].length - out[a].length))
    if (!mark.has(i)) {
      first.push(i);
      reach(i, false);
    }
  const tried = first.length > TRIES ? [...first.slice(0, TRIES - 1), first.at(-1)!] : first;
  let best = tried[0],
    most = 0;
  for (const i of tried) {
    const n = reach(i, true);
    if (n > most) {
      most = n;
      best = i;
    }
  }
  return best;
}

/** A branch as it is put together, files first: its size and how what hangs from it stands. */
type Branch = {
  width: number;
  height: number;
  /** From its left edge to where the line leaves its name. */
  head: number;
  /** Its file's height in it. */
  mid: number;
  /** Fanned out: from its left edge to where the curves start (the same for the files under each other; 0: no fan),
   *  and the width of what hangs from it. */
  start: number;
  inner: number;
  /** In columns: each one's files and width, and how far down they start. */
  columns: Column[] | null;
  top: number;
  /** The further rows of a long chain, under all that, and how far down they start. */
  rows: Column[];
  under: number;
};

const EMPTY: Branch = {
  width: 0,
  height: 0,
  head: 0,
  mid: 0,
  start: 0,
  inner: 0,
  columns: null,
  top: 0,
  rows: [],
  under: 0,
};

/** Gives every file its place, for a view of that size. Run again, it places them anew. */
export function placeTree(tree: Tree, room: TreeRoom): TreePlace {
  const of = (n: TreeNode) => n.branch,
    shape = Math.max(260, room.width - 30) / Math.max(260, room.height - 30),
    linked = tree.nodes.filter((n) => n.level >= 0);
  for (const n of tree.nodes) {
    n.r = room.radius(n);
    of(n).head = 2 * n.r + NAME + room.name(n) + AFTER;
  }
  const rows = longChains(linked),
    turned = new Set([...rows.values()].flat()),
    /** The files that stand to its right or under it. */
    kidsOf = (n: TreeNode) => (turned.size ? n.kids.filter((k) => !turned.has(k)) : n.kids);
  const fans = (n: TreeNode) => of(n).start > 0;

  /** Files under each other: those that fan out start their curves at one place, so the levels line up. */
  const span = (kids: TreeNode[]) => {
    let start = 0,
      width = 0;
    for (const k of kids) if (fans(k)) start = Math.max(start, of(k).head);
    for (const k of kids) width = Math.max(width, fans(k) ? start + FAN + of(k).inner : of(k).width);
    return { start, width };
  };
  const align = (kids: TreeNode[]) => {
    const { start } = span(kids);
    for (const b of kids.filter(fans).map(of)) {
      b.start = start;
      b.width = start + FAN + b.inner;
    }
  };

  let zoom = 1; // that shows the whole picture: its large branches get room for a name at that zoom
  const build = (n: TreeNode) => {
    const b = of(n),
      kids = kidsOf(n),
      more = rows.get(n);
    b.width = b.head;
    b.height = ROW;
    b.mid = ROW / 2;
    b.start = b.inner = b.top = b.under = 0;
    b.columns = null;
    b.rows = [];
    if (kids.length) hangFrom(n, b, kids);
    if (!more) return;
    const next = columnsOf(
      more,
      (k) => of(k).height + 2 * GAP,
      (g) => JOINT + span(g).width,
      { shape: BRANCH, width: b.width, top: b.height + 2 * GAP },
    );
    b.rows = next.columns;
    b.under = b.height + 2 * GAP;
    b.width = next.width;
    b.height = next.height;
  };
  const hangFrom = (n: TreeNode, b: Branch, kids: TreeNode[]) => {
    const tall = kids.reduce((h, k) => h + of(k).height, 0),
      // a tree's first file fans out only as far as the view shows at full size
      limit = n.parent ? TALL : Math.min(TALL, Math.max(8 * ROW, room.height - 60)),
      inner = span(kids).width;
    if (tall <= limit && inner < WIDE) {
      align(kids);
      b.start = b.head;
      b.inner = inner;
      b.width = b.head + FAN + inner;
      b.height = tall + GAP;
      const last = of(kids.at(-1)!);
      b.mid = (of(kids[0]).mid + tall - last.height + last.mid) / 2;
      return;
    }
    // the branches in columns first, the tallest of them first, then the others that lead on
    const sorted = [...kids].sort((p, q) => {
      const a = of(p),
        c = of(q);
      return (
        Number(!!c.columns) - Number(!!a.columns) ||
        Number(!!q.kids.length) - Number(!!p.kids.length) ||
        (c.columns ? c.height - a.height : 0)
      );
    });
    b.top = n.parent ? Math.max(48, Math.min(17 / zoom, tall * 0.05)) : Math.max(60, Math.min(900, 25 / zoom));
    const cols = columnsOf(
      sorted,
      (k) => of(k).height,
      (g) => JOINT + span(g).width,
      { shape: n.parent ? BRANCH : shape, width: b.head + 40, top: b.top },
    );
    for (const c of cols.columns) align(c.kids);
    b.columns = cols.columns;
    b.width = cols.width + n.r;
    b.height = cols.height + FOOT;
    b.mid = TOP;
  };

  const place = (first: TreeNode, left: number, top: number) => {
    const at = new Map([[first, { left, top, end: left + of(first).width }]]);
    for (const next = [first]; next.length; ) {
      const n = next.pop()!,
        b = of(n),
        { left, top, end } = at.get(n)!;
      n.x = left + n.r;
      n.y = top + b.mid;
      n.room = b.columns ? Math.max(end, left + b.width) : end;
      n.columns = null;
      if (b.columns) {
        n.columns = [];
        let x = n.x;
        for (const c of b.columns) {
          let y = top + b.top;
          for (const k of c.kids) {
            at.set(k, { left: x + JOINT, top: y, end: x + c.width + 22 });
            k.stem = x;
            k.turn = null;
            y += of(k).height;
          }
          const last = c.kids.at(-1)!;
          n.columns.push({ x, y: at.get(last)!.top + of(last).mid });
          x += c.width + SIDE;
        }
      } else {
        const x = left + b.start + FAN;
        let y = top;
        for (const k of kidsOf(n)) {
          at.set(k, { left: x, top: y, end: Math.min(end, x + b.inner + 30) });
          k.stem = k.turn = null;
          y += of(k).height;
        }
      }
      let x = left + JOINT;
      for (const c of b.rows) {
        let y = top + b.under;
        for (const k of c.kids) {
          at.set(k, { left: x, top: y, end: x + c.width });
          k.stem = null;
          k.turn = y - 1.5 * GAP;
          y += of(k).height + 2 * GAP;
        }
        x += c.width + SIDE;
      }
      next.push(...kidsOf(n), ...b.rows.flatMap((c) => c.kids));
    }
  };

  // How large a branch's room for its name is depends on the zoom, and the zoom on how large the picture is.
  const main = tree.roots.at(0),
    others = tree.roots.slice(1),
    cell = Math.max(0, ...tree.lone.map((n) => of(n).head)) + 26;
  let width = 0,
    height = 0,
    after = { left: 0, top: 0, columns: [] as Column[] },
    grid = { left: 0, top: 0, rows: 1 };
  for (let round = 0; round < 3; round++) {
    for (let i = linked.length; i-- > 0; ) build(linked[i]);
    width = main ? of(main).width : 0;
    height = main ? of(main).height : 0;
    // what comes after keeps clear of the root's name and leaves room for its own words, as large as they are written
    const apart = main ? Math.max(SIDE, 22 / zoom) : 0;
    if (main && tree.nodes.length > main.size) {
      width = Math.max(width, of(main).head / zoom);
      height = Math.max(height, ROW / zoom);
    }
    if (others.length) {
      // the other trees go under the first or beside it, whichever keeps the picture nearer to the view's shape
      const tall = (n: TreeNode) => of(n).height + ROW,
        wide = (g: TreeNode[]) => span(g).width,
        under = columnsOf(others, tall, wide, { shape, width, top: height + apart }),
        beside = columnsOf(others, tall, wide, { shape, height, left: width + apart }),
        best = beside.cost < under.cost ? beside : under;
      after = {
        left: best === under ? 0 : width + apart,
        top: best === under ? height + apart : 0,
        columns: best.columns,
      };
      ({ width, height } = best);
    }
    if (tree.lone.length) {
      const many = tree.lone.length,
        side = !!main && width / shape < height, // the picture is taller than the view: at its right, else under it
        across = Math.max(Math.floor(width / cell), Math.round(Math.sqrt((many * ROW * shape) / cell)), 1);
      grid = side
        ? {
            left: width + apart,
            top: Math.max(of(main).top, apart),
            rows: Math.max(8, Math.min(many, Math.floor((height * 0.9) / ROW))),
          }
        : {
            left: main ? Math.min(width * 0.1, 100 / zoom) : 0,
            top: height + Math.max(ROW, apart),
            rows: Math.ceil(many / across),
          };
      width = Math.max(width, grid.left + Math.ceil(many / grid.rows) * cell);
      height = Math.max(height, grid.top + Math.min(grid.rows, many) * ROW);
    }
    zoom = Math.min(1, (room.width - 30) / Math.max(1, width), (room.height - 60) / Math.max(1, height));
  }

  if (main) place(main, 0, 0);
  let x = after.left;
  for (const c of after.columns) {
    let y = after.top;
    for (const n of c.kids) {
      place(n, x, y);
      y += of(n).height + ROW;
    }
    x += c.width + SIDE;
  }
  tree.lone.forEach((n, i) => {
    const left = grid.left + Math.floor(i / grid.rows) * cell;
    n.x = left + n.r;
    n.y = grid.top + (i % grid.rows) * ROW + ROW / 2;
    n.room = left + cell - 8;
  });
  let above = 0; // a dot can stand out over its row
  for (const n of tree.nodes) above = Math.min(above, n.y - n.r);
  return {
    box: { x: -14, y: above - 10, width: width + 28, height: height - above + 22 },
    lone: tree.lone.length ? { x: grid.left, y: grid.top - 8 } : null,
  };
}

/** The chains too long for one row: the file each starts from, and those of its files that begin a further row. A chain
 *  starts where it is most of what its branch holds: at the logbook, not at the hub that has it beside much else. */
function longChains(linked: TreeNode[]) {
  const reach = new Map<TreeNode, number>(), // how far to the right its longest chain goes
    next = new Map<TreeNode, TreeNode>(); // the file that chain goes on with
  for (let i = linked.length; i-- > 0; ) {
    const n = linked[i],
      far = n.branch.head + (next.has(n) ? FAN + reach.get(next.get(n)!)! : 0),
      p = n.parent;
    reach.set(n, far);
    if (p && (!next.has(p) || far >= reach.get(next.get(p)!)!)) next.set(p, n);
  }
  const starts = (n: TreeNode) =>
      reach.get(n)! > WIDE && (!n.parent || next.get(n.parent) !== n || 2 * n.size < n.parent.size),
    rows = new Map<TreeNode, TreeNode[]>();
  for (const first of linked.filter(starts)) {
    const more: TreeNode[] = [];
    let x = 0;
    for (let n = first, k = next.get(n); k && !starts(k); n = k, k = next.get(n)) {
      x += n.branch.head + FAN;
      if (x + k.branch.head > WIDE) {
        more.push(k);
        x = 0;
      }
    }
    if (more.length) rows.set(first, more);
  }
  return rows;
}

/** Files under each other, and the width they need. */
type Column = { kids: TreeNode[]; width: number };

/** Branches under each other, in their order, in as many columns as bring the picture nearest to `shape`: each column
 *  is as high as just lets them all in. The picture: the columns from `left` and `top`, and at least `width` by
 *  `height`; its size comes back, and what it costs. */
function columnsOf(
  kids: TreeNode[],
  tall: (n: TreeNode) => number,
  wide: (kids: TreeNode[]) => number,
  o: { shape: number; width?: number; height?: number; left?: number; top?: number },
) {
  const heights = kids.map(tall),
    total = heights.reduce((h, k) => h + k, 0);
  const pack = (full: number) => {
    const columns: number[] = [0]; // where each one starts
    let y = 0;
    heights.forEach((h, i) => {
      if (y && y + h > full) {
        columns.push(i);
        y = 0;
      }
      y += h;
    });
    return columns;
  };
  let best: { cost: number; columns: Column[]; width: number; height: number } | null = null;
  for (let many = 1; many <= Math.min(COLUMNS, kids.length); many++) {
    let low = Math.max(...heights),
      full = total;
    while (full - low > 4) {
      const mid = (low + full) / 2;
      if (pack(mid).length <= many) full = mid;
      else low = mid;
    }
    const starts = pack(full + 1),
      columns = starts.map((s, i) => kids.slice(s, starts[i + 1])).map((c) => ({ kids: c, width: wide(c) })),
      longest = Math.max(...starts.map((s, i) => heights.slice(s, starts[i + 1]).reduce((h, k) => h + k, 0))),
      width = Math.max(o.width ?? 0, (o.left ?? 0) + columns.reduce((w, c) => w + c.width + SIDE, 0)),
      height = Math.max(o.height ?? 0, (o.top ?? 0) + longest),
      cost = Math.max(width / o.shape, height) + 0.15 * Math.min(width / o.shape, height);
    if (!best || cost < 0.97 * best.cost) best = { cost, columns, width, height };
  }
  return best!;
}

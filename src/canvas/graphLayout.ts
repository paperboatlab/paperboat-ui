export type LayoutPoint = { x: number; y: number };
/**
 * `x`: where the block is drawn now (its left edge). A loop is cut at the wire that goes back to the left there.
 * `y`: its top edge there. With both on every block and no `pin`, graphs that share no wire stay where they are among
 * each other, and a block no wire touches stays beside its nearest one.
 */
export type LayoutNode = {
  id: string;
  width?: number;
  height?: number;
  pin?: "first" | "last";
  x?: number;
  y?: number;
};
export type LayoutEdge = { source: string; target: string; sourceOffset?: number; targetOffset?: number };
export type LayoutOptions = { origin?: LayoutPoint; columnGap?: number; rowGap?: number; reserveDummies?: boolean };

const DEFAULT_WIDTH = 220;
const DEFAULT_HEIGHT = 130;
const DEFAULT_COLUMN_GAP = 80;
const DEFAULT_ROW_GAP = 40;

type Size = { width: number; height: number };

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const dimension = (value: number | undefined, fallback: number) =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
const gap = (value: number | undefined, fallback: number) =>
  value !== undefined && Number.isFinite(value) && value >= 0 ? value : fallback;
const coordinate = (value: number | undefined) => (value !== undefined && Number.isFinite(value) ? value : 0);
const rounded = (value: number) => {
  const result = Math.round(value);
  return result === 0 ? 0 : result;
};

/**
 * Count wire crossings between all adjacent layer pairs.
 * Takes port offsets into account for precise visual crossings.
 */
export function countCrossings(
  columns: readonly (readonly string[])[],
  edges: readonly LayoutEdge[],
  yMap: ReadonlyMap<string, number>,
  sizes: ReadonlyMap<string, Size>,
): number {
  const columnOf = new Map<string, number>();
  columns.forEach((column, c) => {
    for (const id of column) columnOf.set(id, c);
  });
  return channelsOf(columns.length, edges, columnOf).reduce(
    (total, channel) => total + channelCrossings(channel, yMap, sizes),
    0,
  );
}

/** The edges between each column and the next one, by the left column: the channel they cross in. */
function channelsOf<E extends LayoutEdge>(count: number, edges: readonly E[], columnOf: ReadonlyMap<string, number>) {
  const channels: E[][] = Array.from({ length: Math.max(0, count - 1) }, () => []);
  for (const e of edges) {
    const left = columnOf.get(e.source);
    if (left !== undefined && columnOf.get(e.target) === left + 1) channels[left].push(e);
  }
  return channels;
}

/** How many pairs of a channel's edges cross. */
function channelCrossings(
  edges: readonly LayoutEdge[],
  yMap: ReadonlyMap<string, number>,
  sizes: ReadonlyMap<string, Size>,
): number {
  const ends = edges.map((e) => {
    const sSize = sizes.get(e.source) ?? { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
    const tSize = sizes.get(e.target) ?? { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
    return {
      y1: (yMap.get(e.source) ?? 0) + (e.sourceOffset ?? sSize.height / 2),
      y2: (yMap.get(e.target) ?? 0) + (e.targetOffset ?? tSize.height / 2),
    };
  });
  let crossings = 0;
  for (let i = 0; i < ends.length; i++)
    for (let j = i + 1; j < ends.length; j++) {
      const a = ends[i];
      const b = ends[j];
      if ((a.y1 < b.y1 && a.y2 > b.y2) || (a.y1 > b.y1 && a.y2 < b.y2)) crossings++;
    }
  return crossings;
}

/**
 * Takes the ways back of the loops out of `adjacency`, as the drawing has them: of the edges that go to the left, the
 * one that goes furthest back first, each only while it is in a loop. One that later cuts made needless is put back, so
 * each edge left out closes a loop of its own, and the layout made of them, laid out again, leaves out the same ones.
 */
function cutDrawnLoops(adjacency: ReadonlyMap<string, Set<string>>, x: ReadonlyMap<string, number>): void {
  const reaches = (from: string, to: string) => {
    const seen = new Set([from]);
    const stack = [from];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (id === to) return true;
      for (const next of adjacency.get(id)!) {
        if (seen.has(next)) continue;
        seen.add(next);
        stack.push(next);
      }
    }
    return false;
  };
  const back: { source: string; target: string; far: number }[] = [];
  for (const [source, targets] of adjacency)
    for (const target of targets) {
      const far = (x.get(source) ?? Number.NaN) - (x.get(target) ?? Number.NaN);
      if (far > 0) back.push({ source, target, far });
    }
  back.sort((a, b) => b.far - a.far || byId(a.source, b.source) || byId(a.target, b.target));
  const cut = back.filter(({ source, target }) => reaches(target, source) && adjacency.get(source)!.delete(target));
  for (const { source, target } of cut.reverse()) if (!reaches(target, source)) adjacency.get(source)!.add(target);
}

type Box = { left: number; top: number; right: number; bottom: number };

/** A block where it is drawn: its top left and its size. */
export type DrawnBlock = { id: string; x: number; y: number; width: number; height: number };

const boxAt = (at: LayoutPoint, size: Size): Box => ({
  left: at.x,
  top: at.y,
  right: at.x + size.width,
  bottom: at.y + size.height,
});
const around = (boxes: readonly Box[]): Box => ({
  left: Math.min(...boxes.map((b) => b.left)),
  top: Math.min(...boxes.map((b) => b.top)),
  right: Math.max(...boxes.map((b) => b.right)),
  bottom: Math.max(...boxes.map((b) => b.bottom)),
});
const distance = (a: Box, b: Box) =>
  Math.hypot(Math.max(0, b.left - a.right, a.left - b.right), Math.max(0, b.top - a.bottom, a.top - b.bottom));
/** Room kept round a block that no wire touches. */
const CLEAR = 8;

/**
 * A drawing of several graphs, or of a graph and blocks beside it that no wire touches: `layOne` lays each graph out by
 * itself, graphs that stood in a row stay a row, in their order, and a block without wires stays where it stood beside
 * its nearest block, further down if something is there now. The rows start at 0, 0 (a block without wires may stand
 * before that). Undefined for a single graph. `room`: what stands by a graph besides its blocks, placed as `layOne`
 * placed them; it gets room among the graphs and has no say in which of them share a row.
 */
export function placeApart(
  blocks: readonly DrawnBlock[],
  edges: readonly LayoutEdge[],
  layOne: (own: DrawnBlock[]) => ReadonlyMap<string, LayoutPoint>,
  columnGap: number,
  rowGap: number,
  room?: (own: DrawnBlock[], at: ReadonlyMap<string, LayoutPoint>) => readonly DrawnBlock[],
): Map<string, LayoutPoint> | undefined {
  const byNode = new Map(blocks.map((n) => [n.id, n]));
  const parent = new Map(blocks.map((n) => [n.id, n.id]));
  const root = (id: string): string => {
    while (parent.get(id) !== id) id = parent.get(id)!;
    return id;
  };
  const wired = new Set<string>();
  for (const e of edges) {
    if (e.source === e.target || !byNode.has(e.source) || !byNode.has(e.target)) continue;
    parent.set(root(e.source), root(e.target));
    wired.add(e.source).add(e.target);
  }
  const graphs = new Map<string, DrawnBlock[]>();
  for (const node of byNode.values()) {
    if (!wired.has(node.id)) continue;
    const of = root(node.id);
    if (!graphs.has(of)) graphs.set(of, []);
    graphs.get(of)!.push(node);
  }
  if (graphs.size === 0 || (graphs.size === 1 && wired.size === byNode.size)) return undefined;

  const drawn = (node: DrawnBlock) => boxAt(node, node);
  const parts = [...graphs.values()].map((own) => {
    const at = layOne(own);
    const is = around(own.map((n) => boxAt(at.get(n.id)!, n)));
    const all = around([is, ...(room?.(own, at) ?? []).map((b) => boxAt(b, b))]);
    return { at, was: around(own.map(drawn)), is, all };
  });
  // in one row: graphs of which the lower one reaches up past half of the smaller
  const beside = (a: Box, b: Box) =>
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >= Math.min(a.bottom - a.top, b.bottom - b.top) / 2;
  const rows: (typeof parts)[] = [];
  for (const part of parts.sort((a, b) => a.was.top - b.was.top || a.was.left - b.was.left)) {
    const row = rows.find((r) => r.some((other) => beside(other.was, part.was)));
    if (row) row.push(part);
    else rows.push([part]);
  }
  const out = new Map<string, LayoutPoint>();
  let top = 0;
  for (const row of rows) {
    let left = 0;
    // the blocks of a row stay level with each other, under the most that stands over one of them
    const above = Math.max(...row.map((p) => p.is.top - p.all.top));
    for (const part of row.sort((a, b) => a.was.left - b.was.left)) {
      for (const [id, q] of part.at) out.set(id, { x: q.x - part.all.left + left, y: q.y - part.is.top + top + above });
      left += part.all.right - part.all.left + 2 * columnGap;
    }
    top += above + Math.max(...row.map((p) => p.all.bottom - p.is.top)) + 2 * rowGap;
  }

  const free = [...byNode.values()]
    .filter((n) => !wired.has(n.id))
    .sort((a, b) => a.y - b.y || a.x - b.x || byId(a.id, b.id));
  const anchors = [...byNode.values()].filter((n) => wired.has(n.id)).sort((a, b) => byId(a.id, b.id));
  for (const node of free) {
    const own = drawn(node);
    const near = anchors.reduce((best, n) => (distance(own, drawn(n)) < distance(own, drawn(best)) ? n : best));
    const x = out.get(near.id)!.x + node.x - near.x;
    let y = out.get(near.id)!.y + node.y - near.y;
    for (;;) {
      const box = boxAt({ x, y }, node);
      const inTheWay = [...out]
        .map(([id, at]) => boxAt(at, byNode.get(id)!))
        .filter(
          (b) =>
            box.left < b.right + CLEAR &&
            b.left < box.right + CLEAR &&
            box.top < b.bottom + CLEAR &&
            b.top < box.bottom + CLEAR,
        );
      if (inTheWay.length === 0) break;
      y = Math.max(...inTheWay.map((b) => b.bottom)) + CLEAR;
    }
    out.set(node.id, { x, y });
  }
  return out;
}

/**
 * placeApart for layoutGraph's blocks. Undefined also where a place is not given or a block is pinned to an end column:
 * the whole drawing is then one set of columns.
 */
function layoutApart(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[],
  options: LayoutOptions,
): Map<string, LayoutPoint> | undefined {
  if (nodes.some((n) => n.pin || !Number.isFinite(n.x) || !Number.isFinite(n.y))) return undefined;
  const byNode = new Map(nodes.map((n) => [n.id, n]));
  const out = placeApart(
    nodes.map((n) => ({
      id: n.id,
      x: n.x!,
      y: n.y!,
      width: dimension(n.width, DEFAULT_WIDTH),
      height: dimension(n.height, DEFAULT_HEIGHT),
    })),
    edges,
    (own) =>
      layoutColumns(
        own.map((b) => byNode.get(b.id)!),
        edges,
        { ...options, origin: undefined },
      ),
    gap(options.columnGap, DEFAULT_COLUMN_GAP),
    gap(options.rowGap, DEFAULT_ROW_GAP),
  );
  if (!out) return undefined;

  const minX = Math.min(...[...out.values()].map((p) => p.x));
  const minY = Math.min(...[...out.values()].map((p) => p.y));
  const origin = { x: coordinate(options.origin?.x), y: coordinate(options.origin?.y) };
  return new Map(
    [...out]
      .sort(([a], [b]) => byId(a, b))
      .map(([id, p]) => [id, { x: rounded(p.x - minX + origin.x), y: rounded(p.y - minY + origin.y) }]),
  );
}

/**
 * Return integral top-left positions for a left-to-right directed graph. The ways back of its loops are left out of the
 * layering graph, so cycles terminate without special cases in the longest-path calculation: the ones that go back in
 * the drawing (`LayoutNode.x`), then those a deterministic depth-first traversal finds.
 *
 * Wire crossings are minimized using iterative barycenter sweeps with transpose passes,
 * preserving port alignment so straight connections remain horizontal and long edges route
 * through dummy channels rather than clipping intermediate blocks.
 */
export function layoutGraph(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[],
  options: LayoutOptions = {},
): Map<string, LayoutPoint> {
  return layoutApart(nodes, edges, options) ?? layoutColumns(nodes, edges, options);
}

/** One set of columns for all of it: the layout of a single graph. */
function layoutColumns(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[],
  options: LayoutOptions,
): Map<string, LayoutPoint> {
  const sizes = new Map<string, Size>();
  const pins = new Map<string, "first" | "last">();
  const drawn = new Map<string, number>();

  for (const node of nodes) {
    const size = {
      width: dimension(node.width, DEFAULT_WIDTH),
      height: dimension(node.height, DEFAULT_HEIGHT),
    };
    const previous = sizes.get(node.id);
    sizes.set(node.id, {
      width: Math.max(previous?.width ?? 0, size.width),
      height: Math.max(previous?.height ?? 0, size.height),
    });
    if (node.pin) pins.set(node.id, node.pin);
    if (node.x !== undefined && Number.isFinite(node.x)) drawn.set(node.id, node.x);
  }
  if (sizes.size === 0) return new Map();

  const originalIds = [...sizes.keys()].sort(byId);
  const ids = [...originalIds];

  const adjacency = new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()]));
  for (const edge of edges) {
    if (edge.source === edge.target || !sizes.has(edge.source) || !sizes.has(edge.target)) continue;
    adjacency.get(edge.source)!.add(edge.target);
  }
  cutDrawnLoops(adjacency, drawn);
  const outgoing = new Map<string, string[]>();
  for (const id of ids) outgoing.set(id, [...adjacency.get(id)!].sort(byId));

  // Depth-first forest for deterministic topological sort & back-edge removal
  const state = new Map<string, "visiting" | "done">();
  const finished: string[] = [];
  const forward = new Map<string, string[]>(ids.map((id) => [id, []]));
  const backEdges: { source: string; target: string }[] = [];

  for (const root of ids) {
    if (state.has(root)) continue;
    state.set(root, "visiting");
    const stack = [{ id: root, next: 0 }];
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const targets = outgoing.get(frame.id)!;
      if (frame.next === targets.length) {
        state.set(frame.id, "done");
        finished.push(frame.id);
        stack.pop();
        continue;
      }
      const target = targets[frame.next++];
      if (state.get(target) === "visiting") {
        backEdges.push({ source: frame.id, target });
        continue;
      }
      forward.get(frame.id)!.push(target);
      if (state.get(target) === "done") continue;
      state.set(target, "visiting");
      stack.push({ id: target, next: 0 });
    }
  }
  const topological = finished.reverse();
  for (const targets of forward.values()) targets.sort(byId);

  // Longest-path layering
  const layerOf = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const source of topological) {
    for (const target of forward.get(source)!) {
      layerOf.set(target, Math.max(layerOf.get(target)!, layerOf.get(source)! + 1));
    }
  }

  // Handle pins (e.g. subsystem inputs at layer 0, outputs at last layer)
  let maxLayer = Math.max(...layerOf.values(), 0);
  for (const [id, pin] of pins) {
    if (pin === "first") layerOf.set(id, 0);
    else if (pin === "last") layerOf.set(id, maxLayer);
  }
  maxLayer = Math.max(...layerOf.values(), 0);
  const layerCount = maxLayer + 1;

  // Insert dummy nodes for edges spanning > 1 layer
  type RoutedEdge = LayoutEdge & { isDummy?: boolean };
  const segmentedEdges: RoutedEdge[] = [];
  let dummyIndex = 0;

  for (const edge of edges) {
    if (edge.source === edge.target || !sizes.has(edge.source) || !sizes.has(edge.target)) continue;
    const l1 = layerOf.get(edge.source);
    const l2 = layerOf.get(edge.target);
    if (l1 === undefined || l2 === undefined) continue;

    if (l2 > l1 + 1) {
      let prevId = edge.source;
      let prevOffset = edge.sourceOffset;
      for (let l = l1 + 1; l < l2; l++) {
        const dummyId = `__dummy:${dummyIndex++}`;
        sizes.set(dummyId, { width: 0, height: 12 });
        layerOf.set(dummyId, l);
        ids.push(dummyId);

        segmentedEdges.push({
          source: prevId,
          target: dummyId,
          sourceOffset: prevOffset,
          targetOffset: 6,
          isDummy: true,
        });
        prevId = dummyId;
        prevOffset = 6;
      }
      segmentedEdges.push({
        source: prevId,
        target: edge.target,
        sourceOffset: 6,
        targetOffset: edge.targetOffset,
        isDummy: true,
      });
    } else if (l2 > l1) {
      segmentedEdges.push({ ...edge });
    }
  }

  // Initial column grouping
  let columns: string[][] = Array.from({ length: layerCount }, () => []);
  for (const id of ids) columns[layerOf.get(id)!].push(id);
  for (let c = 0; c < columns.length; c++) columns[c].sort(byId);

  const columnGap = gap(options.columnGap, DEFAULT_COLUMN_GAP);
  const rowGap = gap(options.rowGap, DEFAULT_ROW_GAP);
  const y = new Map<string, number>();

  // Directed adjacency for segmented edges
  const segIncoming = new Map<string, RoutedEdge[]>(ids.map((id) => [id, []]));
  const segOutgoing = new Map<string, RoutedEdge[]>(ids.map((id) => [id, []]));
  for (const e of segmentedEdges) {
    segOutgoing.get(e.source)?.push(e);
    segIncoming.get(e.target)?.push(e);
  }

  const reserveDummies = !!options.reserveDummies;
  const placeColumn = (index: number) => {
    let top = 0;
    for (const id of columns[index]) {
      if (!reserveDummies && id.startsWith("__dummy:")) continue;
      y.set(id, top);
      top += Math.ceil(sizes.get(id)!.height + rowGap);
    }
    if (reserveDummies) return;
    for (const id of columns[index]) {
      if (!id.startsWith("__dummy:")) continue;
      const inE = segIncoming.get(id);
      const outE = segOutgoing.get(id);
      const prevY = inE && inE[0] ? (y.get(inE[0].source) ?? 0) : top;
      const nextY = outE && outE[0] ? (y.get(outE[0].target) ?? 0) : top;
      y.set(id, Math.round((prevY + nextY) / 2));
    }
  };
  for (let index = 0; index < columns.length; index++) placeColumn(index);

  // Crossing minimization via barycenter sweeps & transpose passes
  const sweep = (forwardPass: boolean) => {
    let changed = false;
    const start = forwardPass ? 1 : columns.length - 2;
    const end = forwardPass ? columns.length : -1;
    const step = forwardPass ? 1 : -1;

    for (let index = start; index !== end; index += step) {
      const ranked = columns[index].map((id) => {
        const edgesList = forwardPass ? segIncoming.get(id)! : segOutgoing.get(id)!;
        const fallbackList = forwardPass ? segOutgoing.get(id)! : segIncoming.get(id)!;
        const activeList = edgesList.length > 0 ? edgesList : fallbackList;

        let barycenter = (y.get(id) ?? 0) + sizes.get(id)!.height / 2;
        if (activeList.length > 0) {
          let sum = 0;
          let totalWeight = 0;
          for (const e of activeList) {
            const neighbour = forwardPass ? e.source : e.target;
            const nY = y.get(neighbour) ?? 0;
            const nSize = sizes.get(neighbour)!;
            const weight = e.isDummy ? 1 : 2;
            const targetY = forwardPass
              ? nY + (e.sourceOffset ?? nSize.height / 2) - (e.targetOffset ?? sizes.get(id)!.height / 2)
              : nY + (e.targetOffset ?? nSize.height / 2) - (e.sourceOffset ?? sizes.get(id)!.height / 2);
            sum += targetY * weight;
            totalWeight += weight;
          }
          barycenter = sum / totalWeight;
        }
        return { id, barycenter };
      });

      ranked.sort((a, b) => a.barycenter - b.barycenter || byId(a.id, b.id));
      const ordered = ranked.map((entry) => entry.id);
      if (ordered.some((id, at) => id !== columns[index][at])) changed = true;
      columns[index] = ordered;
      placeColumn(index);
    }
    return changed;
  };

  // The crossings of each channel, kept as columns move: a column that is placed anew changes only the two beside it,
  // so a trial swap counts those and not the whole graph (100 blocks in a chain took 16 s).
  const channels = channelsOf(columns.length, segmentedEdges, layerOf);
  let crossings: number[] = [];
  const countAll = () => {
    crossings = channels.map((channel) => channelCrossings(channel, y, sizes));
    return crossings.reduce((a, b) => a + b, 0);
  };
  const recount = (total: number, c: number) => {
    for (const at of [c - 1, c]) {
      if (!channels[at]) continue;
      const now = channelCrossings(channels[at], y, sizes);
      total += now - crossings[at];
      crossings[at] = now;
    }
    return total;
  };

  let bestColumns = columns.map((col) => [...col]);
  let minCrossings = countAll();

  for (let round = 0; round < 6 && minCrossings > 0; round++) {
    sweep(true);
    sweep(false);
    let total = countAll();

    // Transpose pass: test swapping adjacent pairs in each column
    for (let c = 0; c < columns.length; c++) {
      for (let i = 0; i < columns[c].length - 1; i++) {
        const u = columns[c][i];
        const v = columns[c][i + 1];
        columns[c][i] = v;
        columns[c][i + 1] = u;
        placeColumn(c);
        total = recount(total, c);
        if (total < minCrossings) {
          minCrossings = total;
          bestColumns = columns.map((col) => [...col]);
        } else {
          // Revert swap
          columns[c][i] = u;
          columns[c][i + 1] = v;
          placeColumn(c);
          total = recount(total, c);
        }
      }
    }

    if (total < minCrossings) {
      minCrossings = total;
      bestColumns = columns.map((col) => [...col]);
    }
  }

  columns = bestColumns.map((col) => [...col]);
  for (let c = 0; c < columns.length; c++) placeColumn(c);

  // Vertical coordinate alignment: downstream columns align to predecessors
  for (let round = 0; round < 4; round++) {
    for (let c = 1; c < columns.length; c++) {
      const realInCol = reserveDummies ? columns[c] : columns[c].filter((id) => !id.startsWith("__dummy:"));
      if (realInCol.length === 0) continue;

      const desiredY = new Map<string, number>();
      for (const id of realInCol) {
        const inEdges = segIncoming.get(id) ?? [];
        const outEdges = segOutgoing.get(id) ?? [];

        if (inEdges.length > 0) {
          let sum = 0;
          let weightSum = 0;
          for (const e of inEdges) {
            const nSize = sizes.get(e.source)!;
            const targetY =
              (y.get(e.source) ?? 0) +
              (e.sourceOffset ?? nSize.height / 2) -
              (e.targetOffset ?? sizes.get(id)!.height / 2);
            const w = e.isDummy ? 1 : 4;
            sum += targetY * w;
            weightSum += w;
          }
          desiredY.set(id, sum / weightSum);
        } else if (outEdges.length > 0) {
          let sum = 0;
          let weightSum = 0;
          for (const e of outEdges) {
            const nSize = sizes.get(e.target)!;
            const targetY =
              (y.get(e.target) ?? 0) +
              (e.targetOffset ?? nSize.height / 2) -
              (e.sourceOffset ?? sizes.get(id)!.height / 2);
            const w = e.isDummy ? 1 : 4;
            sum += targetY * w;
            weightSum += w;
          }
          desiredY.set(id, sum / weightSum);
        } else {
          desiredY.set(id, y.get(id) ?? 0);
        }
      }

      // Order-preserving 1-D placement with ceiling of dimensions
      const placed: number[] = [Math.max(0, Math.round(desiredY.get(realInCol[0])!))];
      for (let k = 1; k < realInCol.length; k++) {
        const minY = placed[k - 1] + Math.ceil(sizes.get(realInCol[k - 1])!.height + rowGap);
        placed.push(Math.max(Math.round(desiredY.get(realInCol[k])!), minY));
      }
      for (let k = realInCol.length - 2; k >= 0; k--) {
        const maxY = placed[k + 1] - Math.ceil(sizes.get(realInCol[k])!.height + rowGap);
        placed[k] = Math.min(placed[k], maxY);
      }
      const shift = Math.min(0, ...placed);
      for (let k = 0; k < realInCol.length; k++) {
        y.set(realInCol[k], Math.round(placed[k] - shift));
      }
    }
  }

  // Adaptive column gaps based on channel wire density and vertical bending
  const raw = new Map<string, LayoutPoint>();
  let left = 0;
  for (let c = 0; c < columns.length; c++) {
    const col = columns[c];
    const width = Math.max(0, ...col.map((id) => sizes.get(id)!.width));
    for (const id of col) raw.set(id, { x: left, y: y.get(id)! });

    if (c < columns.length - 1) {
      const leftCol = new Set(col);
      const rightCol = new Set(columns[c + 1]);
      let bendingWires = 0;
      for (const e of segmentedEdges) {
        if (leftCol.has(e.source) && rightCol.has(e.target)) {
          const sY = (y.get(e.source) ?? 0) + (e.sourceOffset ?? sizes.get(e.source)!.height / 2);
          const tY = (y.get(e.target) ?? 0) + (e.targetOffset ?? sizes.get(e.target)!.height / 2);
          if (Math.abs(sY - tY) > 6) bendingWires++;
        }
      }
      const actualGap =
        options.columnGap !== undefined ? columnGap : Math.max(columnGap, 40 + Math.min(80, 8 * bendingWires));
      left += Math.ceil(width + actualGap);
    }
  }

  // Normalize origin
  const minX = Math.min(...originalIds.map((id) => raw.get(id)!.x));
  const minY = Math.min(...originalIds.map((id) => raw.get(id)!.y));
  const origin = { x: coordinate(options.origin?.x), y: coordinate(options.origin?.y) };

  return new Map(
    originalIds.map((id) => {
      const point = raw.get(id)!;
      return [id, { x: rounded(point.x - minX + origin.x), y: rounded(point.y - minY + origin.y) }];
    }),
  );
}

// The diff's pure half (paperboat-ui#349): two texts, or a list of rows, in; plain rows out. No React, and no
// CodeMirror in what it exports. The line diff is @codemirror/merge's Chunk.build (the diff the editor's git gutter
// uses too), trimmed back to whole lines and numbered. DiffView.tsx only draws what these make.
import { Text } from "@codemirror/state";
import { Chunk } from "@codemirror/merge";

/** What a row is: the same in both texts, added in `after`, or removed from `before`. */
export type DiffKind = "same" | "add" | "del";
/** How the rows are drawn: one column (Unified), or the two sides beside each other (Split). */
export type DiffMode = "unified" | "split";
/** One line: its number in `before` (`a`), its number in `after` (`b`), and its text. */
export type DiffRow = { kind: DiffKind; a?: number; b?: number; text: string };
/** Split view's row: what stands on the left (`before`) and on the right (`after`); either may be nothing. */
export type SplitPair = { left?: DiffRow; right?: DiffRow };
/** What a view draws, in order: a row, or a band of unchanged rows folded away (click it to bring them back). */
export type DiffDisplayItem =
  | { kind: "row"; row: DiffRow; index: number }
  | { kind: "fold"; id: string; count: number; rows: DiffRow[] };
/** What Split draws, in order: a pair of sides, or a band of unchanged rows folded away. */
export type SplitDisplayItem =
  | { kind: "pair"; left?: DiffRow; right?: DiffRow }
  | Extract<DiffDisplayItem, { kind: "fold" }>;

/** A text's lines, without the empty one a final newline would make; no text is no line. */
function linesOf(s: string): string[] {
  if (!s) return [];
  const out = s.split(/\r?\n/);
  if (out.length > 1 && out[out.length - 1] === "") out.pop();
  return out;
}

/** How much looking for shared lines inside a chunk may cost, in steps: past it a chunk's rows are taken as they come. */
const WORK = 2_000_000;

/**
 * The rows of `A[a0, a1)` against `B[b0, b1)`, in order: the lines the two share stay, what is left of `A` is
 * removed, then what is left of `B` is added. The lines they share at the start and the end are the same rows; in
 * between, the longest run of lines the two share (at any offset) splits the rest, and so on. `work` is the budget
 * left for looking (its `left` goes down with every step), so a huge chunk can't take the page down with it.
 */
function rowsOf(
  A: string[],
  B: string[],
  a0: number,
  a1: number,
  b0: number,
  b1: number,
  out: DiffRow[],
  work: { left: number },
): void {
  const same = (i: number, j: number): DiffRow => ({ kind: "same", a: i + 1, b: j + 1, text: A[i] });
  while (a0 < a1 && b0 < b1 && A[a0] === B[b0]) out.push(same(a0++, b0++));
  const tail: DiffRow[] = [];
  while (a1 > a0 && b1 > b0 && A[a1 - 1] === B[b1 - 1]) tail.push(same(--a1, --b1));
  // what is left to do, the first to do on top: the middle, then (last) the shared lines at the end
  type Task = { rows: DiffRow[] } | { range: [number, number, number, number] };
  const todo: Task[] = [{ rows: tail.reverse() }, { range: [a0, a1, b0, b1] }];
  for (let t = todo.pop(); t; t = todo.pop()) {
    if ("rows" in t) {
      for (const row of t.rows) out.push(row);
      continue;
    }
    const [from, to, fromB, toB] = t.range;
    const [i, j, n] = commonRun(A, B, from, to, fromB, toB, work);
    if (n) {
      // the run's rows sit between the two parts: the left part first, then the run, then the right one
      const run = Array.from({ length: n }, (_, k) => same(i + k, j + k));
      todo.push({ range: [i + n, to, j + n, toB] }, { rows: run }, { range: [from, i, fromB, j] });
      continue;
    }
    for (let k = from; k < to; k++) out.push({ kind: "del", a: k + 1, text: A[k] });
    for (let k = fromB; k < toB; k++) out.push({ kind: "add", b: k + 1, text: B[k] });
  }
}

/** The longest run of lines the two ranges share at one offset: where it starts in `A`, in `B`, and its length. */
function commonRun(
  A: string[],
  B: string[],
  a0: number,
  a1: number,
  b0: number,
  b1: number,
  work: { left: number },
): [number, number, number] {
  const none: [number, number, number] = [0, 0, 0];
  if (work.left <= 0) return none;
  const inB = new Map<string, number[]>();
  for (let j = b0; j < b1 && work.left > 0; j++) {
    work.left--;
    const at = inB.get(B[j]);
    if (at) at.push(j);
    else inB.set(B[j], [j]);
  }
  let best = none;
  for (let i = a0; i < a1; i++) {
    const at = inB.get(A[i]);
    if (!at) continue;
    // a line that comes many times (a blank one) is tried at its first places only, to bound the work
    for (const j of at.length > 4 ? at.slice(0, 4) : at) {
      if (Math.min(a1 - i, b1 - j) <= best[2]) continue;
      let n = 1;
      while (i + n < a1 && j + n < b1 && A[i + n] === B[j + n] && work.left-- > 0) n++;
      if (n > best[2]) best = [i, j, n];
      if (work.left <= 0) return best;
    }
  }
  return best;
}

/**
 * The line diff of two texts: rows in file order, each change's removed lines then its added ones, every row
 * numbered. An empty text is no line, and a final newline adds none.
 */
export function diffLines(before: string, after: string): DiffRow[] {
  const A = linesOf(before),
    B = linesOf(after);
  const rows: DiffRow[] = [];
  let a = 0, // lines of each text already in rows
    b = 0;
  const same = (upToA: number, upToB: number) => {
    for (; a < upToA; a++, b++) rows.push({ kind: "same", a: a + 1, b: b + 1, text: A[a] });
    if (a !== upToA || b !== upToB) throw new Error("diffLines: the two texts part between chunks");
  };
  if (!A.length || !B.length) {
    // one side has no line at all: every line of the other is the change
    for (const text of A) rows.push({ kind: "del", a: ++a, text });
    for (const text of B) rows.push({ kind: "add", b: ++b, text });
    return rows;
  }
  const ta = Text.of(A),
    tb = Text.of(B);
  const work = { left: WORK };
  for (const c of Chunk.build(ta, tb)) {
    // a chunk's lines on each side: where they start and how many; one side may have none
    const inA = c.fromA !== c.toA,
      inB = c.fromB !== c.toB;
    const fromA = inA ? ta.lineAt(c.fromA).number - 1 : 0,
      nA = inA ? ta.lineAt(c.endA).number - fromA : 0;
    const fromB = inB ? tb.lineAt(c.fromB).number - 1 : 0,
      nB = inB ? tb.lineAt(c.endB).number - fromB : 0;
    // between two chunks the texts are the same, so the lines in between are as many on either side
    const gap = inA ? fromA - a : fromB - b;
    same(a + gap, b + gap);
    // Chunk.build's chunks start and end on whole lines, but a line a change only touched at its edge comes along
    // with it, and two changes a line apart are one chunk: the lines the chunk's sides share are not a change
    rowsOf(A, B, a, a + nA, b, b + nB, rows, work);
    a += nA;
    b += nB;
  }
  same(A.length, B.length);
  return rows;
}

/** Rows as given their line numbers: a same line counts on both sides, a removed one in `before`, an added one in `after`. */
export function numberRows(rows: readonly DiffRow[]): DiffRow[] {
  let a = 0,
    b = 0;
  return rows.map((r) => {
    const na = r.a ?? (r.kind === "add" ? undefined : ++a),
      nb = r.b ?? (r.kind === "del" ? undefined : ++b);
    return { ...r, ...(na !== undefined ? { a: na } : {}), ...(nb !== undefined ? { b: nb } : {}) };
  });
}

/** How many rows of each kind. */
export function diffStats(rows: readonly DiffRow[]): { added: number; removed: number; unchanged: number } {
  const out = { added: 0, removed: 0, unchanged: 0 };
  for (const r of rows) {
    if (r.kind === "add") out.added++;
    else if (r.kind === "del") out.removed++;
    else out.unchanged++;
  }
  return out;
}

/**
 * The rows as Split's pairs: a same row stands on both sides; a run of removed lines beside the run of added
 * lines that follows it, line for line, the longer run's extra lines alone on their side.
 */
export function splitRows(rows: readonly DiffRow[]): SplitPair[] {
  const out: SplitPair[] = [];
  for (let i = 0; i < rows.length; ) {
    const r = rows[i];
    if (r.kind === "same") {
      out.push({ left: r, right: r });
      i++;
      continue;
    }
    const dels: DiffRow[] = [],
      adds: DiffRow[] = [];
    while (i < rows.length && rows[i].kind === "del") dels.push(rows[i++]);
    while (i < rows.length && rows[i].kind === "add") adds.push(rows[i++]);
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) out.push({ left: dels[k], right: adds[k] });
  }
  return out;
}

/**
 * What a view draws: every row, but a run of unchanged rows longer than twice `context` keeps `context` rows at
 * each end and folds the rest into one band (its `rows`, to open it in place). A run of twice the context or fewer
 * shows in full; with no context every unchanged row is folded.
 */
export function collapseSame(rows: readonly DiffRow[], context = 3): DiffDisplayItem[] {
  const keep = Number.isFinite(context) ? Math.max(0, Math.floor(context)) : rows.length;
  const out: DiffDisplayItem[] = [];
  const row = (i: number) => out.push({ kind: "row", row: rows[i], index: i });
  for (let i = 0; i < rows.length; ) {
    if (rows[i].kind !== "same") {
      row(i++);
      continue;
    }
    let end = i;
    while (end < rows.length && rows[end].kind === "same") end++;
    if (end - i <= 2 * keep) {
      for (; i < end; i++) row(i);
      continue;
    }
    const from = i + keep,
      to = end - keep;
    for (let k = i; k < from; k++) row(k);
    // the band's name: where its rows stand in the texts, so it keeps its place when the view is drawn again
    out.push({
      kind: "fold",
      id: `fold-${rows[from].a ?? from}-${rows[to - 1].b ?? to - 1}`,
      count: to - from,
      rows: rows.slice(from, to),
    });
    for (let k = to; k < end; k++) row(k);
    i = end;
  }
  return out;
}

/** What Split draws from what Unified draws: each row a pair of sides, each band as it is; a band ends a run. */
export function splitItems(items: readonly DiffDisplayItem[]): SplitDisplayItem[] {
  const out: SplitDisplayItem[] = [];
  let run: DiffRow[] = [];
  const flush = () => {
    for (const pair of splitRows(run)) out.push({ kind: "pair", ...pair });
    run = [];
  };
  for (const it of items) {
    if (it.kind === "fold") {
      flush();
      out.push(it);
    } else run.push(it.row);
  }
  flush();
  return out;
}

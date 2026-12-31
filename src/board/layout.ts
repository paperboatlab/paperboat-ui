// The Board's layout (moved from Simplicial's web/src/board/boardLayout.ts, julix#224 stage 1): a grid of equal
// cells, each card S, M, L or XL (or its own span), decorations, tabs. Plain data in and out: the app keeps the layout
// where it belongs (Simplicial in its flow file, Julix in .julix/boards/), the kit never stores it.
//
// A card is named by its id, which the layout calls `block` (Simplicial's monitor block, whose flow files already
// hold layouts in this shape); what exists is the app's (`cards`), where it sits is the layout's.
import { DEFAULT_COLUMNS, MAX_COLUMNS } from "./boardFile.js";

export type Size = "compact" | "normal" | "large" | "xlarge";

/** What a card occupies, in grid cells (columns x rows). */
export const CELLS: Record<Size, [number, number]> = { compact: [1, 1], normal: [2, 1], large: [2, 2], xlarge: [3, 3] };
export const SIZES: Size[] = ["compact", "normal", "large", "xlarge"];
/** The preset a w x h span reads as (a card's readouts and a Scope's caption follow it): the biggest that fits in it. */
export function sizeOfSpan(w: number, h: number): Size {
  return w >= 3 && h >= 3 ? "xlarge" : w >= 2 && h >= 2 ? "large" : w >= 2 ? "normal" : "compact";
}
/** What the size picker shows. */
export const SIZE_LABEL: Record<Size, string> = { compact: "S", normal: "M", large: "L", xlarge: "XL" };

/** The columns of a grid whose layout doesn't say, and the most it has. */
export { DEFAULT_COLUMNS, MAX_COLUMNS };
/** The lowest row a saved place may name: a file can hold any number, and a grid drawn from a huge one (or searched for
 *  a free spot) would never end; MAX_COLUMNS is there for the same. */
export const MAX_ROW = 200;

/** The columns a layout asks for, as a grid has them: a whole number from 1 to MAX_COLUMNS. What isn't a count (no
 *  number, 0, less) is the default. A saved file may hold anything; this is what reaches the grid. */
export function gridColumns(asked: number | undefined): number {
  if (asked === undefined || !Number.isFinite(asked) || asked < 1) return DEFAULT_COLUMNS;
  return Math.min(MAX_COLUMNS, Math.floor(asked));
}

/** A saved place's cell held to the grid: whole, from `lo` to `hi`. The layout itself stays as it was saved until the
 *  user edits it; only where it is used is it held. */
const held = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? Math.floor(v) : lo));

/** A card's own settings (a Scope's mode, say), kept with its place. */
export type CardSettings = Record<string, unknown>;

/** Where things sit on a Board: the data an app keeps and gives back. */
export type BoardLayout = {
  /** Grid columns; the Board fits fewer on a narrow screen. */
  columns?: number;
  instruments?: {
    /** The card's id. */
    block: string;
    /** compact (S, 1x1 cells), normal (M, 2x1), large (L, 2x2), xlarge (XL, 3x3). Absent: the card's own default. */
    size?: Size;
    /** Top-left cell: [column, row]. Absent: the automatic order. */
    at?: [number, number];
    /** Its own size in cells, [columns, rows], each at most the grid's columns; it overrides `size`. Only a card that
     *  can be resized takes one. */
    span?: [number, number];
    /** The tab it is on (one of `tabs`); absent: the first. */
    tab?: string;
    settings?: CardSettings;
  }[];
  /** Pages of the Board, each with its own grid. A tab strip shows when there are two or more. Absent: one page. */
  tabs?: string[];
  /** What is not a card. section: a titled frame round a group of cells (takes no cells). hline, vline: a rule in the
   *  gap along `span` columns or rows (takes no cells). label: text that takes cells like a card (`span` [w, h],
   *  default [2, 1]); a section's title and a label's text may hold `{name}` or `{name:.2f}` values (text.ts).
   *  console, station, controls: a frame that takes cells (`span` [w, h], default [4, 3]), filled by the app. */
  decorations?: {
    kind: "section" | "hline" | "vline" | "label" | "console" | "station" | "controls";
    text?: string;
    at: [number, number];
    span?: number | [number, number];
    style?: "heading" | "note";
    tab?: string;
  }[];
};

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** A whole number of at least `min`. */
const isWhole =
  (min: number) =>
  (v: unknown): v is number =>
    typeof v === "number" && Number.isInteger(v) && v >= min;
const isPair = (v: unknown, one: (n: unknown) => boolean) => Array.isArray(v) && v.length === 2 && v.every(one);
const optional = (v: unknown, ok: (x: unknown) => boolean) => v === undefined || ok(v);
const DECO_KINDS: readonly string[] = ["section", "hline", "vline", "label", "console", "station", "controls"];

/**
 * The layout `raw` holds (a `board` key read from a file, or what a browser kept), or null when it is not one: a Board
 * must not draw from a shape the grid can't place (a span of 0, a decoration that is null, an instrument that is
 * text). A place or a column count is any number: a saved flow may hold a place off the grid (a ghost's), and the grid
 * copes; a span is a whole number of cells. The one guard for every app (moved from Simplicial's readLayout and Julix's card checks,
 * paperboat-ui#397). What it doesn't know (a field a later app version added, a Julix card's own) it leaves be, so an
 * app checks its own fields after this one.
 */
export function readLayout(raw: unknown): BoardLayout | null {
  if (!isObject(raw)) return null;
  const { columns, instruments, tabs, decorations } = raw;
  if (!optional(columns, isNumber)) return null;
  if (!optional(tabs, (t) => Array.isArray(t) && t.every((x) => typeof x === "string"))) return null;
  const instrument = (i: unknown) =>
    isObject(i) &&
    typeof i.block === "string" &&
    optional(i.size, (x) => typeof x === "string" && (SIZES as string[]).includes(x)) &&
    optional(i.at, (x) => isPair(x, isNumber)) &&
    optional(i.span, (x) => isPair(x, isWhole(1))) &&
    optional(i.tab, (x) => typeof x === "string") &&
    optional(i.settings, isObject);
  if (!optional(instruments, (l) => Array.isArray(l) && l.every(instrument))) return null;
  const decoration = (d: unknown) =>
    isObject(d) &&
    typeof d.kind === "string" &&
    DECO_KINDS.includes(d.kind) &&
    isPair(d.at, isNumber) &&
    optional(d.text, (x) => typeof x === "string") &&
    optional(d.span, (x) => isWhole(1)(x) || isPair(x, isWhole(1))) &&
    optional(d.style, (x) => x === "heading" || x === "note") &&
    optional(d.tab, (x) => typeof x === "string");
  if (!optional(decorations, (l) => Array.isArray(l) && l.every(decoration))) return null;
  return raw as BoardLayout;
}

/** What the grid needs of a card to place it. */
export type BoardCard = {
  /** The size it opens at. Absent: normal (M). */
  size?: Size;
  /** Where it goes in the automatic order, lowest first. Absent: 2. Ties: `x`, then `y` (Simplicial: where its block
   *  sits on the Flow), then the order of `cards`. */
  order?: number;
  x?: number;
  y?: number;
  /** It takes any span of cells (a plot, a picture): Arrange shows its corner to drag. */
  resizable?: boolean;
  /** What a person calls it (its remove key's label); default its id. */
  name?: string;
  /** Its inside answers the pointer (a plot, a 3D part, code): a `bare` Board leaves it be, and the card is dragged by a
   *  band round its edge, or by a finger held anywhere on it. */
  live?: boolean;
};

/** The size a card opens at when its layout does not say. */
export function defaultSize(c: Pick<BoardCard, "size">): Size {
  return c.size ?? "normal";
}

type Deco = NonNullable<BoardLayout["decorations"]>[number];
export type DecoKind = Deco["kind"];

/** A card on the grid. `tab` is its tab's name, "" when the layout has no tabs. */
export type Placed = {
  block: string;
  size: Size;
  col: number;
  row: number;
  w: number;
  h: number;
  tab: string;
  span?: [number, number];
  settings?: CardSettings;
};

/**
 * A decoration on the grid, by its place in the layout's list. A section or a rule takes no cells: it is drawn in the
 * gaps. A label takes cells like a card. `hidden`: not drawn on a screen narrower than the layout, where cells mean
 * little (labels flow in reading order instead).
 */
export type PlacedDeco = {
  index: number;
  kind: DecoKind;
  text: string;
  style: "heading" | "note";
  col: number;
  row: number;
  w: number;
  h: number;
  tab: string;
  hidden: boolean;
};

/** A layout laid out on a grid of `columns`: what is drawn, and what an edit starts from. */
export type Arranged = {
  columns: number;
  narrowed: boolean;
  tabs: string[];
  instruments: Placed[];
  decorations: PlacedDeco[];
  /** A page's rows; absent on a Board, which grows downwards. */
  rows?: number;
  /** The cards a page has no room left for, as the layout keeps them: not drawn, for the app to say so. */
  unplaced: NonNullable<BoardLayout["instruments"]>;
};

/**
 * The automatic order, which is where a card with no saved place goes: by its `order`; within one by `x`, then `y`,
 * then as `cards` lists them (Simplicial: the Flow canvas left to right, then top to bottom).
 */
export function autoOrder(cards: Record<string, BoardCard>): string[] {
  const rank = (n: string) => cards[n].order ?? 2;
  return Object.keys(cards).sort(
    (a, b) => rank(a) - rank(b) || (cards[a].x ?? 0) - (cards[b].x ?? 0) || (cards[a].y ?? 0) - (cards[b].y ?? 0),
  );
}

/** A label and the frames take cells like a card; a section and a rule are drawn in the gaps. */
const takesCells = (kind: DecoKind) =>
  kind === "label" || kind === "console" || kind === "station" || kind === "controls";

/** A decoration's size in cells: a rule is one cell wide or tall and runs `span` cells. */
function decoCells(d: Deco, columns: number): [number, number] {
  const n = typeof d.span === "number" ? d.span : 1;
  const [w, h] = Array.isArray(d.span)
    ? d.span
    : d.kind === "section"
      ? [2, 2]
      : d.kind === "console" || d.kind === "station" || d.kind === "controls"
        ? [4, 3]
        : [2, 1];
  const cells: [number, number] = d.kind === "hline" ? [n, 1] : d.kind === "vline" ? [1, n] : [w, h];
  return [Math.min(Math.max(1, cells[0]), columns), Math.max(1, cells[1])];
}

/**
 * Lay the layout out: every card, on the tab it names (else the first), on a grid of `columns`. Per tab, labels sit
 * where they say and take their cells; saved places of cards are kept, in the order the layout lists them: one that
 * no longer fits (taken, or past the edge) moves to the first free spot from there. The rest, and a layout's cards
 * that no longer exist (ignored), fall in by `autoOrder`, each in the first free spot. Sections and rules take no
 * cells. On a screen narrower than the layout (`columns` fewer than it was made for) saved cells mean little: labels
 * and cards keep their reading order (saved row, then column) and flow into the fewer columns, and sections and rules
 * are hidden. With `rows` the grid is a page of so many: nothing goes below them, a card that finds no room from its
 * place down takes the first above it, and one that finds none at all is in `unplaced`; a page is never narrowed.
 */
export function arrange(
  cards: Record<string, BoardCard>,
  layout: BoardLayout | undefined,
  asked: number,
  rows?: number,
): Arranged {
  const columns = gridColumns(asked);
  const tabs = [...new Set(layout?.tabs ?? [])];
  const tabOf = (t: string | undefined) => (tabs.length === 0 ? "" : t !== undefined && tabs.includes(t) ? t : tabs[0]);
  // a page (`rows`) has its own cells and never fewer columns
  const narrowed = rows === undefined && columns < gridColumns(layout?.columns);
  /** The last row something `h` rows tall may start in. */
  const lastRow = (h: number) => (rows === undefined ? MAX_ROW : rows - h);
  const unplaced: NonNullable<BoardLayout["instruments"]> = [];
  const saved = new Map((layout?.instruments ?? []).filter((i) => cards[i.block]).map((i) => [i.block, i]));
  const decorations: PlacedDeco[] = (layout?.decorations ?? []).map((d, index) => {
    const [w, asTall] = decoCells(d, columns),
      h = Math.min(asTall, rows ?? asTall);
    return {
      index,
      kind: d.kind,
      text: d.text ?? "",
      style: d.style ?? "heading",
      col: held(d.at[0], 0, columns - w),
      row: held(d.at[1], 0, lastRow(h)),
      w,
      h,
      tab: tabOf(d.tab),
      hidden: narrowed && !takesCells(d.kind),
    };
  });
  const instruments: Placed[] = [];
  const order = autoOrder(cards);

  for (const tab of tabs.length ? tabs : [""]) {
    const taken = new Set<string>();
    const free = (c: number, r: number, w: number, h: number) => {
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) if (taken.has(`${c + i},${r + j}`)) return false;
      return true;
    };
    const claim = (c: number, r: number, w: number, h: number) => {
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) taken.add(`${c + i},${r + j}`);
    };
    // The first free spot for w x h from (c, r): wanted cell first, then the rest of the row, then the rows below; on
    // a page, which ends, then from its top down to the wanted cell. Undefined: the page has no room left for it.
    const spot = (wantedCol: number, wantedRow: number, w: number, h: number): [number, number] | undefined => {
      const r = held(wantedRow, 0, lastRow(h)),
        c = held(wantedCol, 0, columns - w); // a saved place off the grid is held to it
      for (let row = r; rows === undefined || row <= lastRow(h); row++) {
        for (let col = row === r ? c : 0; col + w <= columns; col++) if (free(col, row, w, h)) return [col, row];
      }
      for (let row = 0; row <= r; row++) {
        for (let col = 0; col + w <= columns; col++) if (free(col, row, w, h)) return [col, row];
      }
    };
    const labels = decorations.filter((d) => d.tab === tab && takesCells(d.kind));
    const mine = [...saved.values()].filter((i) => tabOf(i.tab) === tab);
    const sized = (block: string) => {
      const span = cards[block].resizable ? saved.get(block)?.span : undefined;
      if (span) {
        // Its own span: at most the grid's columns each way.
        const w = Math.min(Math.max(1, span[0]), columns),
          h = Math.min(Math.max(1, span[1]), rows ?? columns);
        return { size: sizeOfSpan(w, h), w, h, span };
      }
      const size = saved.get(block)?.size ?? defaultSize(cards[block]);
      return { size, w: Math.min(CELLS[size][0], columns), h: Math.min(CELLS[size][1], rows ?? CELLS[size][1]) };
    };
    const put = (block: string, c: number, r: number) => {
      const { size, w, h, span } = sized(block);
      const entry = saved.get(block);
      const at = spot(c, r, w, h);
      if (!at) {
        if (entry)
          unplaced.push(entry); // its place is kept as it was saved
        else unplaced.push({ block });
        return;
      }
      const [col, row] = at;
      claim(col, row, w, h);
      // `scope` is what Simplicial's layouts saved before settings were generic called them
      const settings = entry?.settings ?? (entry as { scope?: CardSettings } | undefined)?.scope;
      instruments.push({
        block,
        size,
        col,
        row,
        w,
        h,
        tab,
        ...(span ? { span } : {}),
        ...(settings ? { settings } : {}),
      });
    };
    if (!narrowed) {
      for (const l of labels) claim(l.col, l.row, l.w, l.h); // a label is where it says, and takes its cells
      for (const i of mine) if (i.at) put(i.block, i.at[0], i.at[1]);
    } else {
      // Reading order: saved row, then column, labels and cards together.
      type Item = { key: [number, number]; run: () => void };
      const items: Item[] = [
        ...labels.map(
          (l): Item => ({
            key: [l.row, l.col],
            run: () => {
              const [col, row] = spot(0, 0, l.w, l.h)!; // no page is narrowed: there is always room below
              claim(col, row, l.w, l.h);
              l.col = col;
              l.row = row;
            },
          }),
        ),
        ...mine
          .filter((i) => i.at)
          .map((i): Item => ({ key: [i.at?.[1] ?? 0, i.at?.[0] ?? 0], run: () => put(i.block, 0, 0) })),
      ].sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1]);
      for (const item of items) item.run();
    }
    // The cards with no place on this tab: not listed, or listed without `at`; unlisted ones are on the first tab.
    const done = new Set([...instruments.filter((p) => p.tab === tab), ...unplaced].map((p) => p.block));
    for (const block of order) {
      if (done.has(block)) continue;
      const listed = saved.get(block);
      if (listed ? tabOf(listed.tab) !== tab : tab !== (tabs[0] ?? "")) continue;
      put(block, 0, 0);
    }
  }
  return { columns, narrowed, tabs, instruments, decorations, unplaced, ...(rows === undefined ? {} : { rows }) };
}

/** The rows a tab's grid needs, counting what is on it. */
export function rowsOf(a: Arranged, tab: string): number {
  return Math.max(
    0,
    ...a.instruments.filter((p) => p.tab === tab).map((p) => p.row + p.h),
    ...a.decorations.filter((d) => d.tab === tab && !d.hidden).map((d) => d.row + d.h),
  );
}

// ---- Saving: the layout that records an arrangement exactly, and the edits that make one ----

/** The layout that records `a`; `first`, a card, is listed first so what it lands on makes way. */
export function layoutOf(a: Arranged, first?: string): BoardLayout {
  const tabbed = a.tabs.length > 0;
  const instruments = a.instruments.map((p) => ({
    block: p.block,
    size: p.size,
    ...(p.span ? { span: p.span } : {}),
    ...(p.col >= 0 ? { at: [p.col, p.row] as [number, number] } : {}),
    ...(tabbed ? { tab: p.tab } : {}),
    ...(p.settings ? { settings: p.settings } : {}),
  }));
  const lead = instruments.findIndex((i) => i.block === first);
  if (lead > 0) instruments.unshift(...instruments.splice(lead, 1));
  const decorations: Deco[] = a.decorations.map((d) => {
    const line = d.kind === "hline" || d.kind === "vline";
    return {
      kind: d.kind,
      ...(d.kind === "label" || (d.kind === "section" && d.text) ? { text: d.text } : {}),
      at: [d.col, d.row] as [number, number],
      span: line ? (d.kind === "hline" ? d.w : d.h) : ([d.w, d.h] as [number, number]),
      ...(d.kind === "label" && d.style === "note" ? { style: "note" as const } : {}),
      ...(tabbed ? { tab: d.tab } : {}),
    };
  });
  return {
    columns: a.columns,
    ...(tabbed ? { tabs: a.tabs } : {}),
    instruments: [...instruments, ...a.unplaced], // what a page has no room for keeps its entry
    ...(decorations.length ? { decorations } : {}),
  };
}

/** The layout with a card's own settings changed; `undefined` or none drops them. */
export function setSettings(a: Arranged, block: string, settings: CardSettings | undefined): BoardLayout {
  return edit(a, (m) => {
    const p = m.instruments.find((i) => i.block === block);
    if (!p) return;
    if (settings && Object.keys(settings).length) p.settings = settings;
    else delete p.settings;
  });
}

/** Copy `a`, change the copy, and give the layout that records it. */
function edit(a: Arranged, change: (m: Arranged) => string | undefined | void): BoardLayout {
  const m = structuredClone(a);
  return layoutOf(m, change(m) || undefined);
}

const placedOf = (m: Arranged, block: string) => {
  const p = m.instruments.find((q) => q.block === block);
  if (!p) throw new Error(`no card ${block} on the Board`);
  return p;
};

export const moveInstrument = (a: Arranged, block: string, col: number, row: number) =>
  edit(a, (m) => {
    const p = placedOf(m, block);
    p.col = Math.max(0, col);
    p.row = Math.max(0, row);
    return block;
  });

export const resizeInstrument = (a: Arranged, block: string, size: Size) =>
  edit(a, (m) => {
    const p = placedOf(m, block);
    p.size = size;
    delete p.span;
    return block;
  });

/** A resizable card to w x h cells: each at least 1 and at most the grid's columns, and no wider than fits from its
 *  column; on a page no taller than fits from its row. */
export const spanInstrument = (a: Arranged, block: string, w: number, h: number) =>
  edit(a, (m) => {
    const p = placedOf(m, block);
    p.span = [
      Math.min(Math.max(1, w), m.columns - p.col),
      Math.min(Math.max(1, h), m.rows === undefined ? m.columns : m.rows - p.row),
    ];
    p.size = sizeOfSpan(...p.span);
    return block;
  });

/** A card to another tab: it takes the first free cell there. */
export const moveToTab = (a: Arranged, block: string, tab: string) =>
  edit(a, (m) => {
    const p = placedOf(m, block);
    p.tab = tab;
    p.col = -1;
  });

export const addDecoration = (a: Arranged, kind: DecoKind, tab: string) =>
  edit(a, (m) => {
    const bottom = rowsOf(m, tab);
    const [w, h] =
      kind === "section"
        ? [3, 2]
        : kind === "console" || kind === "station" || kind === "controls"
          ? [4, 3]
          : kind === "label"
            ? [2, 1]
            : kind === "hline"
              ? [m.columns, 1]
              : [1, Math.max(2, bottom)];
    m.decorations.push({
      index: m.decorations.length,
      kind,
      text: kind === "label" ? "Label" : kind === "section" ? "Section" : "",
      style: "heading",
      col: kind === "vline" ? Math.min(1, m.columns - 1) : 0,
      row: kind === "vline" ? 0 : bottom,
      w: Math.min(w, m.columns),
      h,
      tab,
      hidden: false,
    });
  });

const decoOf = (m: Arranged, index: number) => {
  const d = m.decorations.find((x) => x.index === index);
  if (!d) throw new Error(`no decoration ${index} on the Board`);
  return d;
};

export const moveDecoration = (a: Arranged, index: number, col: number, row: number) =>
  edit(a, (m) => {
    const d = decoOf(m, index);
    d.col = Math.min(Math.max(0, col), m.columns - d.w);
    d.row = Math.min(Math.max(0, row), m.rows === undefined ? Infinity : m.rows - d.h);
  });

/** A section or label to w x h cells, or a rule to a length of w (hline) or h (vline). */
export const resizeDecoration = (a: Arranged, index: number, w: number, h: number) =>
  edit(a, (m) => {
    const d = decoOf(m, index);
    const tall = Math.min(Math.max(1, h), m.rows === undefined ? Infinity : m.rows - d.row);
    if (d.kind === "hline") d.w = Math.min(Math.max(1, w), m.columns - d.col);
    else if (d.kind === "vline") d.h = tall;
    else {
      d.w = Math.min(Math.max(1, w), m.columns - d.col);
      d.h = tall;
    }
  });

export const editDecoration = (a: Arranged, index: number, patch: Partial<Pick<PlacedDeco, "text" | "style">>) =>
  edit(a, (m) => void Object.assign(decoOf(m, index), patch));

export const removeDecoration = (a: Arranged, index: number) =>
  edit(a, (m) => {
    m.decorations = m.decorations.filter((x) => x.index !== index).map((d, i) => ({ ...d, index: i }));
  });

/** A new tab. The first one made turns the page into two: what is there stays on "Main". */
export const addTab = (a: Arranged, name: string) =>
  edit(a, (m) => {
    if (m.tabs.length === 0) {
      m.tabs = ["Main"];
      for (const p of m.instruments) p.tab = "Main";
      for (const d of m.decorations) d.tab = "Main";
    }
    m.tabs.push(name);
  });

export const renameTab = (a: Arranged, from: string, to: string) =>
  edit(a, (m) => {
    if (!to || (to !== from && m.tabs.includes(to))) return;
    m.tabs = m.tabs.map((t) => (t === from ? to : t));
    for (const p of m.instruments) if (p.tab === from) p.tab = to;
    for (const d of m.decorations) if (d.tab === from) d.tab = to;
  });

export const tabIsEmpty = (a: Arranged, tab: string) =>
  !a.instruments.some((p) => p.tab === tab) && !a.decorations.some((d) => d.tab === tab);

/** An empty tab removed; with one tab left the strip goes and the page is one again. */
export const removeTab = (a: Arranged, tab: string) =>
  edit(a, (m) => {
    if (!tabIsEmpty(m, tab)) return;
    m.tabs = m.tabs.filter((t) => t !== tab);
    if (m.tabs.length === 1) {
      m.tabs = [];
      for (const p of m.instruments) p.tab = "";
      for (const d of m.decorations) d.tab = "";
    }
  });

/** A name for a new tab that no tab has. */
export function freshTabName(tabs: string[]): string {
  let n = tabs.length + 1;
  while (tabs.includes(`Tab ${n}`)) n++;
  return `Tab ${n}`;
}

// ---- Removing and adding cards: what is on the Board is the app's, so these only keep the layout in step ----

/** The layout without `block`'s place (its size, cell, tab and settings); the same layout when it holds none. A
 *  removed card is the app's to take away; Undo puts it back with the layout from before (`Removed.before`). */
export function withoutCard(layout: BoardLayout | undefined, block: string): BoardLayout | undefined {
  if (!layout?.instruments?.some((i) => i.block === block)) return layout;
  return { ...layout, instruments: layout.instruments.filter((i) => i.block !== block) };
}

/** A card dropped on the Board: the layout with `block` at the cell `at` (on `tab` when the layout has tabs), listed
 *  first so what it lands on makes way, at `size` when given. A card that had a place moves. */
export function placeCard(
  layout: BoardLayout | undefined,
  block: string,
  at: { col: number; row: number },
  tab = "",
  size?: Size,
): BoardLayout {
  const rest = (layout?.instruments ?? []).filter((i) => i.block !== block);
  const tabbed = (layout?.tabs?.length ?? 0) > 0;
  const entry = {
    block,
    ...(size ? { size } : {}),
    at: [Math.max(0, at.col), Math.max(0, at.row)] as [number, number],
    ...(tabbed && tab ? { tab } : {}),
  };
  return { ...(layout ?? {}), instruments: [entry, ...rest] };
}

/** Where a drop of w x h cells lands with the pointer over `cell`: its top-left there, kept inside the columns. */
export function dropCell(cell: { col: number; row: number }, w: number, columns: number) {
  return {
    col: Math.min(Math.max(0, cell.col), Math.max(0, columns - Math.min(w, columns))),
    row: Math.max(0, cell.row),
  };
}

/** A size in cells: a preset's, or [columns, rows] as given. */
export const cellsOf = (s: Size | [number, number]): [number, number] => (Array.isArray(s) ? s : CELLS[s]);

// The Board (moved from Simplicial's web/src/board/Board.tsx, julix#224 stage 1): a grid of equal cells, one card per
// thing the app puts on it (Simplicial: an instrument per monitor block; Julix: a figure or a variable), each S, M, L
// or XL. Decorations belong to the layout: sections, rules, labels with live values, frames the app fills. Tabs each
// have their own grid. Where things sit is the layout, given in and handed back (`onLayout`), never kept by the kit.
// While Arrange is on: drag a card or decoration to a cell (or move it with the arrow keys), pick sizes (a resizable
// card also by dragging its corner, up to the grid's columns each way), add and edit decorations and tabs.
// Off unless the app turns them on: removable cards (an × with the card's own keys on hover or focus and in Arrange,
// and Delete; `onRemove` gives what Undo needs), and a drop target (`drop`: the cells a drag will take light up under
// the pointer; the drop gives back its cell). Motion is the kit's tokens only (motion.ts, board.css).
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Key, RemoveKey } from "../controls/Key.tsx";
import { Segmented } from "../controls/controls.tsx";
import { pressToDrag } from "../controls/dragGesture.ts";
import {
  CELLS,
  gridColumns,
  SIZES,
  SIZE_LABEL,
  addDecoration,
  addTab,
  arrange as arrangeLayout,
  cellsOf,
  dropCell,
  editDecoration,
  freshTabName,
  moveDecoration,
  moveInstrument,
  moveToTab,
  removeDecoration,
  removeTab,
  renameTab,
  resizeDecoration,
  resizeInstrument,
  rowsOf,
  sizeOfSpan,
  spanInstrument,
  tabIsEmpty,
  withoutCard,
  type Arranged,
  type BoardCard,
  type BoardLayout,
  type DecoKind,
  type Placed,
  type PlacedDeco,
  type Size,
} from "./layout.ts";
import { tokenMs, useGlide } from "./motion.ts";
import { formatText } from "./text.ts";
import { composing } from "../controls/composing.ts";

export const GAP = 12; // px between cells
export const ROW = 116; // px, one cell's height
const MIN_CELL = 96; // px: a Board too narrow for the layout's columns gets fewer
const BAND = 10; // px on the screen: what a live card is dragged by, round its edge (`bare`)
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const ADD: Record<DecoKind, [string, string]> = {
  section: ["Section", "A titled frame round a group of cells"],
  label: ["Label", "A heading or a note; {name} in it shows that value"],
  hline: ["Rule —", "A horizontal rule between rows"],
  vline: ["Rule |", "A vertical rule between columns"],
  console: ["Console", "What the app logged, in a frame"],
  station: ["Station", "A view of the station, in a frame"],
  controls: ["Controls", "Variable controls, in a frame"],
};
/** What Arrange offers to add when the app doesn't say. */
const ADD_DEFAULT: DecoKind[] = ["section", "label", "hline", "vline"];

/** A card removed (its × or Delete): what Undo needs. The app takes the card away (it is the app's); Undo puts it
 *  back and gives the Board `before` again, which puts it where it was. */
export type Removed<C extends BoardCard = BoardCard> = {
  id: string;
  card: C;
  /** The layout before: the card's place, size, tab and settings in it. */
  before: BoardLayout | undefined;
  /** The layout without it (handed to `onLayout` too). */
  layout: BoardLayout | undefined;
};

/** The Board as a drop target: a drag from elsewhere (a variable, a figure's card) put on it. */
export type BoardDrop = {
  /** The cells a drag would take (a size, or [columns, rows]), or null for one the Board doesn't take. Called while it
   *  passes over: read only `dataTransfer.types` (its data is hidden until the drop). */
  accepts: (e: DragEvent) => Size | [number, number] | null;
  /** The drop: the cell its top-left lands on (the first lit one), on the open tab. `placeCard` (layout.ts) puts the
   *  app's new card there. */
  onDrop: (at: { col: number; row: number; tab: string }, e: DragEvent) => void;
};

/** The words the Board says that an app may put its own way. */
export type BoardWords = {
  /** Arrange's hint. */
  hint: ReactNode;
  /** Arrange's hint on a Board narrower than its layout. */
  narrowed: ReactNode;
  /** Reset layout's title, while there is a layout of the user's own. */
  reset: string;
  /** Reset layout's title, while there is none. */
  given: string;
};
const WORDS: BoardWords = {
  hint: "Drag a card or decoration to a cell (or focus it and use the arrow keys); double-click text to edit it.",
  narrowed: "The Board is narrower than its layout: widen it to arrange.",
  reset: "Back to the layout the Board was given, or the automatic one",
  given: "This is the layout the Board was given",
};

/** A page of a fixed shape: `columns` by `rows` cells on `width` by `height` px. */
export type BoardPage = { columns: number; rows: number; width: number; height: number };

export type BoardProps<C extends BoardCard = BoardCard> = {
  /** What is on the Board, by id: the app's to decide. */
  cards: Record<string, C>;
  /** Where things sit (data in); undefined: the automatic order. */
  layout: BoardLayout | undefined;
  /** Every change of the arrangement, as a whole layout (data out); undefined: Reset layout. */
  onLayout: (next: BoardLayout | undefined) => void;
  /** A card's face: the kit's Instrument frame with the app's face in it. */
  face: (p: Placed, card: C) => ReactNode;
  /** The card's own keys (a pin, ⋯), shown on hover or focus, before its ×. */
  tools?: (p: Placed, card: C) => ReactNode;
  /** Arrange is on. */
  arrange: boolean;
  /** Arrange without its bar, its size keys and its ×, for a page where nothing may stand over the cards (a slide): a
   *  card is dragged where it stands or moved with the arrow keys, a resizable one by its corner, which shows under the
   *  pointer or with the keyboard; the cells show only while a card is dragged or resized. A `live` card's inside stays
   *  as it is without Arrange: it is dragged by its edge (the move pointer and its outline show where), or by a finger
   *  held on it, and its own keys work once its inside has the focus. */
  bare?: boolean;
  /** The open tab (the layout's tabs), and a change of it. */
  tab: string;
  onTab: (tab: string) => void;
  /** What an empty Board says. */
  empty?: ReactNode;
  /** The decorations Arrange offers to add; default a section, a label and the two rules. */
  add?: DecoKind[];
  /** The values a label's text may show (`{name}`): the latest of each card, else a variable's. */
  latest?: Record<string, unknown>;
  vars?: Record<string, unknown>;
  /** A console, station or controls decoration's content. */
  frame?: (d: PlacedDeco) => ReactNode;
  /** The user's own layout exists: Reset layout goes back to the given one. Default: a layout is given. */
  custom?: boolean;
  words?: Partial<BoardWords>;
  /** Its keys at least 32 px across, for a finger: a card's own keys, its ×, the sizes and Arrange's bar. Off by default. */
  touch?: boolean;
  /** Cards can be removed: an × with their own keys on hover or focus and in Arrange, and Delete. Off by default. */
  removable?: boolean;
  /** A card removed: its id, the card and the layouts before and after, for Undo. */
  onRemove?: (removed: Removed<C>) => void;
  /** A drop target for drags from elsewhere: off by default. */
  drop?: BoardDrop;
  /** A card that has just landed (a drop, Show from its note): it is brought into view and settles from 96% as its
   *  outline fades. Give another id, or null then the same, to play it again. */
  landed?: string | null;
  /** A page of a fixed shape in place of the Board that grows downwards (a slide): it never scrolls and is scaled as a
   *  whole to fit the Board's box, which needs a height. A card with no room on it isn't drawn (`arrange(…).unplaced`
   *  says which), and a change that would leave one more without room is not taken. */
  page?: BoardPage;
};

type Drag =
  | { kind: "instrument"; id: string; dx: number; dy: number }
  | { kind: "decoration"; id: number; dx: number; dy: number };

/** Text with `{name}` values in it, shown live: each value in mono, a dash before there is one. */
export function BoardText({
  text,
  latest,
  vars,
}: {
  text: string;
  latest: Record<string, unknown>;
  vars: Record<string, unknown>;
}) {
  return (
    <>
      {formatText(text, latest, vars).map((p, i) =>
        typeof p === "string" ? (
          p
        ) : (
          <output
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text, in order
            key={i}
            className={`board-val${p.value === "–" ? " idle" : ""}`}
            title={
              p.shadowed
                ? `${p.name}: the card (a variable has this name too)`
                : p.variable
                  ? `${p.name}: a variable`
                  : p.name
            }
          >
            {p.value}
          </output>
        ),
      )}
    </>
  );
}

/** Text edited where it stands: Enter or a click away keeps it, Escape drops the change; a value chip may take the
 *  focus. */
function EditText({
  value,
  label,
  onDone,
  inputRef,
}: {
  value: string;
  label: string;
  onDone: (v: string | null) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  return (
    <input
      className="board-deco-edit"
      // biome-ignore lint/a11y/noAutofocus: it opens on a double-click, to be typed in
      autoFocus
      aria-label={label}
      defaultValue={value}
      ref={(el) => {
        inputRef.current = el;
        if (el && !el.dataset.ready) {
          el.dataset.ready = "1";
          el.select();
        }
      }}
      onBlur={(e) => {
        if (!(e.relatedTarget as HTMLElement | null)?.closest(".board-values")) onDone(e.currentTarget.value);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (composing(e)) return;
        if (e.key === "Enter") onDone(e.currentTarget.value);
        if (e.key === "Escape") onDone(null);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    />
  );
}

/** A ref for what lies over a card's top: `property` on the card says how much of it that takes, for what has to make
 *  way. */
const room = (property: string, of: (over: HTMLElement) => number) => (over: HTMLSpanElement | null) => {
  const card = over?.parentElement;
  if (!over || !card || typeof ResizeObserver === "undefined") return;
  const ro = new ResizeObserver(() => card.style.setProperty(property, `${of(over)}px`));
  ro.observe(over);
  return () => {
    ro.disconnect();
    card.style.removeProperty(property);
  };
};
/** A card's keys lie over its top right: a tile's legend makes way. */
const keysRoom = room("--board-keys", (keys) => keys.offsetWidth);
/** In Arrange its sizes and × lie across its top: a plot's name and line keys make way. */
const toolsRoom = room("--board-tools", (tools) => tools.offsetHeight);

/** The columns a Board of `width` px shows of a layout made for `configured`: fewer when its cells would be narrower
 *  than 96 px. */
export function fitColumns(width: number, asked: number, padding = 32): number {
  const configured = gridColumns(asked);
  return width ? Math.max(1, Math.min(configured, Math.floor((width - padding + GAP) / (MIN_CELL + GAP)))) : configured;
}

export function Board<C extends BoardCard>({
  cards,
  layout,
  onLayout: save,
  face,
  tools,
  arrange,
  bare = false,
  tab: openTab,
  onTab,
  empty: emptyText,
  add = ADD_DEFAULT,
  latest = {},
  vars = {},
  frame,
  custom = layout !== undefined,
  words: ownWords,
  removable = false,
  touch = false,
  onRemove,
  drop,
  landed,
  page,
}: BoardProps<C>) {
  const words = { ...WORDS, ...ownWords };
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    setWidth(el.clientWidth);
    return () => watch.disconnect();
  }, []);
  const configured = gridColumns(layout?.columns);
  const columns = page ? page.columns : fitColumns(width, configured);
  const deep = page?.rows;
  const arranged = useMemo(() => arrangeLayout(cards, layout, columns, deep), [cards, layout, columns, deep]);
  /** An arrangement handed to the app; on a page, none that would leave one more card without room. */
  const commit = (next: BoardLayout | undefined) => {
    if (deep !== undefined && next) {
      const lost = new Set(arranged.unplaced.map((u) => u.block));
      if (arrangeLayout(cards, next, columns, deep).unplaced.some((u) => !lost.has(u.block))) return;
    }
    save(next);
  };
  // the room a page has, for the scale it is shown at
  const [fit, setFit] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  // the gap the app's styles give a page's cells: a live card's band takes half of it at the most
  const [gap, setGap] = useState(GAP);
  useLayoutEffect(() => {
    if (!fit) return;
    const read = () => {
      setRoom({ w: fit.clientWidth, h: fit.clientHeight });
      const cells = fit.querySelector(".board-grid");
      if (cells) setGap(parseFloat(getComputedStyle(cells).columnGap) || 0);
    };
    const watch = new ResizeObserver(read);
    watch.observe(fit);
    read();
    return () => watch.disconnect();
  }, [fit]);
  const scale = page ? Math.min(room.w / page.width, room.h / page.height) : 1;
  /** The last row something `h` rows tall may start in: any on a Board, one that keeps it on a page. */
  const lastRow = (h: number) => (deep === undefined ? Number.POSITIVE_INFINITY : deep - h);
  const { tabs } = arranged;
  const tab = tabs.length === 0 ? "" : tabs.includes(openTab) ? openTab : tabs[0];
  const placed = arranged.instruments.filter((p) => p.tab === tab);
  const decos = arranged.decorations.filter((d) => d.tab === tab && !d.hidden);
  const canEdit = arrange && !arranged.narrowed; // on a narrowed Board the cells are not the layout's
  const empty = arranged.instruments.length === 0 && arranged.decorations.length === 0;

  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState<Drag | null>(null);
  const [target, setTarget] = useState<{ col: number; row: number } | null>(null);
  const [picked, setPicked] = useState<number | null>(null); // the decoration selected
  const [editing, setEditing] = useState<number | null>(null); // the decoration whose text is edited
  const [sizing, setSizing] = useState<{ index: number; w: number; h: number } | null>(null);
  const sizingNow = useRef(sizing);
  const [spanning, setSpanning] = useState<{ block: string; w: number; h: number } | null>(null); // a card's corner
  const spanningNow = useRef(spanning);
  const editor = useRef<HTMLInputElement | null>(null);
  // a drag from elsewhere over the Board: the cells it would take
  const [over, setOver] = useState<{ col: number; row: number; w: number; h: number } | null>(null);
  // removed cards fading out, and the card landing
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [landing, setLanding] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    setLanding(null); // a card that is still landing lands again
    if (!landed) return;
    grid.current?.querySelector(`:scope > [data-card="${CSS.escape(landed)}"]`)?.scrollIntoView({ block: "nearest" });
    setLanding(landed);
    const t = window.setTimeout(() => setLanding(null), tokenMs(root.current, "--glide") + 50);
    return () => clearTimeout(t);
  }, [landed]);

  const rows = deep ?? Math.max(rowsOf(arranged, tab), over ? over.row + over.h : 0) + (canEdit || over ? 1 : 0);
  // the cards glide to new places; a new width or tab is no move
  useGlide(
    grid,
    placed.map((p) => `${p.block}:${p.col},${p.row},${p.w},${p.h}`).join(" "),
    `${width} ${columns} ${tab}`,
  );

  /** The cell under the pointer: the grid's own (its padding, the gaps, its scroll). */
  const cellAt = (e: { clientX: number; clientY: number }) => {
    const g = grid.current ?? root.current;
    if (!g) return { col: 0, row: 0 };
    const r = g.getBoundingClientRect(),
      s = getComputedStyle(g);
    const left = parseFloat(s.paddingLeft) || 0,
      top = parseFloat(s.paddingTop) || 0;
    const inner = g.clientWidth - left - (parseFloat(s.paddingRight) || 0);
    // a page is zoomed: the pointer's place in the page's own px, and its rows share the page's height
    const k = page ? r.width / g.offsetWidth : 1;
    const tall = page ? (g.clientHeight - top - (parseFloat(s.paddingBottom) || 0) + GAP) / page.rows : ROW + GAP;
    return {
      col: Math.floor((((e.clientX - r.left) / k - g.clientLeft - left + g.scrollLeft) * columns) / (inner + GAP)),
      row: Math.floor(((e.clientY - r.top) / k - g.clientTop - top + g.scrollTop) / tall),
    };
  };
  const sizeOf = (d: Drag) =>
    d.kind === "instrument" ? placed.find((q) => q.block === d.id) : decos.find((q) => q.index === d.id);
  const landingAt = (e: { clientX: number; clientY: number }) => {
    const d = drag.current,
      it = d && sizeOf(d);
    if (!d || !it) return null;
    const c = cellAt(e);
    return {
      col: Math.min(Math.max(0, c.col - d.dx), columns - it.w),
      row: Math.min(Math.max(0, c.row - d.dy), lastRow(it.h)),
    };
  };
  const stop = () => {
    drag.current = null;
    setDragging(null);
    setTarget(null);
  };
  const moveTo = (d: Drag, col: number, row: number) =>
    commit(
      d.kind === "instrument" ? moveInstrument(arranged, d.id, col, row) : moveDecoration(arranged, d.id, col, row),
    );
  const startDrag = (e: DragEvent, d: { kind: Drag["kind"]; id: string | number; col: number; row: number }) => {
    const c = cellAt(e);
    drag.current = { kind: d.kind, id: d.id, dx: Math.max(0, c.col - d.col), dy: Math.max(0, c.row - d.row) } as Drag;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(d.id));
    setDragging(drag.current);
  };
  const arrow = (e: KeyboardEvent, d: Drag, at: { col: number; row: number; w: number; h: number }) => {
    const step = ARROWS[e.key];
    if (!step || e.target !== e.currentTarget) return;
    e.preventDefault();
    const col = Math.min(Math.max(0, at.col + step[0]), columns - at.w);
    moveTo(d, col, Math.min(Math.max(0, at.row + step[1]), lastRow(at.h)));
  };

  /** A card removed: it fades on --motion, then the layout loses its place and the app the card; the focus goes to the
   *  next card. */
  const remove = (block: string) => {
    if (!removable || leaving.has(block) || !cards[block]) return;
    const done = () => {
      const next = withoutCard(layout, block);
      const all = [...(grid.current?.querySelectorAll<HTMLElement>(":scope > [data-card]") ?? [])];
      const at = all.findIndex((el) => el.dataset.card === block);
      const focus = all[at + 1]?.dataset.card ?? all[at - 1]?.dataset.card;
      setLeaving((s) => {
        const n = new Set(s);
        n.delete(block);
        return n;
      });
      onRemove?.({ id: block, card: cards[block], before: layout, layout: next });
      if (next !== layout) commit(next);
      if (focus)
        requestAnimationFrame(() =>
          grid.current?.querySelector<HTMLElement>(`:scope > [data-card="${CSS.escape(focus)}"]`)?.focus(),
        );
    };
    const fade = tokenMs(grid.current, "--motion");
    if (fade <= 0) return done();
    setLeaving((s) => new Set(s).add(block));
    timers.current.push(window.setTimeout(done, fade));
  };

  // a finger held on a live card takes it: its edge is too thin for one
  const touched = useRef(false); // the last press on a live card was a finger's
  const holding = useRef(false);
  const giveUp = useRef<(() => void) | null>(null);
  useEffect(() => () => giveUp.current?.(), []);
  const hold = (e: PointerEvent<HTMLElement>, p: Placed) => {
    touched.current = e.pointerType === "touch";
    if (!touched.current || !e.isPrimary || !grid.current || (e.target as Element).closest(".board-cell-grip")) return;
    const card = e.currentTarget,
      pointer = e.pointerId,
      c = cellAt(e);
    const d: Drag = { kind: "instrument", id: p.block, dx: Math.max(0, c.col - p.col), dy: Math.max(0, c.row - p.row) };
    let to: { col: number; row: number } | null = null;
    giveUp.current = pressToDrag(e.nativeEvent, grid.current, {
      hold: true,
      onStart: () => {
        holding.current = true;
        card.setPointerCapture(pointer); // what was under the finger moves no more
        drag.current = d;
        setDragging(d);
      },
      onMove: (clientX, clientY) => {
        to = landingAt({ clientX, clientY });
        setTarget(to);
      },
      onEnd: (started, drop) => {
        holding.current = false;
        if (!started) return;
        if (drop && to) moveTo(d, to.col, to.row);
        stop();
      },
    });
  };
  // and the page mustn't scroll under it: the listener is on the card from the start, or it is too late
  const still = useCallback((card: HTMLElement | null) => {
    if (!card) return;
    const on = (e: TouchEvent) => {
      if (holding.current) e.preventDefault();
    };
    card.addEventListener("touchmove", on, { passive: false });
    return () => card.removeEventListener("touchmove", on);
  }, []);
  // a page shown small: the band stays as wide on the screen
  const zoom = scale || 1;

  const dragged = dragging ? sizeOf(dragging) : undefined;
  const textual = (d: PlacedDeco | undefined) => d !== undefined && (d.kind === "label" || d.kind === "section");
  const decoKey = (e: KeyboardEvent, d: PlacedDeco) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      commit(removeDecoration(arranged, d.index));
      setPicked(null);
    } else if (e.key === "Enter" && textual(d)) {
      e.preventDefault();
      setEditing(d.index);
    } else arrow(e, { kind: "decoration", id: d.index, dx: 0, dy: 0 }, d);
  };
  const cardKey = (e: KeyboardEvent, p: Placed) => {
    if (e.target !== e.currentTarget) return;
    if (removable && (e.key === "Delete" || e.key === "Backspace")) {
      e.preventDefault();
      remove(p.block);
    } else if (canEdit) arrow(e, { kind: "instrument", id: p.block, dx: 0, dy: 0 }, p);
  };
  const finishText = (d: PlacedDeco, v: string | null) => {
    setEditing(null);
    if (v !== null && v !== d.text) commit(editDecoration(arranged, d.index, { text: v }));
  };
  const sizePoint = (e: PointerEvent, d: PlacedDeco) => {
    const c = cellAt(e);
    const h = Math.min(Math.max(1, c.row - d.row + 1), deep === undefined ? Number.POSITIVE_INFINITY : deep - d.row);
    sizingNow.current = { index: d.index, w: Math.max(1, c.col - d.col + 1), h };
    setSizing(sizingNow.current);
  };
  const spanPoint = (e: PointerEvent, p: Placed) => {
    const c = cellAt(e);
    spanningNow.current = {
      block: p.block,
      w: Math.min(Math.max(1, c.col - p.col + 1), columns - p.col),
      h: Math.min(Math.max(1, c.row - p.row + 1), deep === undefined ? columns : deep - p.row),
    };
    setSpanning(spanningNow.current);
  };
  const insertValue = (name: string) => {
    const el = editor.current;
    if (!el) return;
    el.setRangeText(`{${name}}`, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, "end");
    el.focus();
  };
  const shown = (d: PlacedDeco): PlacedDeco =>
    sizing?.index === d.index
      ? {
          ...d,
          ...(d.kind === "hline"
            ? { w: sizing.w }
            : d.kind === "vline"
              ? { h: sizing.h }
              : { w: sizing.w, h: sizing.h }),
        }
      : d;
  const editingDeco = editing === null ? undefined : arranged.decorations.find((d) => d.index === editing);
  const area = (p: { col: number; row: number; w: number; h: number }): CSSProperties => ({
    gridColumn: `${p.col + 1} / span ${p.w}`,
    gridRow: `${p.row + 1} / span ${p.h}`,
  });
  const names = [...Object.keys(latest), ...Object.keys(vars).filter((n) => !(n in latest))];

  // a drag from elsewhere: the cells it would take, lit under the pointer (drop target only)
  const outside = (e: DragEvent) => {
    if (!drop || drag.current) return;
    const s = drop.accepts(e);
    if (!s) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const [w0, h0] = cellsOf(s);
    const w = Math.min(w0, columns),
      h = Math.min(h0, deep ?? h0);
    const cell = dropCell(cellAt(e), w, columns),
      at = { col: cell.col, row: Math.min(cell.row, lastRow(h)) };
    setOver((o) => (o && o.col === at.col && o.row === at.row && o.w === w && o.h === h ? o : { ...at, w, h }));
  };

  /** The grid where it is shown: as it is on a Board, on a page in the middle of the room it is zoomed to fit. CSS zoom,
   *  as the interface scale is: what stands on the page can ask the browser how large it is shown (`currentCSSZoom`). */
  const onPage = (cells: ReactNode) =>
    page ? (
      <div ref={setFit} className="board-fit">
        <div
          className="board-page"
          style={{ width: page.width, height: page.height, zoom: scale, "--page-zoom": scale || 1 } as CSSProperties}
        >
          {cells}
        </div>
      </div>
    ) : (
      cells
    );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the Board's ground drops the decoration picked
    // biome-ignore lint/a11y/useKeyWithClickEvents: the same is Escape-free: picking is a pointer's convenience
    <div
      ref={root}
      className={`board${over ? " drop-over" : ""}${touch ? " pb-board-touch" : ""}`}
      onClick={() => setPicked(null)}
      onDragEnter={drop ? outside : undefined}
      onDragOver={drop ? outside : undefined}
      onDragLeave={
        drop
          ? (e) => {
              if (!root.current?.contains(e.relatedTarget as Node | null)) setOver(null);
            }
          : undefined
      }
      onDrop={
        drop
          ? (e) => {
              if (!over || drag.current) return;
              e.preventDefault();
              drop.onDrop({ col: over.col, row: over.row, tab }, e);
              setOver(null);
            }
          : undefined
      }
    >
      {arrange && !bare && (
        <ArrangeBar
          arranged={arranged}
          tab={tab}
          tabs={tabs}
          canEdit={canEdit}
          custom={custom}
          add={add}
          words={words}
          commit={commit}
          onTab={onTab}
          onAdd={(kind) => {
            commit(addDecoration(arranged, kind, tab));
            setPicked(arranged.decorations.length);
          }}
          onDrop={(t) => {
            if (drag.current?.kind === "instrument") commit(moveToTab(arranged, drag.current.id, t));
            stop();
          }}
          dragging={dragging?.kind === "instrument"}
        />
      )}
      {arrange && !bare && textual(editingDeco) && names.length > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: a strip of value chips, not a form's fieldset
        <div className="board-values" role="group" aria-label="Insert a value">
          <span className="lbl">Value</span>
          {names.map((n) => (
            <button
              key={n}
              type="button"
              className={`chip${n in latest ? "" : " var"}`}
              title={`Put {${n}} in the text at the caret`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertValue(n)}
            >
              {n}
            </button>
          ))}
        </div>
      )}
      {empty && !arrange && !over && <p className="board-empty">{emptyText}</p>}
      {(!empty || arrange || over) &&
        onPage(
          <div
            ref={grid}
            className={`board-grid${arrange ? " arranging" : ""}${bare ? " bare" : ""}`}
            style={
              {
                "--cols": columns,
                "--rows": deep,
                "--row": `${ROW}px`,
                "--gap": `${GAP}px`,
                "--band": bare ? `${BAND / zoom}px` : undefined,
                "--band-out": bare ? `${Math.min(BAND / 2 / zoom, gap / 2)}px` : undefined,
              } as CSSProperties
            }
            onDragOver={(e) => {
              if (!drag.current) return;
              e.preventDefault();
              setTarget(landingAt(e));
            }}
            onDrop={(e) => {
              if (!drag.current) return;
              const at = landingAt(e);
              if (at) moveTo(drag.current, at.col, at.row);
              stop();
            }}
          >
            {((canEdit && (!bare || dragging || spanning)) || over) &&
              Array.from({ length: rows * columns }, (_, i) => (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: a cell of the grid is its place
                  key={i}
                  className="board-slot"
                  style={{ gridColumn: (i % columns) + 1, gridRow: Math.floor(i / columns) + 1 }}
                />
              ))}
            {target && dragged && (
              <div className="board-drop" style={area({ ...target, w: dragged.w, h: dragged.h })} />
            )}
            {over && <div className="board-drop lit" style={area(over)} />}
            {decos.map((raw) => {
              const d = shown(raw);
              const line = d.kind === "hline" || d.kind === "vline";
              const frameKind = d.kind === "console" || d.kind === "station" || d.kind === "controls";
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: a decoration is picked, dragged and keyed in Arrange
                <div
                  key={d.index}
                  style={area(d)}
                  className={`board-deco board-deco-${d.kind}${d.kind === "label" ? ` ${d.style}` : ""}${picked === d.index ? " picked" : ""}${dragging?.kind === "decoration" && dragging.id === d.index ? " dragging" : ""}`}
                  draggable={canEdit && editing !== d.index && !sizing}
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: a decoration takes the focus to move it with the arrow keys
                  tabIndex={canEdit ? 0 : undefined}
                  // a rule: a separator; in Arrange it takes the focus to be moved, and a focusable separator is a
                  // splitter (a value to drag), so there it is a group named for what it is
                  role={line ? (canEdit ? "group" : "separator") : undefined}
                  aria-label={line && canEdit ? (d.kind === "vline" ? "Vertical rule" : "Horizontal rule") : undefined}
                  aria-orientation={line && !canEdit ? (d.kind === "vline" ? "vertical" : "horizontal") : undefined}
                  onClick={
                    canEdit
                      ? (e) => {
                          e.stopPropagation();
                          setPicked(d.index);
                        }
                      : undefined
                  }
                  onDoubleClick={() => canEdit && textual(d) && setEditing(d.index)}
                  onKeyDown={(e) => canEdit && decoKey(e, d)}
                  onDragStart={(e) =>
                    sizing
                      ? e.preventDefault()
                      : startDrag(e, { kind: "decoration", id: d.index, col: d.col, row: d.row })
                  }
                  onDragEnd={stop}
                >
                  {d.kind === "section" && (
                    <span className="board-deco-title">
                      {editing === d.index ? (
                        <EditText
                          value={d.text}
                          label="Section title"
                          inputRef={editor}
                          onDone={(v) => finishText(d, v)}
                        />
                      ) : (
                        <BoardText text={d.text} latest={latest} vars={vars} />
                      )}
                    </span>
                  )}
                  {d.kind === "label" &&
                    (editing === d.index ? (
                      <EditText value={d.text} label="Label text" inputRef={editor} onDone={(v) => finishText(d, v)} />
                    ) : (
                      <span>
                        <BoardText text={d.text} latest={latest} vars={vars} />
                      </span>
                    ))}
                  {frameKind && <div className="board-deco-frame">{frame?.(d)}</div>}
                  {canEdit && picked === d.index && (
                    <>
                      {/* biome-ignore lint/a11y/useKeyWithClickEvents: only keeps a click on its keys from unpicking */}
                      <span className="board-deco-tools" onClick={(e) => e.stopPropagation()}>
                        {d.kind === "label" && (
                          <Segmented
                            size="sm"
                            label="Label style"
                            value={d.style}
                            onChange={(s) => commit(editDecoration(arranged, d.index, { style: s }))}
                            options={[
                              { value: "heading", label: "Heading" },
                              { value: "note", label: "Note" },
                            ]}
                          />
                        )}
                        <RemoveKey
                          label="Remove (Delete)"
                          onClick={() => {
                            commit(removeDecoration(arranged, d.index));
                            setPicked(null);
                          }}
                        />
                      </span>
                      <Grip
                        className={`board-deco-grip${line ? ` grip-${d.kind}` : ""}`}
                        title={line ? "Drag to change its length" : "Drag to resize"}
                        onPoint={(e) => sizePoint(e, d)}
                        live={() => !!sizingNow.current}
                        onDone={() => {
                          const last = sizingNow.current;
                          if (last) commit(resizeDecoration(arranged, d.index, last.w, last.h));
                          sizingNow.current = null;
                          setSizing(null);
                        }}
                      />
                    </>
                  )}
                </div>
              );
            })}
            {placed.map((raw) => {
              const p =
                spanning?.block === raw.block
                  ? { ...raw, w: spanning.w, h: spanning.h, size: sizeOfSpan(spanning.w, spanning.h) }
                  : raw;
              const c = cards[p.block];
              const name = c.name ?? p.block;
              const own = tools?.(p, c);
              const x = removable && (
                <RemoveKey label={`Remove ${name} (Delete)`} title="Remove (Delete)" onClick={() => remove(p.block)} />
              );
              const spanned = p.span || spanning?.block === p.block;
              const live = bare && !!c.live;
              const drags = { kind: "instrument" as const, id: p.block, col: p.col, row: p.row };
              return (
                // biome-ignore lint/a11y/noStaticElementInteractions: a card is dragged and keyed in Arrange, removed by Delete
                <div
                  key={p.block}
                  data-card={p.block}
                  data-glide={p.block}
                  ref={live ? still : undefined}
                  style={area(p)}
                  className={`board-cell size-${p.size}${live ? " live" : ""}${dragging?.kind === "instrument" && dragging.id === p.block ? " dragging" : ""}${spanning?.block === p.block ? " spanning" : ""}${leaving.has(p.block) ? " leaving" : ""}${landing === p.block ? " landing" : ""}`}
                  draggable={canEdit && !live && !spanning && !leaving.has(p.block)}
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: a card takes the focus to move it, or to remove it
                  tabIndex={canEdit || removable ? 0 : undefined}
                  aria-label={
                    canEdit
                      ? `${name}: drag ${live ? "its edge " : ""}or use the arrow keys to move it${removable ? ", Delete to remove it" : ""}`
                      : removable
                        ? `${name}: Delete to remove it`
                        : undefined
                  }
                  onKeyDown={(e) => cardKey(e, p)}
                  onAnimationEnd={(e) => {
                    if (e.target === e.currentTarget && landing === p.block) setLanding(null);
                  }}
                  onDragStart={live ? undefined : (e) => (spanning ? e.preventDefault() : startDrag(e, drags))}
                  onDragEnd={stop}
                  onPointerDownCapture={live && canEdit ? (e) => hold(e, p) : undefined}
                >
                  {live ? (
                    // a press inside takes the focus, so the arrow keys are the inside's and don't move the card
                    <div className="board-cell-inside" tabIndex={-1}>
                      {face(p, c)}
                    </div>
                  ) : (
                    face(p, c)
                  )}
                  {live && canEdit && (
                    <>
                      {/* biome-ignore lint/a11y/noStaticElementInteractions: a pointer's edge; the arrows are the keyboard's */}
                      <span
                        className="board-cell-band"
                        aria-hidden="true"
                        draggable={!spanning && !leaving.has(p.block)}
                        onDragStart={(e) => {
                          if (touched.current) return e.preventDefault(); // the held finger drags it
                          const card = e.currentTarget.parentElement!,
                            r = card.getBoundingClientRect();
                          e.dataTransfer.setDragImage(card, e.clientX - r.left, e.clientY - r.top);
                          startDrag(e, drags);
                        }}
                      />
                      <span className="board-cell-edge" aria-hidden="true" />
                    </>
                  )}
                  {(!canEdit || bare) && (own || x) && (
                    // biome-ignore lint/a11y/useKeyWithClickEvents: only keeps a click on its keys from reaching the card
                    <span className="board-cell-keys" ref={keysRoom} onClick={(e) => e.stopPropagation()}>
                      {own}
                      {x}
                    </span>
                  )}
                  {canEdit && !bare && (
                    // biome-ignore lint/a11y/useKeyWithClickEvents: only keeps a click on its keys from reaching the card
                    <span className="board-cell-tools" ref={toolsRoom} onClick={(e) => e.stopPropagation()}>
                      <Segmented<Size | "custom">
                        size="sm"
                        label={`Size of ${name}`}
                        value={spanned ? "custom" : p.size}
                        onChange={(s) => s !== "custom" && commit(resizeInstrument(arranged, p.block, s))}
                        options={[
                          ...SIZES.map((s) => ({
                            value: s,
                            label: SIZE_LABEL[s],
                            hint: `${CELLS[s][0]} × ${CELLS[s][1]} cells`,
                          })),
                          ...(spanned
                            ? [
                                {
                                  value: "custom" as const,
                                  label: `${p.w}×${p.h}`,
                                  hint: "Its own size: drag the corner, or pick a size",
                                },
                              ]
                            : []),
                        ]}
                      />
                      {x}
                    </span>
                  )}
                  {canEdit && c.resizable && (
                    <Grip
                      className="board-cell-grip"
                      title={`Drag to resize (up to ${columns} × ${deep ?? columns} cells)`}
                      onPoint={(e) => spanPoint(e, raw)}
                      live={() => !!spanningNow.current}
                      onDone={() => {
                        const last = spanningNow.current;
                        if (last) commit(spanInstrument(arranged, raw.block, last.w, last.h));
                        spanningNow.current = null;
                        setSpanning(null);
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>,
        )}
    </div>
  );
}

/** A corner to drag: pointer captured from press to release, the pointer's cell given on each move. */
function Grip({
  className,
  title,
  onPoint,
  live,
  onDone,
}: {
  className: string;
  title: string;
  onPoint: (e: PointerEvent) => void;
  live: () => boolean;
  onDone: () => void;
}) {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a pointer's corner; the sizes are the keyboard's way
    // biome-ignore lint/a11y/useKeyWithClickEvents: only keeps a click from reaching the card
    <span
      className={className}
      title={title}
      draggable={false}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        onPoint(e);
      }}
      onPointerMove={(e) => live() && e.buttons && onPoint(e)}
      onPointerUp={(e) => {
        onDone();
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
    />
  );
}

/** Arrange's bar over the grid: what to do, what to add, the open tab's name and the layout's reset. */
function ArrangeBar({
  arranged,
  tab,
  tabs,
  canEdit,
  custom,
  add,
  words,
  commit,
  onTab,
  onAdd,
  onDrop,
  dragging,
}: {
  arranged: Arranged;
  tab: string;
  tabs: string[];
  canEdit: boolean;
  custom: boolean;
  add: DecoKind[];
  words: BoardWords;
  commit: (l: BoardLayout | undefined) => void;
  onTab: (t: string) => void;
  onAdd: (k: DecoKind) => void;
  onDrop: (tab: string) => void;
  dragging: boolean;
}) {
  const [name, setName] = useState(tab);
  useLayoutEffect(() => setName(tab), [tab]);
  const rename = () => {
    const v = name.trim();
    if (!v || v === tab || tabs.includes(v)) return setName(tab);
    commit(renameTab(arranged, tab, v));
    onTab(v);
  };
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: only keeps a click on the bar from unpicking a decoration
    <div className="board-arrange" onClick={(e) => e.stopPropagation()}>
      {/* a name of its own: an app's `.hint` draws a line over it (Julix's console) */}
      <span className="board-arrange-hint">{arranged.narrowed ? words.narrowed : words.hint}</span>
      {add.length > 0 && (
        // biome-ignore lint/a11y/useSemanticElements: a strip of keys
        <span className="group" role="group" aria-label="Add">
          {add.map((kind) => (
            <Key key={kind} size="sm" kind="quiet" disabled={!canEdit} title={ADD[kind][1]} onClick={() => onAdd(kind)}>
              {ADD[kind][0]}
            </Key>
          ))}
        </span>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: a strip of keys */}
      <span className="group" role="group" aria-label="Tabs">
        {tabs.length > 0 && (
          <>
            <input
              className="well board-tab-name"
              aria-label="This tab's name"
              value={name}
              disabled={!canEdit}
              onChange={(e) => setName(e.target.value)}
              onBlur={rename}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (composing(e)) return;
                if (e.key === "Enter") rename();
                if (e.key === "Escape") setName(tab);
              }}
            />
            {dragging &&
              tabs
                .filter((t) => t !== tab)
                .map((t) => (
                  <span
                    key={t}
                    className="board-tab-drop"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      onDrop(t);
                    }}
                  >
                    to {t}
                  </span>
                ))}
            {tabIsEmpty(arranged, tab) && (
              <Key
                size="sm"
                kind="quiet"
                disabled={!canEdit}
                title="Remove this empty tab"
                onClick={() => commit(removeTab(arranged, tab))}
              >
                Remove tab
              </Key>
            )}
          </>
        )}
        <Key
          size="sm"
          kind="quiet"
          icon="add"
          disabled={!canEdit}
          title="Another page of the Board"
          onClick={() => {
            const next = freshTabName(tabs.length ? tabs : ["Main"]);
            commit(addTab(arranged, next));
            onTab(next);
          }}
        >
          Tab
        </Key>
      </span>
      <Key
        size="sm"
        kind="quiet"
        disabled={!custom}
        title={custom ? words.reset : words.given}
        onClick={() => commit(undefined)}
      >
        Reset layout
      </Key>
    </div>
  );
}

/** Arrange, or Done: the key in a Board panel's head. */
export function ArrangeKey({ on, onClick, title }: { on: boolean; onClick: () => void; title?: string }) {
  return (
    <Key
      size="sm"
      kind="quiet"
      aria-pressed={on}
      title={on ? "Done arranging" : (title ?? "Move, size and remove the cards; add decorations and tabs")}
      onClick={onClick}
    >
      {on ? "Done" : "Arrange"}
    </Key>
  );
}

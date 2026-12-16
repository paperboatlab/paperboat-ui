// A list of any items, over the kit's item rows (`.item-list`, `.item-row`, `.item-mark`): a picture, a name with
// what it is under it, keys and controls. The app gives the items and says which are chosen; the list does the
// choosing (click, Ctrl or ⌘, Shift, the arrows, Home, End, Space) and, given `onMove`, the dragging into another
// order (mouse, pen or touch; Alt ↑ ↓ from the keyboard). An item can hold a field under its row, or other items
// folded in it, and can wait (a dashed outline). The rules are itemListModel.ts, the drag itemDrag.ts, every size and
// look ui.css's item rows and tokens.css's --item-*.
//
// For a screen reader it is a listbox of options while its rows hold nothing to press; a listbox can't hold controls
// (an option's children read as plain text), so with keys, controls or a field it is a grid of rows, and with folded
// items a treegrid. One Tab stop: the row the focus is on, then that row's controls (→ reaches them, ← comes back).
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKey,
  type ReactNode,
} from "react";
import { Icon } from "../icons/Icon.tsx";
import { pressRow } from "./itemDrag.ts";
import {
  firstLetters,
  itemIds,
  moveItems,
  moves,
  pressItem,
  shownItems,
  stepTo,
  type ItemPress,
} from "./itemListModel.ts";

export type ListItem = {
  /** Its own among all the list's items, the folded ones too. */
  id: string;
  /** Its picture: any drawing (an inline `<svg>` or an `<img>`, fitted to the tile; an `<Icon>`), or a text, of which
   *  the first two letters show. */
  mark: ReactNode;
  /** The picture is its own tile (a round number marker): none is drawn round it. */
  bare?: boolean;
  name: string;
  /** What it is, under its name. */
  sub?: ReactNode;
  /** Keys that show under the pointer, with keyboard focus, and on a single chosen row. */
  keys?: ReactNode;
  /** Controls that always show, at the row's end. */
  end?: ReactNode;
  /** Under the row: a field, or why it waits (`<p>` for words, a `<div>` of keys). */
  body?: ReactNode;
  /** It has no place yet: dashed. */
  waiting?: boolean;
  /** A class on its row, for the app to find it by (the list's looks need none). */
  className?: string;
  /** Items folded in it. A row that holds some is their heading: a press opens and closes it, and it isn't chosen. */
  items?: ListItem[];
  /** Whether they show; left out, the list keeps it. */
  open?: boolean;
  onOpen?: (open: boolean) => void;
};

export type ItemListProps = {
  /** The list's name, for a screen reader. */
  label: string;
  items: ListItem[];
  /** The chosen items' ids. */
  chosen: string[];
  /** The ids now chosen, in the list's order, and the one just pressed. */
  onChoose: (ids: string[], at: string) => void;
  /** Dragged, or Alt ↑ ↓: these of the list's own items go before the one now at index `to` (`moveItems` does it).
   *  Left out, the order is fixed. */
  onMove?: (ids: string[], to: number) => void;
  /** One chosen at most. */
  single?: boolean;
  /** No padding round the rows, in a place that pads its own. */
  flush?: boolean;
};

/** What in a row is pressed for itself, and neither chooses nor drags the row. */
const CONTROL =
  "a[href], button, input, select, textarea, label, [contenteditable], [tabindex], [role=button], [role=menu], .well, .menu";
const TABBABLE = "a[href], button, input, select, textarea, [tabindex], [contenteditable]";
/** The pointer or key is the row's own: not a control's in it, nor a menu's that floats out of it. */
const own = (target: EventTarget, row: Element) =>
  target instanceof Element && row.contains(target) && target.closest(CONTROL) === row;
const rowsOf = (list: Element) => [...list.querySelectorAll<HTMLElement>(":scope > [data-item]")];
/** The list's own row `node` is in (not a row of a list inside one). */
const rowOf = (list: Element | null, node: Node | null) =>
  list && node ? rowsOf(list).find((r) => r.contains(node)) : undefined;
/** The focus moved by a key: its ring shows, though a Ctrl press (or a mouse before it) wouldn't have shown one. */
const toByKey = (el: HTMLElement | undefined) => el?.focus({ focusVisible: true } as FocusOptions);
const shown = (v: ReactNode) => v !== undefined && v !== null && v !== false && v !== "";

export function ItemList({ label, items, chosen, onChoose, onMove, single = false, flush }: ItemListProps) {
  const box = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const isOpen = (i: ListItem) => i.open ?? opened.has(i.id);
  const rows = shownItems(items, isOpen);
  const folds = items.some((i) => i.items);
  const holds = rows.some(({ item: i }) => shown(i.keys) || shown(i.end) || shown(i.body));
  const role = folds ? "treegrid" : holds ? "grid" : "listbox";
  const cell = role === "listbox" ? undefined : "gridcell";
  const picked = new Set(chosen);
  const choosable = rows.filter((r) => !r.item.items).map((r) => r.item.id);
  const anchor = useRef<string | undefined>(undefined);
  // the one row Tab reaches: where the focus is, else the first chosen, else the first
  const [cursor, setCursor] = useState<string | null>(null);
  const current = (rows.find((r) => r.item.id === cursor) ?? rows.find((r) => picked.has(r.item.id)) ?? rows[0])?.item
    .id;
  const [said, setSaid] = useState("");
  const pressed = useRef<() => void>(undefined); // gives up the press or drag in hand
  const dragged = useRef(false); // the pointer dragged: the click that follows chooses nothing
  // where a move takes the focus, once the app has drawn it (ids that are places don't say), and whether keys moved it
  const aim = useRef<{ at: number; name: string; byKey: boolean } | null>(null);
  const parents = useRef(new Map<string, string>()); // each folded row's heading, as last drawn

  // the row the focus is in now, before this render moves or takes away rows
  const heldRow = typeof document === "undefined" ? undefined : rowOf(box.current, document.activeElement);
  const held = heldRow ? { id: heldRow.dataset.item!, at: rowsOf(box.current!).indexOf(heldRow) } : null;

  useLayoutEffect(() => {
    const list = box.current;
    if (!list) return;
    const els = rowsOf(list);
    // a row that moved (a move) or went (deleted, its fold closed) keeps the focus near where it was
    if (held) {
      const moved = aim.current && rows[aim.current.at]?.item.name === aim.current.name ? aim.current : null;
      const now = document.activeElement;
      if (moved) {
        aim.current = null;
        const row = els[moved.at];
        // a row that kept the focus is focused anew, or its ring stays as it was; a control in it keeps the focus
        if (now === row) row.blur();
        if (now === row || rowOf(list, now) !== row) row.focus({ focusVisible: moved.byKey } as FocusOptions);
      } else if (!now || now === document.body) {
        const same = els.findIndex((e) => e.dataset.item === held.id);
        const parent = els.findIndex((e) => e.dataset.item === parents.current.get(held.id));
        els[same >= 0 ? same : parent >= 0 ? parent : Math.min(held.at, els.length - 1)]?.focus();
      }
    }
    parents.current = new Map(rows.flatMap((r) => (r.parent === undefined ? [] : [[r.item.id, r.parent]])));
    // one Tab stop: only the current row's controls are in the Tab order
    for (const row of els) {
      const mine = row.dataset.item === current;
      for (const c of row.querySelectorAll<HTMLElement>(TABBABLE)) {
        const was = c.dataset.pbTab;
        if (mine && was !== undefined) {
          if (was === "") c.removeAttribute("tabindex");
          else c.setAttribute("tabindex", was);
          delete c.dataset.pbTab;
        } else if (!mine && was === undefined) {
          c.dataset.pbTab = c.getAttribute("tabindex") ?? "";
          c.setAttribute("tabindex", "-1");
        }
      }
    }
  });

  // rows that came, went or changed places under a drag: give it up, its measures are of the rows that were
  const order = rows.map((r) => r.item.id).join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `order` is the trigger
  useEffect(() => () => pressed.current?.(), [order]);
  // a finger or a pen that drags must not scroll the list; the listener is here from the start, or it is too late
  useEffect(() => {
    const list = box.current;
    if (!list) return;
    const hold = (e: TouchEvent) => {
      if (list.hasAttribute("data-moving") || list.hasAttribute("data-pen")) e.preventDefault();
    };
    list.addEventListener("touchmove", hold, { passive: false });
    return () => list.removeEventListener("touchmove", hold);
  }, []);

  const choose = (id: string, how: ItemPress, from = anchor.current) => {
    const next = pressItem({ shown: choosable, all: itemIds(items), chosen, anchor: from, id, how, single });
    anchor.current = next.anchor;
    onChoose(next.chosen, id);
  };
  const setOpen = (item: ListItem, open: boolean) => {
    setOpened((o) => {
      const next = new Set(o);
      if (open) next.add(item.id);
      else next.delete(item.id);
      return next;
    });
    item.onOpen?.(open);
  };
  /** The items a drag or Alt ↑ ↓ of this one takes: it, or every chosen one of the list's own with it. */
  const taken = (id: string) => (picked.has(id) ? items.filter((i) => picked.has(i.id)).map((i) => i.id) : [id]);
  const move = (ids: string[], to: number, byKey: boolean, stay?: string) => {
    const was = items.map((i) => i.id);
    if (!onMove || !moves(was, ids, to)) return;
    const next = moveItems(items, ids, to);
    if (stay !== undefined) {
      const after = shownItems(next, isOpen);
      const at = after.findIndex((r) => r.item.id === stay);
      aim.current = { at, name: after[at].item.name, byKey };
    }
    const first = next.findIndex((i) => ids.includes(i.id));
    const what = ids.length === 1 ? next[first].name : `${ids.length} items`;
    setSaid(`${what} moved to ${first + 1} of ${next.length}`);
    onMove(ids, to);
  };
  // the drag in hand calls back after later renders: through here, so it moves the list as it is then
  const latest = useRef({ move, taken });
  latest.current = { move, taken };

  const onKey = (e: ReactKey<HTMLDivElement>, at: number) => {
    const row = e.currentTarget;
    const { item, level, parent } = rows[at];
    const list = box.current!;
    const done = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    const target = e.target as HTMLElement;
    aim.current = null;
    if (target !== row) {
      // ← → among a row's keys; in a field or a list of choices the arrows are its own
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (!row.contains(target) || target.closest("input, textarea, select, [contenteditable], [role=menu]")) return;
      const controls = [...row.querySelectorAll<HTMLElement>(TABBABLE)].filter((c) => !c.matches(":disabled"));
      const next = controls.indexOf(target) + (e.key === "ArrowRight" ? 1 : -1);
      done();
      toByKey(next < 0 ? row : controls[next]);
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const step = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: rows.length - 1 }[e.key];
    if (step !== undefined) {
      if (e.altKey) {
        if (!onMove || level > 1 || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
        done();
        const ids = taken(item.id);
        const was = items.map((i) => i.id);
        move(ids, stepTo(was, ids, e.key === "ArrowUp" ? -1 : 1), true, item.id);
        return;
      }
      done();
      const to = rows[step];
      if (!to) return;
      toByKey(rowsOf(list)[step]);
      if (mod && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) return; // only the focus moves
      if (to.item.items) return;
      // a Shift run with nothing chosen yet starts on the row it leaves
      const from = e.shiftKey && (!chosen.length || !choosable.includes(anchor.current ?? "")) ? item.id : undefined;
      choose(to.item.id, e.shiftKey ? "range" : "one", from);
    } else if (e.altKey) {
      return;
    } else if (e.key === " " || e.key === "Enter") {
      done();
      if (item.items) setOpen(item, !isOpen(item));
      else choose(item.id, e.key === " " && !single ? "toggle" : "one");
    } else if (mod && !e.shiftKey && e.key.toLowerCase() === "a" && !single) {
      done();
      onChoose(itemIds(items), item.id);
    } else if (mod) {
      return;
    } else if (e.key === "ArrowRight") {
      done();
      if (item.items && !isOpen(item)) setOpen(item, true);
      else if (item.items) toByKey(rowsOf(list)[at + 1]);
      else toByKey([...row.querySelectorAll<HTMLElement>(TABBABLE)].find((c) => !c.matches(":disabled")));
    } else if (e.key === "ArrowLeft") {
      done();
      if (item.items && isOpen(item)) setOpen(item, false);
      else if (parent !== undefined) toByKey(rowsOf(list)[rows.findIndex((r) => r.item.id === parent)]);
    }
  };

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: its role is one of listbox, grid and treegrid */}
      <div
        ref={box}
        className={`item-list pb-items${flush ? " flush" : ""}`}
        role={role}
        aria-label={label}
        aria-multiselectable={!single}
        aria-rowcount={role === "grid" ? rows.length : undefined}
        onFocus={(e) => {
          const row = rowOf(box.current, e.target);
          if (row) setCursor(row.dataset.item!);
        }}
        onBlur={(e) => {
          if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setCursor(null);
        }}
        onDragStart={onMove ? (e) => e.preventDefault() : undefined}
      >
        {rows.map((r, at) => {
          const { item, level, top } = r;
          const chosenOne = picked.has(item.id);
          const movable = !!onMove && level === 1;
          return (
            // biome-ignore lint/a11y/useAriaPropsSupportedByRole: an option or a row, as `role` says
            <div
              key={item.id}
              className={`item-row${item.waiting ? " pb-items-waiting" : ""}${chosenOne && chosen.length === 1 ? " pb-items-lone" : ""}${movable ? " pb-items-movable" : ""}${item.className ? ` ${item.className}` : ""}`}
              style={level > 1 ? ({ "--pb-level": level - 1 } as CSSProperties) : undefined}
              role={role === "listbox" ? "option" : "row"}
              aria-selected={item.items ? undefined : chosenOne}
              aria-expanded={item.items ? isOpen(item) : undefined}
              aria-level={role === "treegrid" ? level : undefined}
              aria-posinset={role === "grid" ? undefined : r.at}
              aria-setsize={role === "grid" ? undefined : r.of}
              aria-rowindex={role === "grid" ? at + 1 : undefined}
              tabIndex={item.id === current ? 0 : -1}
              data-item={item.id}
              data-top={top}
              onPointerDown={(e) => {
                dragged.current = false;
                aim.current = null;
                if (!movable || e.button !== 0 || !own(e.target, e.currentTarget)) return;
                pressed.current?.();
                const list = box.current!;
                pressed.current = pressRow(e.nativeEvent, list, {
                  held: top,
                  lifted: () => {
                    const ids = latest.current.taken(item.id);
                    return items.flatMap((i, n) => (ids.includes(i.id) ? [n] : []));
                  },
                  onStart: () => {
                    dragged.current = true;
                  },
                  onDrop: (to) => {
                    const stay = list.contains(document.activeElement) ? item.id : undefined;
                    latest.current.move(latest.current.taken(item.id), to, false, stay);
                  },
                });
              }}
              onClick={(e) => {
                const after = dragged.current;
                dragged.current = false;
                if (after || !own(e.target, e.currentTarget)) return;
                if (item.items) return setOpen(item, !isOpen(item));
                const mod = e.ctrlKey || e.metaKey;
                choose(item.id, e.shiftKey ? (mod ? "add" : "range") : mod ? "toggle" : "one");
              }}
              onKeyDown={(e) => onKey(e, at)}
            >
              <span className={item.bare ? "pb-items-bare" : "item-mark pb-items-mark"} aria-hidden="true">
                {typeof item.mark === "string" ? firstLetters(item.mark) : item.mark}
              </span>
              <span className="item-row-name" role={cell}>
                <b title={item.name}>{item.name}</b>
                {shown(item.sub) && <small>{item.sub}</small>}
              </span>
              {shown(item.end) && (
                <span className="pb-items-end" role={cell}>
                  {item.end}
                </span>
              )}
              {shown(item.keys) && (
                <span className="pb-items-keys" role={cell}>
                  {item.keys}
                </span>
              )}
              {item.items && <Icon name="chevron-down" className="pb-items-chev" />}
              {shown(item.body) && (
                <div className="pb-items-body" role={cell}>
                  {item.body}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {onMove && (
        <span className="pb-items-said" aria-live="polite">
          {said}
        </span>
      )}
    </>
  );
}

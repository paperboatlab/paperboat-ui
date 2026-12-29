// A window that floats over the app while the person goes on working beside it, the one part for the docs window (F1) and
// an app's own (Simplicial's Tune): moved by its head (a pointer, or the arrow keys on it), sized by its edges, kept
// where it was left. In a window of the app under FLOAT_NARROW px it covers it under its bar and doesn't move. Nothing
// dims and nothing is held: it is not a Dialog. Its geometry is floatingModel.ts's.
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { composing } from "../controls/composing.ts";
import { useHelpId } from "../help/HelpScope.tsx";
import { readStored, writeStored } from "../settings/storage.ts";
import { pageZoom } from "../theme/scale.ts";
import { DialogHead } from "./Dialog.tsx";
import { useFocusReturn } from "./dismiss.tsx";
import {
  EDGES,
  type Edge,
  FLOAT_NARROW,
  FLOAT_SIZES,
  type FloatSizes,
  isRect,
  moveRect,
  placeWindow,
  type Rect,
  resizeRect,
  type View,
} from "./floatingModel.ts";
import { useGivesWay } from "./giveWay.ts";

/** How far an arrow key moves or sizes it. */
const STEP = 24;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

/** The app's window as a floating window sees it, in the page's own pixels. */
export function viewNow(): View {
  const zoom = pageZoom();
  const css = getComputedStyle(document.documentElement);
  const token = (name: string, usual: number) => parseFloat(css.getPropertyValue(name)) || usual;
  return {
    width: window.innerWidth / zoom,
    height: window.innerHeight / zoom,
    top: token("--bar-height", 56),
    gutter: token("--gutter", 14),
  };
}

/** Where a floating window stands, and what moves and sizes it. `name`: where its place is kept (localStorage: one app's
 *  own, as each app has its own port). `open`: the app's window is read again as it opens. */
export function useFloating(name: string, sizes: FloatSizes = FLOAT_SIZES, open = true) {
  const [view, setView] = useState(viewNow);
  useEffect(() => {
    const resized = () => setView(viewNow());
    resized();
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  }, [open]);
  const [kept, setKept] = useState(() => readStored(name, isRect));
  const keptNow = useRef(kept);
  keptNow.current = kept;
  // a place it stands at for now, not the person's: the docs window beside a dialog
  const [beside, setBeside] = useState<Rect>();
  const own = placeWindow(kept, view, sizes);
  const rect = beside ?? own;
  const narrow = view.width < FLOAT_NARROW;
  /** It stands at `next`; `done`, a person left it there: kept, at the size they gave it (beside a dialog, a move keeps
   *  the size it had). */
  const put = (next: Rect, sized: boolean, done: boolean) => {
    if (beside) setBeside(next);
    else setKept(next);
    if (!done) return;
    const left = !beside || sized ? next : { ...own, x: next.x, y: next.y };
    setKept(left);
    writeStored(name, left);
  };

  const drag = useRef<{ x: number; y: number; rect: Rect; edge?: Edge; now?: Rect } | null>(null);
  const [dragging, setDragging] = useState(false);
  const to = ({ x, y }: { x: number; y: number }) => {
    const d = drag.current;
    if (!d) return;
    const zoom = pageZoom(),
      dx = (x - d.x) / zoom,
      dy = (y - d.y) / zoom;
    d.now = d.edge ? resizeRect(d.rect, d.edge, dx, dy, view, sizes) : moveRect(d.rect, dx, dy, view, sizes);
    put(d.now, !!d.edge, false);
  };
  const release = () => {
    if (drag.current?.now) put(drag.current.now, !!drag.current.edge, true);
    drag.current = null;
    setDragging(false);
  };
  /** An arrow key moves it, or sizes it by `edge`. False: not one. */
  const nudge = (key: string, edge?: Edge) => {
    const by = ARROWS[key];
    if (!by || narrow) return false;
    put(edge ? resizeRect(rect, edge, ...by, view, sizes) : moveRect(rect, ...by, view, sizes), !!edge, true);
    return true;
  };
  /** A pointer pressed on what moves it, or on an edge. */
  const press = (e: ReactPointerEvent<HTMLElement>, edge?: Edge) => {
    if (e.button !== 0 || (!edge && (e.target as Element).closest("button")) || narrow) return;
    drag.current = { x: e.clientX, y: e.clientY, rect, edge };
    e.preventDefault(); // no text selected on the way
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const dragged = {
    onPointerMove: (e: ReactPointerEvent) => to({ x: e.clientX, y: e.clientY }),
    onPointerUp: release,
    onPointerCancel: release,
  };
  /** The arrow keys on what moves it, itself. */
  const arrows = (e: ReactKeyboardEvent, edge?: Edge) => {
    if (e.target !== e.currentTarget || !nudge(e.key, edge)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  return { rect, narrow, dragging, press, dragged, nudge, arrows, keptNow, beside, setBeside };
}

/** The window's edges and corners, the one at the bottom right reached by Tab. None where it doesn't move. */
export function FloatingEdges({
  float,
  label,
  className = "",
}: {
  float: ReturnType<typeof useFloating>;
  /** The corner's name. */
  label: string;
  className?: string;
}) {
  if (float.narrow) return null;
  return EDGES.map((edge) =>
    edge === "se" ? (
      <button
        key={edge}
        type="button"
        className={`pb-float-edge se ${className}`}
        aria-label={label}
        onPointerDown={(e) => float.press(e, edge)}
        onKeyDown={(e) => float.arrows(e, edge)}
        {...float.dragged}
      />
    ) : (
      <span
        key={edge}
        aria-hidden="true"
        className={`pb-float-edge ${edge} ${className}`}
        onPointerDown={(e) => float.press(e, edge)}
        {...float.dragged}
      />
    ),
  );
}

/** A floating window of an app's own: a head it is moved by, with × (and Esc from inside it), what it holds, which
 *  scrolls, and its keys at the foot as a Dialog's. Mounted while open: the focus goes to it and back. */
export function FloatingWindow({
  name,
  sizes,
  title,
  tags,
  label,
  help,
  className = "",
  onClose,
  actions,
  windowRef,
  children,
}: {
  /** Where its place is kept: "simplicial.tune". */
  name: string;
  /** Its size before a person gave it one, and the smallest it gets; else the docs window's. */
  sizes?: FloatSizes;
  title: string;
  tags?: (string | false | undefined | null)[];
  /** What a screen reader calls it, when the title isn't enough. */
  label?: string;
  /** Its help id (F1). */
  help?: string;
  className?: string;
  onClose: () => void;
  /** The keys, as a Dialog's: the one that goes on at the right. */
  actions?: ReactNode;
  /** The window's element, for an app that looks where it stands. */
  windowRef?: RefObject<HTMLElement | null>;
  children?: ReactNode;
}) {
  const own = useRef<HTMLElement>(null);
  const box = windowRef ?? own;
  const float = useFloating(name, sizes);
  const scoped = useHelpId();
  useFocusReturn(box);
  useGivesWay(box);
  const close = useRef(onClose);
  close.current = onClose;
  // Esc from inside it closes it, before anything under it
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || composing(e)) return;
      if (!box.current?.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
      close.current();
    };
    window.addEventListener("keydown", onEsc, true);
    return () => window.removeEventListener("keydown", onEsc, true);
  }, [box]);
  const { rect, narrow, dragging } = float;
  const classes = ["pb-float", dragging && "dragging", narrow && "narrow", className];
  return createPortal(
    <section
      ref={box}
      className={classes.filter(Boolean).join(" ")}
      role="dialog"
      aria-label={label ?? title}
      tabIndex={-1}
      // its own keys, and a press on it is none of what is open under it
      data-own-keys
      data-beside
      data-help={help ?? scoped}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the head moves the window, by pointer or arrow keys */}
      <div
        className="pb-float-head"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys move the window from here
        tabIndex={narrow ? undefined : 0}
        title={narrow ? undefined : "Drag or use the arrow keys to move"}
        onPointerDown={(e) => float.press(e)}
        onKeyDown={(e) => float.arrows(e)}
        {...float.dragged}
      >
        <DialogHead title={title} tags={tags} onClose={onClose} />
      </div>
      <div className="pb-float-body">{children}</div>
      {actions && <div className="dialog-actions">{actions}</div>}
      <FloatingEdges float={float} label={`Resize ${title}: arrow keys`} />
    </section>,
    document.body,
  );
}

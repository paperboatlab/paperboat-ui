// The annotate editor (editor.ts is its pure half), moved from Shots' editor into the kit, for a screenshot and for a
// picture alike: the tool strip with Shots' keys and the pen, the image with the kit's marks over it, the crop tool
// (its box, its ratios), and the list of marks (controls/ItemList.tsx): each with a small picture of itself, named by its
// legend or text, chosen one or several, dragged into another order (the list is the order they are drawn in). A mark is
// placed by hand, the same way in both, and Select moves and resizes it: the handles of an area or a stroke, an arrow's
// ends and middle, a text's width. Over a screenshot the tools that take an area also take a part of the app: with Ctrl
// (⌘) held the part under the pointer shows (a dashed ring and its name) and a click puts the mark on it; from the
// keyboard, the arrow keys on the image walk the parts and Enter takes one. A mark whose part is gone (after Retake)
// waits, dashed, where it was. The pen's row sets the next stroke, or the selected one; its colour is the wheel
// (controls/ColorWheel.tsx), with ready colours (penColors.ts). Controlled: the marks come in and every change goes out
// through `onChange`, so the caller keeps undo, Save and Retake.
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { commandKey, describe as describeKeys } from "../commands/commands.ts";
import { ColorKey } from "../controls/ColorWheel.tsx";
import { BLACK, colorTone } from "../controls/colorModel.ts";
import { ItemList, type ListItem } from "../controls/ItemList.tsx";
import { Key } from "../controls/Key.tsx";
import { Segmented } from "../controls/controls.tsx";
import { DialogSide, DialogWork, useDialogFramed } from "../dialogs/windowSlots.tsx";
import { kitToast } from "../feedback/catalogue.ts";
import { Icon } from "../icons/Icon.tsx";
import { Panel } from "../layout/Panel.tsx";
import { describe, type Point, type Rect, type Suggestion } from "./anchor.ts";
import { frameBoxes, type ShotFrame } from "./capture.ts";
import { CropBox, RATIOS, ratioOf, type Ratio } from "./CropBox.tsx";
import { fitRatio, FULL, pixels } from "../media/crop.ts";
import {
  arrowHandles,
  byHand,
  calloutGrip,
  calloutWidth,
  foldRuns,
  handleBoxes,
  hitMark,
  isDrag,
  keepWhereItWas,
  markName,
  markWhere,
  moveMark,
  orderWith,
  partAt,
  PEN_SIZE,
  pictureScale,
  placeMark,
  putOnPart,
  reshapeArrow,
  resizeMark,
  restyle,
  setCrop,
  takesParts,
  TOOLS,
  toolForKey,
  toolHint,
  waitingWhy,
  type Pen,
  type Placing,
  type Tool,
} from "./editor.ts";
import {
  markMetrics,
  MARK_SCALE,
  marksSvg,
  penSelectSvg,
  penThumb,
  penWidth,
  type Mark as KitMark,
} from "./marksModel.ts";
import { readyColors } from "./penColors.ts";
import { PEN_SIZES, type PenSize } from "./scene.ts";
import { arrowGap, cropRect, placeMarks, type Drawn } from "./resolve.ts";
import { partName } from "./screenshotModel.ts";
import type { App, Mark, Scene } from "./scene.ts";

/** A press on the image until it is let go: it draws (`mark` -1), or drags the mark `mark` as it was drawn (`was`):
 *  the whole mark, an arrow's end or middle (`arrow`), or a text's width (`callout`: the box it had). */
type Drag = { path: Point[]; mark: number; was?: Drawn; arrow?: number; callout?: Rect };

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** One of the pen's sizes: a short line in the colour the pen has, as wide as the stroke it draws (annotate.css). */
function PenSizeKey({ size, color, on, onPick }: { size: PenSize; color: string; on: boolean; onPick: () => void }) {
  const name = `${cap(size)} pen`;
  return (
    <button
      type="button"
      className="key sm quiet shot-pen-size"
      data-size={size}
      aria-pressed={on}
      aria-label={name}
      title={name}
      onClick={onPick}
    >
      <svg viewBox="0 0 26 18" aria-hidden="true">
        <path d="M5 12Q9 3 13 9T21 6" data-tone={colorTone(color)} strokeWidth={penWidth(size, 0.8)} />
      </svg>
    </button>
  );
}

/** A mark's picture in the list: the mark itself, small, in the screenshot's accent; a stroke in its own colour. */
function markPicture(m: Mark, drawn: Drawn | undefined, app: App) {
  if (m.kind === "crop") return <Icon name="crop" />;
  if (m.kind === "text") return m.text?.trim() || "T"; // its first letters
  const frame = { className: "pb-marks", "data-app": app, fill: "none", stroke: "var(--accent-text)" } as const;
  if (m.kind === "pen") {
    const t = penThumb(m.points ?? [], m.size);
    const tone = m.color ? colorTone(m.color) : "mid";
    return (
      <svg className="pb-marks" data-app={app} viewBox={t.viewBox} aria-hidden="true">
        <path
          className={`mark-pen ink-${tone}`}
          data-tone={tone}
          d={t.d}
          strokeWidth={t.width}
          vectorEffect="non-scaling-stroke"
          style={m.color ? { stroke: m.color } : undefined}
        />
      </svg>
    );
  }
  if (drawn?.kind === "arrow") {
    const xs = drawn.points.map((p) => p[0]),
      ys = drawn.points.map((p) => p[1]);
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)],
      [w, h] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
    const k = 18 / Math.max(w, h, 1);
    const q = drawn.points.map((p) => [14 + (p[0] - x0 - w / 2) * k, 14 + (p[1] - y0 - h / 2) * k]);
    const [from, to] = [q[q.length - 2], q[q.length - 1]];
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const wing = (by: number) => `${to[0] - 6 * Math.cos(angle + by)},${to[1] - 6 * Math.sin(angle + by)}`;
    return (
      <svg {...frame} viewBox="0 0 28 28" aria-hidden="true">
        <polyline points={q.map((p) => p.join(",")).join(" ")} />
        <polyline points={`${wing(0.5)} ${to.join(",")} ${wing(-0.5)}`} />
      </svg>
    );
  }
  const r = drawn && "rect" in drawn ? drawn.rect : [0, 0, 20, 14];
  const k = 20 / Math.max(r[2], r[3], 1),
    [w, h] = [Math.max(r[2] * k, 8), Math.max(r[3] * k, 8)];
  return (
    <svg {...frame} viewBox="0 0 28 28" aria-hidden="true">
      <rect
        x={14 - w / 2}
        y={14 - h / 2}
        width={w}
        height={h}
        rx="2.5"
        strokeDasharray={m.kind === "focus" ? "3 3" : undefined}
        {...(m.kind === "redact" && { fill: "var(--text-muted)", stroke: "none" })}
      />
    </svg>
  );
}

/** A box of the stage, in image pixels, drawn over the shot at its scale. */
function Over({ r, at, className }: { r: Rect; at: (r: Rect) => Rect; className: string }) {
  const [x, y, w, h] = at(r);
  return <div className={className} style={{ left: x, top: y, width: w, height: h }} />;
}

/** The bounds of a mark as drawn, for its dashed stand-in while it waits. */
export function drawnBounds(d: Drawn, size: [number, number]): Rect {
  switch (d.kind) {
    case "number":
    case "letter":
    case "text":
      return [d.at[0] - 14, d.at[1] - 14, 28, 28];
    case "box":
    case "redact":
    case "crop":
      return d.rect;
    case "focus": {
      const xs = d.regions.flatMap((r) => [r[0], r[0] + r[2]]),
        ys = d.regions.flatMap((r) => [r[1], r[1] + r[3]]);
      return d.regions.length
        ? [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
        : [0, 0, size[0], size[1]];
    }
    case "arrow":
    case "pen": {
      const xs = d.points.map((p) => p[0]),
        ys = d.points.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    }
  }
}

/** The marks' side: a row with its picture, name and place, and a legend's field. */
const MARKS = 260;

export function AnnotateEditor({
  app,
  picture = false,
  size,
  frame,
  marks,
  last = [],
  onChange,
  onUndo,
  canUndo,
  onRotate,
  note,
  below,
}: {
  app: App;
  /** A picture and not a screenshot: no window behind its strokes, and marks as large as it needs. */
  picture?: boolean;
  /** The image's size, in CSS pixels (a picture's own pixels). */
  size: [number, number];
  /** The theme shown: its image, the boxes of its parts and the parts it offers (none, for a picture). */
  frame: ShotFrame;
  marks: Mark[];
  /** Each mark as it was last drawn: where a mark whose part is gone waits. */
  last?: (Drawn | undefined)[];
  onChange: (marks: Mark[]) => void;
  onUndo: () => void;
  canUndo: boolean;
  /** Turns the image a quarter (its marks turn with it; the caller owns the picture). Given: the rotate keys show. */
  onRotate?: (by: 90 | -90) => void;
  /** A short fact at the end of the tool's options: the size a save writes. */
  note?: ReactNode;
  /** What the caller says under the picture: why a save didn't work. */
  below?: ReactNode;
}) {
  const [tool, setTool] = useState<Tool>("select");
  // the chosen marks, the one pressed last at the end: the canvas and the pen's row are about that one
  const [picked, setPicked] = useState<number[]>([]);
  const sel = picked.at(-1) ?? -1;
  const setSel = (i: number) => setPicked(i < 0 ? [] : [i]);
  const [rehome, setRehome] = useState(-1);
  /** The part under the pointer, whether the key that takes it is held, and the part the arrow keys are on (-1 none). */
  const [over, setOver] = useState<Suggestion | null>(null);
  const [held, setHeld] = useState(false);
  const [step, setStep] = useState(-1);
  /** The gesture in hand: the pointer's own points from the press (a ref, not state: a quick drag can end before the
   *  render that would show its last moves). */
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState(false);
  /** The marks as the drag in hand would leave them, shown until the pointer is let go. */
  const [live, setLive] = useState<Mark[] | null>(null);
  const ready = useMemo(() => readyColors(app, frame.theme), [app, frame.theme]);
  /** The pen for the next stroke: the app's accent to start with. */
  const [pen, setPen] = useState<Pen>(() => ({ color: ready[0]?.color ?? BLACK, size: PEN_SIZE }));
  /** The colour panel is open: Esc is its own, and no tool key is the window's. */
  const panel = useRef(false);
  const [ratio, setRatio] = useState<Ratio>("free");
  const [hint, setHint] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLDivElement>(null);
  const brush = useRef<SVGCircleElement>(null);
  const [room, setRoom] = useState<[number, number]>([960, 600]);

  const shown = live ?? marks;
  const boxes = useMemo(() => frameBoxes(frame), [frame]);
  const scene = useMemo(
    () => ({ version: 1, app, name: "shot", size, themes: [frame.theme], out: ".", steps: [], marks: shown }) as Scene,
    [app, size, frame.theme, shown],
  );
  const placed = useMemo(() => placeMarks(scene, boxes, arrowGap()), [scene, boxes]);
  const drawn = useMemo(() => placed.flatMap((p) => (p.drawn ? [p.drawn] : [])), [placed]);
  const crop = cropRect(drawn, size);
  // the crop tool shows the whole image with its box; the others, the image as cut
  const view: Rect = tool === "crop" ? [0, 0, size[0], size[1]] : crop;
  const scale = Math.min(room[0] / view[2], room[1] / view[3], 1);
  const ms = picture ? pictureScale(size) : MARK_SCALE;
  const at = (r: Rect): Rect => [(r[0] - view[0]) * scale, (r[1] - view[1]) * scale, r[2] * scale, r[3] * scale];
  const selected = picked.length === 1 ? marks[sel] : undefined;
  /** The one mark Select has in hand, as it is drawn: what carries the handles. */
  const lone = tool === "select" && rehome < 0 && picked.length === 1 ? placed[sel]?.drawn : undefined;
  /** Whether a click can take a part of the app, and the part that would be taken, shown with its ring and name. */
  const taking = rehome >= 0 || (takesParts(tool) && frame.parts.length > 0);
  const part = !taking ? null : step >= 0 ? (frame.parts[step] ?? null) : held || rehome >= 0 ? over : null;

  // the key shows the part under the pointer as soon as it goes down, and hides it as soon as it is let go. Heard as the
  // event bubbles: a render between two listeners of one event's way down would replace the tool keys' one, and lose Ctrl Z
  useEffect(() => {
    const key = (e: KeyboardEvent) => setHeld(commandKey(e));
    const gone = () => setHeld(false);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", gone);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", gone);
    };
  }, []);
  useEffect(() => {
    setOver(null);
    setStep(-1);
  }, [frame]);
  useEffect(() => {
    if (rehome >= 0) image.current?.focus();
  }, [rehome]);

  useEffect(() => {
    // a mark undone or deleted out from under the selection
    if (picked.some((i) => i >= marks.length)) setPicked(picked.filter((i) => i < marks.length));
  }, [picked, marks.length]);

  // measured before the first paint: the picture is never shown, and clicked, at another size first
  const framed = useDialogFramed();
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const fit = () => setRoom([Math.max(200, el.clientWidth - 32), Math.max(150, el.clientHeight - 32)]);
    if (el.clientWidth) fit(); // no layout (jsdom): the room it starts with
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [framed]);

  const pick = (t: Tool) => {
    setTool(t);
    if (t === "pen") setSel(-1); // the pen's row is for the next stroke, not for a stroke picked before
    setRehome(-1);
    setStep(-1);
    setHint(toolHint(t));
  };

  // the tool keys (V F N L A B T R C P), Delete, Ctrl Z and Esc, while the focus is in the window but not in a field
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const own = stage.current?.closest(".dialog");
      if (!own || !(t === document.body || own.contains(t))) return; // the window's keys, not another dialog's
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (panel.current) return; // the colour panel's Esc closes it and nothing else; its keys are its own
      if (commandKey(e) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        onUndo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape" && (tool !== "select" || rehome >= 0)) {
        e.preventDefault();
        e.stopPropagation(); // the tool goes back to Select; a second Esc closes the window
        pick("select");
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && picked.length) {
        e.preventDefault();
        drop(picked);
        return;
      }
      const k = toolForKey(e.key);
      if (k && e.key.length === 1) {
        e.preventDefault();
        pick(k);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const toImage = (e: { clientX: number; clientY: number }): Point => {
    const r = stage.current?.querySelector(".shot-image")?.getBoundingClientRect();
    if (!r) return [0, 0];
    return [Math.round(view[0] + (e.clientX - r.left) / scale), Math.round(view[1] + (e.clientY - r.top) / scale)];
  };
  /** Where the browser laid a text mark's callout, in the image's pixels. */
  const textBox = (i: number): Rect | null => {
    const root = stage.current?.querySelector(".shot-image");
    const k = placed.slice(0, i + 1).filter((p) => p.drawn?.kind === "text").length - 1;
    const r = root?.querySelectorAll(".mark-callout")[k]?.getBoundingClientRect();
    const o = root?.getBoundingClientRect();
    return r && o
      ? [view[0] + (r.left - o.left) / scale, view[1] + (r.top - o.top) / scale, r.width / scale, r.height / scale]
      : null;
  };
  const gesture = { pen, px: 1 / scale, size };

  const made = (r: Placing) => {
    if (r.note) setHint(r.note);
    if (r.marks.length !== marks.length || r.marks.some((m, i) => m !== marks[i])) onChange(r.marks);
    setSel(r.select);
  };
  const putOn = (to: Suggestion) => {
    onChange(marks.map((m, i) => (i === rehome ? putOnPart(m, to) : m)));
    setSel(rehome);
    pick("select");
  };
  /** The marks as the drag `d` leaves them with the pointer at `p`. */
  const dragTo = (d: Drag, p: Point, snap: boolean) =>
    marks.map((m, i) => {
      if (i !== d.mark || !d.was) return m;
      if (d.arrow !== undefined) return reshapeArrow(m, d.was, d.arrow, p, 6 / scale, snap);
      if (d.callout && d.was.kind === "text")
        return { ...m, width: calloutWidth(d.callout, d.was.side, p, 3 * markMetrics(ms).size) };
      return moveMark(byHand(m, d.was), p[0] - d.path[0][0], p[1] - d.path[0][1]);
    });

  const start = (e: ReactPointerEvent, d: Drag) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = d;
    setDragging(true);
  };
  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const p = toImage(e);
    setStep(-1);
    if (tool !== "select" || rehome >= 0) return start(e, { path: [p], mark: -1 });
    // the handles of the mark in hand come before any mark under them
    const near = (q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 9 / scale;
    if (lone?.kind === "arrow") {
      const k = arrowHandles(lone.points).findIndex((q) => q && near(q));
      if (k >= 0) return start(e, { path: [p], mark: sel, was: lone, arrow: k });
    }
    if (lone?.kind === "text" && callout && near(calloutGrip(callout, lone.side)))
      return start(e, { path: [p], mark: sel, was: lone, callout });
    const i = hitMark(
      placed.map((x) => x.drawn),
      p,
      6 / scale,
      ms,
      textBox,
    );
    setSel(i);
    if (i >= 0) start(e, { path: [p], mark: i, was: placed[i].drawn });
  };
  const move = (e: ReactPointerEvent) => {
    const p = toImage(e);
    const b = brush.current;
    if (b) {
      const r = e.currentTarget.getBoundingClientRect();
      b.setAttribute("cx", String(e.clientX - r.left));
      b.setAttribute("cy", String(e.clientY - r.top));
      b.style.display = "block";
    }
    setOver(partAt(frame.parts, p));
    setHeld(commandKey(e));
    setStep(-1);
    const d = drag.current;
    if (!d) return;
    d.path.push(p);
    if (!isDrag(d.path) && tool !== "pen") return;
    if (d.mark >= 0) setLive(dragTo(d, p, e.shiftKey));
    else if (rehome < 0) setLive(placeMark(marks, tool, d.path, { ...gesture, snap: e.shiftKey }).marks);
  };
  const leave = () => {
    setOver(null);
    if (brush.current) brush.current.style.display = "none";
  };
  const cancel = () => {
    drag.current = null;
    setDragging(false);
    setLive(null);
  };
  const up = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    // the gesture as the pointer made it, read from its own points: not from state, which a quick flick can outrun
    const all = [...d.path, toImage(e)];
    cancel();
    if (d.mark >= 0) {
      if (isDrag(all)) onChange(dragTo(d, all[all.length - 1], e.shiftKey));
      return;
    }
    const under = partAt(frame.parts, all[0]);
    if (rehome >= 0) return under ? putOn(under) : setHint("Click a part to put the mark on it");
    const taken = takesParts(tool) && commandKey(e) ? under : null;
    made(placeMark(marks, tool, all, { ...gesture, part: taken, snap: e.shiftKey }));
  };
  /** The keyboard's way to a part: the arrow keys (Home, End) walk them on the image, Enter or Space takes one. */
  const walk = (e: ReactKeyboardEvent) => {
    const n = frame.parts.length;
    if (!taking || !n || e.ctrlKey || e.metaKey || e.altKey) return;
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const takes = e.key === "Enter" || e.key === " ";
    let to = step;
    if (by) to = step < 0 ? (by > 0 ? 0 : n - 1) : (step + by + n) % n;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = n - 1;
    else if (!takes) return;
    e.preventDefault();
    if (to < 0) return;
    const on = frame.parts[to];
    setStep(to);
    if (!takes) return setHint(describe(on.anchor));
    if (rehome >= 0) return putOn(on);
    made(
      placeMark(marks, tool, [[on.rect[0] + on.rect[2] / 2, on.rect[1] + on.rect[3] / 2]], { ...gesture, part: on }),
    );
  };

  const svg = useMemo(() => {
    const kit = drawn.filter((m): m is KitMark => m.kind !== "crop");
    const s = marksSvg(size, kit, {
      app,
      theme: frame.theme,
      image: frame.image,
      id: `edit-${frame.theme}`,
      scale: ms,
      edge: !picture, // over a screenshot a stroke has its thin edge; a picture has no window behind it
    });
    const [W, H] = size;
    return s.replace(
      `width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"`,
      `width="${view[2] * scale}" height="${view[3] * scale}" viewBox="${view.join(" ")}"`,
    );
  }, [drawn, size, app, frame, view.join(), scale, ms, picture]);
  /** The callout of the text in hand, as the browser laid it: its width handle sits on its edge. */
  const [callout, setCallout] = useState<Rect | null>(null);
  const textSel = lone?.kind === "text" ? sel : -1;
  useLayoutEffect(() => setCallout(textSel < 0 ? null : textBox(textSel)), [textSel, svg, scale]); // eslint-disable-line react-hooks/exhaustive-deps -- what the callout's box hangs on

  const selLines = picked
    .flatMap((i) => {
      const d = placed[i]?.drawn;
      const look = { edge: !picture, scale: ms, px: 1 / scale };
      return d?.kind === "pen" ? [penSelectSvg(d.points, { color: d.color, size: d.size, ...look })] : [];
    })
    .join("");
  const selStroke = selLines
    ? `<svg xmlns="http://www.w3.org/2000/svg" class="pb-marks theme-${frame.theme}" data-app="${app}" ` +
      `width="${view[2] * scale}" height="${view[3] * scale}" viewBox="${view.join(" ")}">${selLines}</svg>`
    : "";

  const edit = (i: number, patch: Partial<Mark>) =>
    onChange(
      marks.map((m, j) => {
        if (j !== i) return m;
        const next: Record<string, unknown> = { ...m, ...patch };
        for (const k of Object.keys(patch)) if (next[k] === "" || next[k] === undefined) delete next[k];
        return next as Mark;
      }),
    );
  const waiting = placed.filter((p) => p.missing).length;

  // the pen's row is for the next stroke, or for the selected one (as the wheel is dragging it, if it is)
  const stroke = selected && shown[sel]?.kind === "pen" ? shown[sel] : null;
  const penShown: Pen = stroke
    ? { color: stroke.color ?? ready[0]?.color ?? BLACK, size: stroke.size ?? PEN_SIZE }
    : pen;
  const setSize = (size: PenSize) => {
    if (!selected || selected.kind !== "pen") return setPen({ ...pen, size });
    const next = restyle(marks, sel, { size });
    if (next !== marks) onChange(next);
  };
  const setColor = (color: string, done: boolean) => {
    if (!selected || selected.kind !== "pen") return setPen((p) => ({ ...p, color }));
    // the selected stroke follows the wheel as it goes; the whole drag is one step of undo
    const next = restyle(marks, sel, { color });
    if (!done) return setLive(next === marks ? null : next);
    setLive(null);
    if (next !== marks) onChange(next);
  };
  const brushNow = tool === "pen" && rehome < 0;
  const cropNow = marks.some((m) => m.kind === "crop");
  const setBox = (r: Rect, done: boolean) => {
    const next = setCrop(marks, r, size);
    if (done) {
      setLive(null);
      onChange(next);
    } else setLive(next);
  };
  const pickRatio = (r: Ratio) => {
    setRatio(r);
    const k = ratioOf(r, size);
    if (!k) return;
    const c = pixels(fitRatio(FULL, k, size[0], size[1]), size[0], size[1]);
    onChange(setCrop(marks, [c.x, c.y, c.w, c.h], size));
  };

  // three or more strokes in a row are one line that opens; picking one of them (on the image too) opens it
  const rows = useMemo(() => foldRuns(marks), [marks]);
  const [openRuns, setOpenRuns] = useState<ReadonlySet<number>>(new Set());
  const isOpen = (r: { from: number; to: number }) => openRuns.has(r.from);
  const toggle = (o: ReadonlySet<number>, from: number, on: boolean) => {
    const next = new Set(o);
    if (on) next.add(from);
    else next.delete(from);
    return next;
  };
  useEffect(() => {
    const r = rows.find((x): x is { from: number; to: number } => "from" in x && sel >= x.from && sel < x.to);
    if (r) setOpenRuns((o) => (o.has(r.from) ? o : toggle(o, r.from, true)));
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps -- when the selection moves, not when the marks do

  /** The marks as `order` has them (each entry a mark's index now): one step of undo, and what is chosen, what is open
   *  and what waits to be put somewhere follow the marks. */
  const arrange = (order: number[], chosen: readonly number[]) => {
    onChange(order.map((i) => marks[i]));
    setPicked(chosen.flatMap((i) => (order.includes(i) ? [order.indexOf(i)] : [])));
    setRehome(order.indexOf(rehome));
    setOpenRuns((o) => new Set([...o].flatMap((i) => (order.includes(i) ? [order.indexOf(i)] : []))));
  };
  const drop = (which: readonly number[]) => {
    const order = marks.map((_, i) => i).filter((i) => !which.includes(i));
    // a fold whose first stroke goes stays open on its next one
    const next = rows.flatMap((r) => ("from" in r && isOpen(r) ? order.filter((i) => i >= r.from && i < r.to) : []));
    arrange(
      order,
      picked.filter((i) => !which.includes(i)),
    );
    setOpenRuns(new Set(next.map((i) => order.indexOf(i))));
  };

  const item = (m: Mark, i: number): ListItem => {
    const p = placed[i];
    const legendable = m.kind === "number" || m.kind === "letter";
    const marker = m.n !== undefined && (legendable || m.kind === "text");
    const words = m.kind === "text" ? m.text : m.legend;
    const lone = picked.length === 1 && sel === i;
    const missing = p?.missing;
    return {
      id: String(i),
      className: "shot-mark",
      bare: marker,
      mark: marker ? (
        <span
          className={`pb-marks mark${m.kind === "letter" ? " letter" : ""}${m.style === "tint" ? " tint" : ""}`}
          data-app={app}
        >
          {m.n}
        </span>
      ) : (
        markPicture(m, p?.drawn ?? last[i], app)
      ),
      name: words || markName(m),
      sub:
        m.kind === "pen" ? (
          `${cap(m.size ?? PEN_SIZE)} pen`
        ) : (
          <>
            {words && `${markName(m)}, `}
            <code>{markWhere(m)}</code>
          </>
        ),
      waiting: !!missing,
      keys: (
        <Key size="sm" kind="quiet" round icon="trash" label="Delete" title="Delete (Del)" onClick={() => drop([i])} />
      ),
      body: (missing || (lone && (legendable || m.kind === "text"))) && (
        <>
          {missing && (
            <>
              <p>{waitingWhy(missing)}</p>
              <div>
                {takesParts(m.kind) && (
                  <Key
                    size="sm"
                    onClick={() => {
                      setRehome(i);
                      setTool("select");
                      setStep(-1);
                      setHint("Click the part to put the mark on (Esc: cancel)");
                    }}
                  >
                    Put it on a part…
                  </Key>
                )}
                {last[i] && (
                  <Key
                    size="sm"
                    kind="quiet"
                    onClick={() => onChange(marks.map((x, j) => (j === i ? keepWhereItWas(x, last[i] as Drawn) : x)))}
                  >
                    Keep it where it was
                  </Key>
                )}
              </div>
            </>
          )}
          {lone && m.kind === "text" && (
            <input
              className="well sm"
              aria-label={`Text of mark ${i + 1}`}
              value={m.text ?? ""}
              onChange={(e) => edit(i, { text: e.target.value || "Callout" })}
            />
          )}
          {lone && legendable && (
            <input
              className="well sm"
              aria-label={`Legend of mark ${i + 1}`}
              placeholder="Legend (optional)"
              value={m.legend ?? ""}
              onChange={(e) => edit(i, { legend: e.target.value })}
            />
          )}
        </>
      ),
    };
  };
  const rowId = (r: (typeof rows)[number]) => ("at" in r ? String(r.at) : `run${r.from}`);
  const listed: ListItem[] = rows.map((r) =>
    "at" in r
      ? item(marks[r.at], r.at)
      : {
          id: rowId(r),
          className: "shot-mark shot-pen-run",
          mark: markPicture(marks[r.from], undefined, app),
          name: "Pen",
          sub: `${r.to - r.from} strokes`,
          items: marks.slice(r.from, r.to).map((m, k) => item(m, r.from + k)),
          open: isOpen(r),
          onOpen: (o: boolean) => setOpenRuns((x) => toggle(x, r.from, o)),
        },
  );
  /** A drag or Alt ↑ ↓ of rows: the marks in them, with the other chosen ones when the rows were chosen. */
  const reorder = (ids: string[], to: number) => {
    const inRows = rows.flatMap((r) =>
      !ids.includes(rowId(r)) ? [] : "at" in r ? [r.at] : marks.slice(r.from, r.to).map((_, k) => r.from + k),
    );
    const which = inRows.some((i) => picked.includes(i)) ? [...new Set([...picked, ...inRows])] : inRows;
    const at = rows[to];
    const before = !at ? marks.length : "at" in at ? at.at : at.from;
    const order = orderWith(marks.length, which, before);
    if (order.some((i, n) => i !== n)) arrange(order, picked);
  };
  const choose = (ids: string[], at: string) => {
    const next = ids.map(Number),
      one = Number(at);
    setPicked(next.includes(one) ? [...next.filter((i) => i !== one), one] : next);
    if (tool === "pen" && marks[one]?.kind === "pen") pick("select"); // the pen's row is for the next stroke
  };

  const dot = (p: Point, key = 0, className = "shot-end") => {
    const [x, y] = at([p[0], p[1], 0, 0]);
    return <i key={key} className={className} style={{ left: x, top: y }} />;
  };
  /** The selected mark's handles: an arrow's ends and middle, a text's width, the boxes of an area or a stroke. */
  const handles = () => {
    if (!lone) return null;
    if (lone.kind === "arrow") return arrowHandles(lone.points).map((p, k) => p && dot(p, k));
    if (lone.kind === "text") return callout && dot(calloutGrip(callout, lone.side), 0, "shot-end width");
    const name = kitToast("kit.msg.mark-handles", { mark: markName(marks[sel]) }).title;
    return (
      // the boxes are in the whole image's pixels, and the view may be a crop of it
      <div className="shot-at" style={{ left: -view[0] * scale, top: -view[1] * scale }}>
        {handleBoxes(lone).map((r, k) => (
          <CropBox
            key={k}
            name={name}
            rect={r}
            size={size}
            scale={scale}
            ratio={null}
            onChange={(to, done) => {
              const next = marks.map((m, i) => (i === sel ? resizeMark(m, lone, k, to) : m));
              if (!done) return setLive(next);
              setLive(null);
              // a handle pressed and let go where it was changes nothing (a mark on a part stays on it)
              if (to.some((v, n) => Math.abs(v - r[n]) > 1)) onChange(next);
            }}
          />
        ))}
      </div>
    );
  };
  const none = kitToast("kit.msg.no-marks");

  // the workbench's slots (dialogs/windowSlots.tsx): the picture's card with its tools in the head, the marks beside it
  return (
    <>
      <DialogWork>
        <Panel
          name="Picture"
          showName={false}
          fill
          className="shot-card"
          head={
            <div className="shot-tools" role="toolbar" aria-label="Marks">
              {TOOLS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="key sm shot-tool"
                  aria-pressed={tool === t.id}
                  title={`${t.label} (${t.key}): ${t.hint}`}
                  onClick={() => pick(t.id)}
                >
                  {t.label}
                  <kbd>{t.key}</kbd>
                </button>
              ))}
            </div>
          }
        >
          <div className="shot-main">
            <div className="shot-options">
              {(tool === "pen" || selected?.kind === "pen") && (
                <span
                  className="shot-opts"
                  role="toolbar"
                  aria-label={stroke ? "Selected stroke" : "Pen"}
                  style={{ "--ink": penShown.color } as CSSProperties}
                >
                  <span className="shot-label">{stroke ? "Selected stroke" : "Pen"}</span>
                  <span className="shot-pen-sizes">
                    {PEN_SIZES.map((z) => (
                      <PenSizeKey
                        key={z}
                        size={z}
                        color={penShown.color}
                        on={penShown.size === z}
                        onPick={() => setSize(z)}
                      />
                    ))}
                  </span>
                  <span className="shot-tools-sep" />
                  <ColorKey
                    value={penShown.color}
                    ready={ready}
                    label="Colour"
                    onChange={setColor}
                    onOpenChange={(o) => {
                      panel.current = o;
                    }}
                  />
                </span>
              )}
              {tool === "crop" && (
                <span className="shot-opts" role="toolbar" aria-label="Crop">
                  <Segmented label="Crop ratio" size="sm" value={ratio} onChange={pickRatio} options={RATIOS} />
                  <span className="shot-size">{`${crop[2]} × ${crop[3]}`}</span>
                  <button
                    type="button"
                    className="key sm quiet"
                    disabled={!cropNow}
                    onClick={() => {
                      setRatio("free");
                      onChange(setCrop(marks, null, size));
                    }}
                  >
                    Reset crop
                  </button>
                </span>
              )}
              {!picture && takesParts(tool) && frame.parts.length > 0 && (
                <span className="shot-key-note">
                  {kitToast("kit.msg.mark-part-key", { key: describeKeys("Ctrl") }).title}
                </span>
              )}
              <span className="shot-tools-end">
                {note && <span className="shot-size">{note}</span>}
                {onRotate &&
                  ([-90, 90] as const).map((by) => (
                    <Key
                      key={by}
                      size="sm"
                      kind="quiet"
                      round
                      icon={by < 0 ? "rotate-left" : "rotate-right"}
                      label={by < 0 ? "Rotate left" : "Rotate right"}
                      onClick={() => onRotate(by)}
                    />
                  ))}
                <button
                  type="button"
                  className="key sm"
                  disabled={!canUndo}
                  onClick={onUndo}
                  title={`Undo (${describeKeys("Ctrl Z")})`}
                >
                  Undo<kbd>{describeKeys("Ctrl Z")}</kbd>
                </button>
              </span>
            </div>
            <div className="shot-stage" ref={stage}>
              {/* biome-ignore lint/a11y/noStaticElementInteractions: drawn on with the pointer; the image inside is the keyboard's */}
              <div
                className={`shot-frame${part ? " keyed" : ""}`}
                style={{ width: view[2] * scale, height: view[3] * scale }}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={cancel}
                onPointerLeave={leave}
              >
                {/* biome-ignore lint/a11y/noStaticElementInteractions: it has a role while the arrow keys walk its parts */}
                <div
                  ref={image}
                  className={`shot-image${tool !== "select" || rehome >= 0 ? " placing" : ""}${brushNow ? " brush" : ""}`}
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys walk the parts of the screenshot
                  tabIndex={taking ? 0 : undefined}
                  role={taking ? "application" : undefined}
                  aria-label={taking ? kitToast("kit.msg.mark-part-keys").title : undefined}
                  onKeyDown={walk}
                  onFocus={(e) => {
                    if (e.target.matches(":focus-visible")) setHint(kitToast("kit.msg.mark-part-keys").title);
                  }}
                  data-theme-shown={frame.theme}
                  // biome-ignore lint/security/noDangerouslySetInnerHtml: marksSvg escapes every value it writes
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
                <div className="shot-over">
                  {placed.map((p, i) => {
                    const l = last[i];
                    return p.missing && l ? (
                      <Over key={`w${i}`} r={drawnBounds(l, size)} at={at} className="shot-waiting" />
                    ) : null;
                  })}
                  {part && !dragging && <Over r={part.rect} at={at} className="shot-hover" />}
                  {part && !dragging && (
                    <div
                      className="shot-hover-name"
                      style={{ left: at(part.rect)[0], top: at(part.rect)[1] + at(part.rect)[3] + 4 }}
                    >
                      <b>{partName(part)}</b>
                      <span>
                        {part.tag} · {describe(part.anchor)}
                      </span>
                    </div>
                  )}
                  {tool === "crop" && (
                    <CropBox rect={crop} size={size} scale={scale} ratio={ratioOf(ratio, size)} onChange={setBox} />
                  )}
                  {selStroke && (
                    // on screen only, in this window's own DOM: the saved or copied picture is made from the marks, never from it
                    <div
                      className="shot-select"
                      // biome-ignore lint/security/noDangerouslySetInnerHtml: penSelectSvg writes only numbers and a checked #rrggbb
                      dangerouslySetInnerHTML={{ __html: selStroke }}
                    />
                  )}
                  {handles()}
                  {brushNow && (
                    // the pointer over the image is the brush: the stroke's size as it is drawn and its colour
                    <svg className="shot-brush" style={{ "--ink": pen.color } as CSSProperties} aria-hidden="true">
                      <circle ref={brush} r={Math.max(2.5, (penWidth(pen.size, ms) * scale) / 2)} />
                    </svg>
                  )}
                </div>
              </div>
              <div className="shot-hint" role="status">
                {hint}
              </div>
            </div>
            {below}
          </div>
        </Panel>
      </DialogWork>
      <DialogSide name="Marks" count={marks.length} width={MARKS}>
        <section className="shot-marks" aria-label="Marks">
          {marks.length === 0 && <p className="shot-empty">{`${none.title}. ${none.detail}`}</p>}
          {marks.length > 0 && (
            <ItemList
              label="Marks"
              flush
              items={listed}
              chosen={picked.map(String)}
              onChoose={choose}
              onMove={reorder}
            />
          )}
          {waiting > 0 && (
            <p className="shot-waiting-note">
              {waiting} {waiting === 1 ? "mark waits" : "marks wait"} for a part: Save writes a scene only when every
              mark is on a part or kept where it was.
            </p>
          )}
        </section>
      </DialogSide>
    </>
  );
}

/** The marks' boxes in a frame for a mark list: used by Retake to know where each mark was. */
export function drawnFor(marks: Mark[], frame: ShotFrame, app: App, size: [number, number]): (Drawn | undefined)[] {
  const scene = { version: 1, app, name: "shot", size, themes: [frame.theme], out: ".", steps: [], marks } as Scene;
  return placeMarks(scene, frameBoxes(frame), arrowGap()).map((p) => p.drawn);
}

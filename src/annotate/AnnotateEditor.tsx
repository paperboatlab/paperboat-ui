// The annotate editor (editor.ts is its pure half), moved from Shots' editor into the kit, for a screenshot and for a
// picture alike: the tool strip with Shots' keys and the pen, the image with the kit's marks over it, the crop tool
// (its box, its ratios), and the list of marks (controls/ItemList.tsx): each with a small picture of itself, named by its
// legend or text, chosen one or several, dragged into another order (the list is the order they are drawn in). It opens
// in one of two modes (editor.ts): over a screenshot the part under the pointer shows (a dashed ring and its name: a
// click puts the mark on that part, not on a pixel) and a mark whose part is gone (after Retake) waits, dashed, where it
// was; over a picture every mark is drawn by hand and Select drags it (over a screenshot only a pen stroke is dragged:
// its other marks keep their place on their parts). The pen's row sets the next stroke, or the selected one; its colour
// is the wheel (controls/ColorWheel.tsx), with ready colours (penColors.ts). Controlled: the marks come in and every
// change goes out through `onChange`, so the caller keeps undo, Save and Retake.
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { commandKey, describe as describeKeys } from "../commands/commands.ts";
import { ColorKey } from "../controls/ColorWheel.tsx";
import { BLACK, colorTone } from "../controls/colorModel.ts";
import { ItemList, type ListItem } from "../controls/ItemList.tsx";
import { Key } from "../controls/Key.tsx";
import { Segmented } from "../controls/controls.tsx";
import { Icon } from "../icons/Icon.tsx";
import { describe, type Point, type Rect, type Suggestion } from "./anchor.ts";
import { frameBoxes, type ShotFrame } from "./capture.ts";
import { CropBox, RATIOS, ratioOf, type Ratio } from "./CropBox.tsx";
import { fitRatio, FULL, pixels } from "../media/crop.ts";
import {
  canMove,
  emptyNote,
  hitMark,
  keepWhereItWas,
  markName,
  markScaleFor,
  markWhere,
  moveMark,
  orderWith,
  partAt,
  foldRuns,
  hoversParts,
  PEN_SIZE,
  place,
  putOnPart,
  restyle,
  setCrop,
  TOOLS,
  toolForKey,
  toolHint,
  waitingWhy,
  DRAG_PX,
  type Mode,
  type Pen,
  type Tool,
} from "./editor.ts";
import { marksSvg, penSelectSvg, penThumb, penWidth, type Mark as KitMark } from "./marksModel.ts";
import { readyColors } from "./penColors.ts";
import { PEN_SIZES, type PenSize } from "./scene.ts";
import { arrowGap, cropRect, placeMarks, type Drawn } from "./resolve.ts";
import { partName } from "./screenshotModel.ts";
import type { App, Mark, Scene, Target } from "./scene.ts";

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
    return (
      <svg className="pb-marks" data-app={app} viewBox={t.viewBox} aria-hidden="true">
        <path
          className="mark-pen"
          data-tone={m.color ? colorTone(m.color) : "mid"}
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

export function AnnotateEditor({
  app,
  mode = "parts",
  size,
  frame,
  marks,
  last = [],
  onChange,
  onUndo,
  canUndo,
  onNote,
  onRotate,
}: {
  app: App;
  /** What it opens (editor.ts): a screenshot's parts (default), or a picture drawn on by hand. */
  mode?: Mode;
  /** The image's size, in CSS pixels (a picture's own pixels). */
  size: [number, number];
  /** The theme shown: its image, the boxes of its parts and what it offers (none, for a picture). */
  frame: ShotFrame;
  marks: Mark[];
  /** Each mark as it was last drawn: where a mark whose part is gone waits. */
  last?: (Drawn | undefined)[];
  onChange: (marks: Mark[]) => void;
  onUndo: () => void;
  canUndo: boolean;
  /** A word for the user (a click on nothing, an arrow waiting for its end). */
  onNote?: (text: string) => void;
  /** Turns the image a quarter (its marks turn with it; the caller owns the picture). Given: the rotate keys show. */
  onRotate?: (by: 90 | -90) => void;
}) {
  const [tool, setTool] = useState<Tool>("select");
  // the chosen marks, the one pressed last at the end: the canvas and the pen's row are about that one
  const [picked, setPicked] = useState<number[]>([]);
  const sel = picked.at(-1) ?? -1;
  const setSel = (i: number) => setPicked(i < 0 ? [] : [i]);
  const [arrowFrom, setArrowFrom] = useState<Target | null>(null);
  const [rehome, setRehome] = useState(-1);
  const [hover, setHover] = useState<Suggestion | null>(null);
  /** The gesture in hand: the pointer's own points from the press (a ref, not state: a quick drag can end before the
   *  render that would show its last moves), and the mark it moves (-1: it draws). */
  const drag = useRef<{ path: Point[]; moving: number } | null>(null);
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
  const brush = useRef<SVGCircleElement>(null);
  const [room, setRoom] = useState<[number, number]>([960, 600]);

  const shown = live ?? marks;
  const boxes = useMemo(() => frameBoxes(frame), [frame]);
  const scene = useMemo(
    () => ({ version: 1, app, name: "shot", size, themes: [frame.theme], out: ".", steps: [], marks: shown }) as Scene,
    [app, size, frame.theme, shown],
  );
  const placed = useMemo(() => placeMarks(scene, boxes, arrowGap()), [scene, boxes]);
  const drawn = placed.flatMap((p) => (p.drawn ? [p.drawn] : []));
  const crop = cropRect(drawn, size);
  // the crop tool shows the whole image with its box; the others, the image as cut
  const view: Rect = tool === "crop" ? [0, 0, size[0], size[1]] : crop;
  const scale = Math.min(room[0] / view[2], room[1] / view[3], 1);
  const ms = markScaleFor(mode, size);
  const at = (r: Rect): Rect => [(r[0] - view[0]) * scale, (r[1] - view[1]) * scale, r[2] * scale, r[3] * scale];
  const selected = picked.length === 1 ? marks[sel] : undefined;

  useEffect(() => {
    // a mark undone or deleted out from under the selection
    if (picked.some((i) => i >= marks.length)) setPicked(picked.filter((i) => i < marks.length));
  }, [picked, marks.length]);

  useEffect(() => {
    const el = stage.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() =>
      setRoom([Math.max(200, el.clientWidth - 32), Math.max(150, el.clientHeight - 32)]),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pick = (t: Tool) => {
    setTool(t);
    if (t === "pen") setSel(-1); // the pen's row is for the next stroke, not for a stroke picked before
    setArrowFrom(null);
    setRehome(-1);
    setHint(toolHint(mode, t));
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
    const k = drawn.slice(0, i + 1).filter((d) => d.kind === "text").length - 1;
    const r = root?.querySelectorAll(".mark-callout")[k]?.getBoundingClientRect();
    const o = root?.getBoundingClientRect();
    return r && o
      ? [view[0] + (r.left - o.left) / scale, view[1] + (r.top - o.top) / scale, r.width / scale, r.height / scale]
      : null;
  };
  const gesture = { parts: frame.parts, arrowFrom, pen, px: 1 / scale, size };
  const dragged = (p: Point[]) =>
    p.some((q) => Math.abs(q[0] - p[0][0]) > DRAG_PX || Math.abs(q[1] - p[0][1]) > DRAG_PX);

  const start = (e: ReactPointerEvent, p: Point, moving: number) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { path: [p], moving };
    setDragging(true);
  };
  const down = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    const p = toImage(e);
    if (tool === "select" && rehome < 0) {
      // over a screenshot only a pen stroke is picked here (its other marks stay on their parts: the list picks those)
      const i = hitMark(
        placed.map((x) => (x.drawn && canMove(mode, x.drawn.kind) ? x.drawn : undefined)),
        p,
        6 / scale,
        ms,
        textBox,
      );
      setSel(i);
      if (i >= 0) start(e, p, i);
      return;
    }
    start(e, p, -1);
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
    const d = drag.current;
    if (d) {
      d.path.push(p);
      if (d.moving >= 0)
        setLive(marks.map((m, i) => (i === d.moving ? moveMark(m, p[0] - d.path[0][0], p[1] - d.path[0][1]) : m)));
      else if (rehome < 0 && dragged(d.path)) setLive(place(mode, marks, tool, d.path, gesture).marks);
    }
    setHover(hoversParts(mode, tool) || rehome >= 0 ? partAt(frame.parts, p) : null);
  };
  const leave = () => {
    setHover(null);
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
    if (d.moving >= 0) {
      const end = all[all.length - 1];
      if (dragged(all))
        onChange(marks.map((m, i) => (i === d.moving ? moveMark(m, end[0] - all[0][0], end[1] - all[0][1]) : m)));
      return;
    }
    if (rehome >= 0) {
      const part = partAt(frame.parts, all[0]);
      if (!part) return setHint("Click a part to put the mark on it");
      onChange(marks.map((m, i) => (i === rehome ? putOnPart(m, part) : m)));
      setSel(rehome);
      pick("select");
      return;
    }
    const r = place(mode, marks, tool, all, gesture);
    setArrowFrom(r.arrowFrom);
    if (r.note) {
      setHint(r.note);
      onNote?.(r.note);
    }
    if (r.marks.length !== marks.length || r.marks.some((m, i) => m !== marks[i])) onChange(r.marks);
    setSel(r.select);
  };

  const svg = useMemo(() => {
    const kit = drawn.filter((m): m is KitMark => m.kind !== "crop");
    const s = marksSvg(size, kit, {
      app,
      theme: frame.theme,
      image: frame.image,
      id: `edit-${frame.theme}`,
      scale: ms,
      edge: mode === "parts", // over a screenshot a stroke has its thin edge; a picture has no window behind it
    });
    const [W, H] = size;
    return s.replace(
      `width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"`,
      `width="${view[2] * scale}" height="${view[3] * scale}" viewBox="${view.join(" ")}"`,
    );
  }, [drawn, size, app, frame, view.join(), scale, ms, mode]);

  const selLines = picked
    .flatMap((i) => {
      const d = placed[i]?.drawn;
      const look = { edge: mode === "parts", scale: ms, px: 1 / scale };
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
                <Key
                  size="sm"
                  onClick={() => {
                    setRehome(i);
                    setTool("select");
                    setHint("Click the part to put the mark on (Esc: cancel)");
                  }}
                >
                  Put it on a part…
                </Key>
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

  return (
    <div className="shot-editor">
      <div className="shot-main">
        <div className="shot-tools" role="toolbar" aria-label="Marks">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              className="key sm shot-tool"
              aria-pressed={tool === t.id}
              title={`${t.label} (${t.key}): ${toolHint(mode, t.id)}`}
              onClick={() => pick(t.id)}
            >
              {t.label}
              <kbd>{t.key}</kbd>
            </button>
          ))}
        </div>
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
          <span className="shot-tools-end">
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
          <div className="shot-frame" style={{ width: view[2] * scale, height: view[3] * scale }}>
            {/* biome-ignore lint/a11y/noStaticElementInteractions: the image is drawn on with the pointer; the marks list is the keyboard's way */}
            <div
              className={`shot-image${tool !== "select" || rehome >= 0 ? " placing" : ""}${brushNow ? " brush" : ""}`}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={cancel}
              onPointerLeave={leave}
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
              {hover && !dragging && <Over r={hover.rect} at={at} className="shot-hover" />}
              {hover && !dragging && (
                <div
                  className="shot-hover-name"
                  style={{ left: at(hover.rect)[0], top: at(hover.rect)[1] + at(hover.rect)[3] + 4 }}
                >
                  <b>{partName(hover.anchor)}</b>
                  <span>
                    {hover.tag} · {describe(hover.anchor)}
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
              {brushNow && (
                // the pointer over the image is the brush: the stroke's size as it is drawn and its colour
                <svg className="shot-brush" style={{ "--ink": pen.color } as CSSProperties} aria-hidden="true">
                  <circle ref={brush} r={Math.max(2.5, (penWidth(pen.size, ms) * scale) / 2)} />
                </svg>
              )}
            </div>
          </div>
          {hint && <div className="shot-hint">{hint}</div>}
        </div>
      </div>
      <section className="shot-marks" aria-label="Marks">
        <header>
          <h3>Marks</h3>
          <small>{marks.length}</small>
        </header>
        {marks.length === 0 && <p className="shot-empty">{emptyNote(mode)}</p>}
        {marks.length > 0 && (
          <ItemList label="Marks" flush items={listed} chosen={picked.map(String)} onChoose={choose} onMove={reorder} />
        )}
        {waiting > 0 && (
          <p className="shot-waiting-note">
            {waiting} {waiting === 1 ? "mark waits" : "marks wait"} for a part: Save writes a scene only when every mark
            is on a part or kept where it was.
          </p>
        )}
      </section>
    </div>
  );
}

/** The marks' boxes in a frame for a mark list: used by Retake to know where each mark was. */
export function drawnFor(marks: Mark[], frame: ShotFrame, app: App, size: [number, number]): (Drawn | undefined)[] {
  const scene = { version: 1, app, name: "shot", size, themes: [frame.theme], out: ".", steps: [], marks } as Scene;
  return placeMarks(scene, frameBoxes(frame), arrowGap()).map((p) => p.drawn);
}

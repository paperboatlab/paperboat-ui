// The annotate editor (editor.ts is its pure half), moved from Shots' editor into the kit, for a screenshot and for a
// picture alike: the tool strip with Shots' keys and the pen, the image with the kit's marks over it, the crop tool
// (its box, its ratios), and the list of marks with what each is on and its legend. It opens in one of two modes (editor.ts):
// over a screenshot the part under the pointer shows (a dashed ring and its name: a click puts the mark on that part, not
// on a pixel) and a mark whose part is gone (after Retake) waits, dashed, where it was; over a picture every mark is
// drawn by hand and Select drags it. Controlled: the marks come in and every change goes out through `onChange`, so
// the caller keeps undo, Save and Retake.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { commandKey, describe as describeKeys } from "../commands/commands.ts";
import { Key } from "../controls/Key.tsx";
import { Segmented } from "../controls/controls.tsx";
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
  partAt,
  hoversParts,
  PEN,
  place,
  putOnPart,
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
import { marksSvg, type Mark as KitMark } from "./marksModel.ts";
import { PEN_COLORS, PEN_SIZES } from "./scene.ts";
import { arrowGap, cropRect, placeMarks, type Drawn } from "./resolve.ts";
import { partName } from "./screenshotModel.ts";
import type { App, Mark, Scene, Target } from "./scene.ts";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** One of the pen's round keys: a size's dot or a colour's swatch (annotate.css draws it from `data-size`, `data-color`). */
function PenKey({
  attr,
  value,
  name,
  on,
  onPick,
}: {
  attr: "size" | "color";
  value: string;
  name: string;
  on: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      className={`key sm round shot-pen-${attr}`}
      {...{ [`data-${attr}`]: value }}
      aria-pressed={on}
      aria-label={name}
      title={name}
      onClick={onPick}
    >
      <i />
    </button>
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
  const [sel, setSel] = useState(-1);
  const [arrowFrom, setArrowFrom] = useState<Target | null>(null);
  const [rehome, setRehome] = useState(-1);
  const [hover, setHover] = useState<Suggestion | null>(null);
  /** The pointer's points from the press, and what it is doing: drawing, or moving a mark. */
  const [path, setPath] = useState<Point[] | null>(null);
  const moving = useRef(-1);
  /** The marks as the drag in hand would leave them, shown until the pointer is let go. */
  const [live, setLive] = useState<Mark[] | null>(null);
  const [pen, setPen] = useState<Pen>(PEN);
  const [ratio, setRatio] = useState<Ratio>("free");
  const [hint, setHint] = useState("");
  const stage = useRef<HTMLDivElement>(null);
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
  const selected = marks[sel];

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
      if ((e.key === "Delete" || e.key === "Backspace") && sel >= 0) {
        e.preventDefault();
        onChange(marks.filter((_, i) => i !== sel));
        setSel(-1);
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

  const down = (e: ReactPointerEvent) => {
    const p = toImage(e);
    if (tool === "select" && rehome < 0) {
      if (!canMove(mode)) return;
      const i = hitMark(
        placed.map((x) => x.drawn),
        p,
        6 / scale,
        ms,
        textBox,
      );
      setSel(i);
      if (i < 0) return;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      moving.current = i;
      setPath([p]);
      return;
    }
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setPath([p]);
  };
  const move = (e: ReactPointerEvent) => {
    const p = toImage(e);
    if (path) {
      const next = [...path, p];
      setPath(next);
      if (moving.current >= 0)
        setLive(marks.map((m, i) => (i === moving.current ? moveMark(m, p[0] - path[0][0], p[1] - path[0][1]) : m)));
      else if (rehome < 0 && dragged(next)) setLive(place(mode, marks, tool, next, gesture).marks);
    }
    setHover(hoversParts(mode, tool) || rehome >= 0 ? partAt(frame.parts, p) : null);
  };
  const up = (e: ReactPointerEvent) => {
    if (!path) return;
    const all = [...path, toImage(e)];
    setPath(null);
    setLive(null);
    if (moving.current >= 0) {
      // the move as the release says it, not as the last render's `live` does: a pointermove is not a discrete event, so
      // a release right behind the last move (a quick flick) can come before the render that would have set `live`
      const at = moving.current,
        end = all[all.length - 1];
      moving.current = -1;
      if (dragged(all))
        onChange(marks.map((m, i) => (i === at ? moveMark(m, end[0] - all[0][0], end[1] - all[0][1]) : m)));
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
    });
    const [W, H] = size;
    return s.replace(
      `width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"`,
      `width="${view[2] * scale}" height="${view[3] * scale}" viewBox="${view.join(" ")}"`,
    );
  }, [drawn, size, app, frame, view.join(), scale, ms]);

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

  // the pen's row shows the stroke selected, or else the pen in hand; a change goes to both
  const penShown: Pen =
    selected?.kind === "pen" ? { color: selected.color ?? PEN.color, size: selected.size ?? PEN.size } : pen;
  const setPenStyle = (patch: Partial<Pen>) => {
    setPen({ ...pen, ...patch });
    if (selected?.kind === "pen")
      edit(sel, {
        color: (patch.color ?? penShown.color) === PEN.color ? undefined : (patch.color ?? penShown.color),
        size: (patch.size ?? penShown.size) === PEN.size ? undefined : (patch.size ?? penShown.size),
      });
  };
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
            <span className="shot-opts" role="toolbar" aria-label="Pen">
              <span className="shot-label">Size</span>
              {PEN_SIZES.map((s) => (
                <PenKey
                  key={s}
                  attr="size"
                  value={s}
                  name={`${cap(s)} pen`}
                  on={penShown.size === s}
                  onPick={() => setPenStyle({ size: s })}
                />
              ))}
              <span className="shot-tools-sep" />
              <span className="shot-label">Colour</span>
              {PEN_COLORS.map((c) => (
                <PenKey
                  key={c}
                  attr="color"
                  value={c}
                  name={`${cap(c)} colour`}
                  on={penShown.color === c}
                  onPick={() => setPenStyle({ color: c })}
                />
              ))}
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
              className={`shot-image${tool !== "select" || rehome >= 0 ? " placing" : ""}`}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerLeave={() => setHover(null)}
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
              {hover && !path && <Over r={hover.rect} at={at} className="shot-hover" />}
              {hover && !path && (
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
        <ol>
          {marks.map((m, i) => {
            const p = placed[i];
            const legendable = m.kind === "number" || m.kind === "letter";
            return (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: a mark is its place in the scene
                key={i}
                className={`shot-mark${i === sel ? " sel" : ""}${p?.missing ? " waiting" : ""}`}
              >
                <button type="button" className="shot-mark-head" onClick={() => setSel(i)}>
                  {m.n !== undefined && (m.kind === "number" || m.kind === "letter" || m.kind === "text") ? (
                    <span
                      className={`pb-marks mark${m.kind === "letter" ? " letter" : ""}${m.style === "tint" ? " tint" : ""}`}
                      data-app={app}
                    >
                      {m.n}
                    </span>
                  ) : m.kind === "pen" ? (
                    <span className="shot-chip">
                      <i className="shot-pen-dot" data-color={m.color ?? PEN.color} />
                    </span>
                  ) : (
                    <span className="shot-chip">{markName(m)[0]}</span>
                  )}
                  <span className="shot-mark-txt">
                    <b>{markName(m)}</b>
                    <code>{markWhere(m)}</code>
                  </span>
                </button>
                {p?.missing && (
                  <div className="shot-why">
                    <p>{waitingWhy(p.missing)}</p>
                    <div className="shot-why-keys">
                      <button
                        type="button"
                        className="key sm"
                        onClick={() => {
                          setRehome(i);
                          setTool("select");
                          setHint("Click the part to put the mark on (Esc: cancel)");
                        }}
                      >
                        Put it on a part…
                      </button>
                      {last[i] && (
                        <button
                          type="button"
                          className="key sm quiet"
                          onClick={() =>
                            onChange(marks.map((x, j) => (j === i ? keepWhereItWas(x, last[i] as Drawn) : x)))
                          }
                        >
                          Keep it where it was
                        </button>
                      )}
                      <button
                        type="button"
                        className="key sm quiet"
                        onClick={() => onChange(marks.filter((_, j) => j !== i))}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                )}
                {m.kind === "text" && (
                  <input
                    className="well sm"
                    aria-label={`Text of mark ${i + 1}`}
                    value={m.text ?? ""}
                    onChange={(e) => edit(i, { text: e.target.value || "Callout" })}
                  />
                )}
                {legendable && (
                  <input
                    className="well sm"
                    aria-label={`Legend of mark ${i + 1}`}
                    placeholder="Legend (optional)"
                    value={m.legend ?? ""}
                    onChange={(e) => edit(i, { legend: e.target.value })}
                  />
                )}
                {i === sel && !p?.missing && (
                  <button
                    type="button"
                    className="key sm quiet shot-delete"
                    onClick={() => {
                      onChange(marks.filter((_, j) => j !== i));
                      setSel(-1);
                    }}
                  >
                    Delete<kbd>Del</kbd>
                  </button>
                )}
              </li>
            );
          })}
        </ol>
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

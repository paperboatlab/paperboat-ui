// The annotate editor (editor.ts is its pure half), moved from Shots' editor into the kit: the tool strip with Shots'
// keys, the capture with the kit's marks over it, the part under the pointer (a dashed ring and its name: a click puts
// the mark on that part, not on a pixel), and the list of marks with what each is on and its legend. A mark whose
// part is gone (after Retake) waits, dashed, where it was; the list says why and offers a way on. Controlled: the
// marks come in and every change goes out through `onChange`, so the caller keeps undo, Save and Retake.
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { commandKey, describe as describeKeys } from "../commands/commands.ts";
import { describe, type Point, type Rect, type Suggestion } from "./anchor.ts";
import { frameBoxes, type ShotFrame } from "./capture.ts";
import {
  keepWhereItWas,
  markName,
  markWhere,
  partAt,
  placeMark,
  putOnPart,
  TOOLS,
  toolForKey,
  waitingWhy,
  type Tool,
} from "./editor.ts";
import { marksSvg, type Mark as KitMark } from "./marksModel.ts";
import { arrowGap, cropRect, placeMarks, type Drawn } from "./resolve.ts";
import { partName } from "./screenshotModel.ts";
import type { App, Mark, Scene, Target } from "./scene.ts";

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
    case "arrow": {
      const xs = d.points.map((p) => p[0]),
        ys = d.points.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    }
  }
}

export function AnnotateEditor({
  app,
  size,
  frame,
  marks,
  last = [],
  onChange,
  onUndo,
  canUndo,
  onNote,
}: {
  app: App;
  /** The capture's size, in CSS pixels. */
  size: [number, number];
  /** The theme shown: its image, the boxes of its parts and what it offers. */
  frame: ShotFrame;
  marks: Mark[];
  /** Each mark as it was last drawn: where a mark whose part is gone waits. */
  last?: (Drawn | undefined)[];
  onChange: (marks: Mark[]) => void;
  onUndo: () => void;
  canUndo: boolean;
  /** A word for the user (a click on nothing, an arrow waiting for its end). */
  onNote?: (text: string) => void;
}) {
  const [tool, setTool] = useState<Tool>("select");
  const [sel, setSel] = useState(-1);
  const [arrowFrom, setArrowFrom] = useState<Target | null>(null);
  const [rehome, setRehome] = useState(-1);
  const [hover, setHover] = useState<Suggestion | null>(null);
  const [drag, setDrag] = useState<{ from: Point; to: Point } | null>(null);
  const [hint, setHint] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<[number, number]>([960, 600]);

  const boxes = useMemo(() => frameBoxes(frame), [frame]);
  const scene = useMemo(
    () => ({ version: 1, app, name: "shot", size, themes: [frame.theme], out: ".", steps: [], marks }) as Scene,
    [app, size, frame.theme, marks],
  );
  const placed = useMemo(() => placeMarks(scene, boxes, arrowGap()), [scene, boxes]);
  const drawn = placed.flatMap((p) => (p.drawn ? [p.drawn] : []));
  const crop = cropRect(drawn, size);
  const scale = Math.min(room[0] / crop[2], room[1] / crop[3], 1);
  const at = (r: Rect): Rect => [(r[0] - crop[0]) * scale, (r[1] - crop[1]) * scale, r[2] * scale, r[3] * scale];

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
    setHint(TOOLS.find((x) => x.id === t)?.hint ?? "");
  };

  // the tool keys (V F N L A B T R C), Delete, Ctrl Z and Esc, while the focus is in the window but not in a field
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
    return [Math.round(crop[0] + (e.clientX - r.left) / scale), Math.round(crop[1] + (e.clientY - r.top) / scale)];
  };

  const down = (e: ReactPointerEvent) => {
    if (tool === "select" && rehome < 0) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = toImage(e);
    setDrag({ from: p, to: p });
  };
  const move = (e: ReactPointerEvent) => {
    const p = toImage(e);
    if (drag) setDrag({ ...drag, to: p });
    setHover(tool === "select" && rehome < 0 ? null : partAt(frame.parts, p));
  };
  const up = (e: ReactPointerEvent) => {
    if (!drag) return;
    const p1 = toImage(e);
    setDrag(null);
    if (rehome >= 0) {
      const part = partAt(frame.parts, drag.from);
      if (!part) return setHint("Click a part to put the mark on it");
      onChange(marks.map((m, i) => (i === rehome ? putOnPart(m, part) : m)));
      setSel(rehome);
      pick("select");
      return;
    }
    const r = placeMark(marks, tool, drag.from, p1, frame.parts, arrowFrom);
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
    const s = marksSvg(size, kit, { app, theme: frame.theme, image: frame.image, id: `edit-${frame.theme}` });
    const [W, H] = size;
    return s.replace(
      `width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"`,
      `width="${crop[2] * scale}" height="${crop[3] * scale}" viewBox="${crop.join(" ")}"`,
    );
  }, [drawn, size, app, frame, crop, scale]);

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
              title={`${t.label} (${t.key}): ${t.hint}`}
              onClick={() => pick(t.id)}
            >
              {t.label}
              <kbd>{t.key}</kbd>
            </button>
          ))}
          <span className="shot-tools-sep" />
          <button
            type="button"
            className="key sm"
            disabled={!canUndo}
            onClick={onUndo}
            title={`Undo (${describeKeys("Ctrl Z")})`}
          >
            Undo<kbd>{describeKeys("Ctrl Z")}</kbd>
          </button>
        </div>
        <div className="shot-stage" ref={stage}>
          <div className="shot-frame" style={{ width: crop[2] * scale, height: crop[3] * scale }}>
            {/* biome-ignore lint/a11y/noStaticElementInteractions: the capture is drawn on with the pointer; the marks list is the keyboard's way */}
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
              {hover && !drag && <Over r={hover.rect} at={at} className="shot-hover" />}
              {hover && !drag && (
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
              {drag && (Math.abs(drag.to[0] - drag.from[0]) > 4 || Math.abs(drag.to[1] - drag.from[1]) > 4) && (
                <Over
                  r={[
                    Math.min(drag.from[0], drag.to[0]),
                    Math.min(drag.from[1], drag.to[1]),
                    Math.abs(drag.to[0] - drag.from[0]),
                    Math.abs(drag.to[1] - drag.from[1]),
                  ]}
                  at={at}
                  className="shot-drag"
                />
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
        {marks.length === 0 && (
          <p className="shot-empty">
            No marks yet. Pick a tool, then click a part of the screenshot: its name shows under the pointer.
          </p>
        )}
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

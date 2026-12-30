// Plot2D's row above and bar under (bar/): the figure's title and a button for each entry of its legend; under the plot
// Move | Zoom, Fit, Measure and More (the grid, and what the pointer does), the point under the pointer or pinned in the
// bar's free room, and the cursors' readout on its own line over the bar. A short figure (bar/short.ts) has its bar
// alone under the plot (Plot2D stands its title over it), its legend as text in the plot and the legend's buttons in
// More. Keys from shortcuts.toml's plot rows: C, Z, G, A or Home (Plot2D reads them). A preview has none of this: the
// plot alone, its title and legend drawn in it.
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { describe } from "../../commands/keys.ts";
import { Switch } from "../../controls/controls.tsx";
import { PlotBar, type PlotBarProps } from "../bar/PlotBar.tsx";
import { PlotCaption } from "../bar/PlotCaption.tsx";
import { PlotHead, type PlotSignal } from "../bar/PlotHead.tsx";
import { FoldedTools, PlotPopover, PlotRow, PlotSignalKeys, usePlotMenu } from "../bar/PlotMore.tsx";
import { formatCoord, readCoord } from "../core/interact.ts";
import type { Interpreter } from "../TexText.tsx";
import type { LegendItem } from "./Plot2DLegend.tsx";
import type { AxisSpans, HoverReadout } from "./types.ts";

/** A curve's or layer's values at cursors A and B. */
export type CursorSample = { label: string; color: string; yA: number | null; yB: number | null; y2?: boolean };

export type Plot2DControlsProps = {
  /** An interactive figure; else the plot alone. */
  on: boolean;
  /** A short figure (bar/short.ts). */
  short: boolean;
  title: string;
  titleTex: Interpreter;
  /** The legend's entries, a button each. */
  items: readonly LegendItem[];
  hidden: ReadonlySet<string>;
  /** Hides or shows what a key names; `curve` is its curve's index when it is one. */
  onToggle: (key: string, curve?: number) => void;
  wheel: "always" | "ctrl";
  tool: "pan" | "zoom";
  onTool: (tool: "pan" | "zoom") => void;
  cursors: [number, number] | null;
  onCursors: () => void;
  gridVisible: boolean;
  onGrid: () => void;
  atHome: boolean;
  onHome: () => void;
  hover: HoverReadout | null;
  pinned: HoverReadout | null;
  onUnpin: () => void;
  samples: readonly CursorSample[];
  /** What the axes show now: the cursors' digits. */
  spans: AxisSpans;
  /** The plot, between the row and the bar. */
  children: ReactNode;
};

/** The row's and the bar's presses are theirs: a canvas node the figure is in doesn't move for them. */
const own = (e: ReactPointerEvent) => e.stopPropagation();

export function Plot2DControls(p: Plot2DControlsProps) {
  const { menu, open, hangs } = usePlotMenu();
  const [level, setLevel] = useState(0); // the step the bar took
  const [gap, setGap] = useState<HTMLElement | null>(null);
  const pin = usePinRoom(gap, !p.cursors && !!p.pinned, p.pinned);
  if (!p.on)
    return (
      <>
        {false}
        {p.children}
        {false}
        {false}
      </>
    );
  const signals: PlotSignal[] = [...new Map(p.items.map((i) => [i.key, i])).values()].map((i) => ({
    id: i.key,
    name: i.label,
    tex: i.interpreter,
    color: i.color,
    dash: i.dash,
    mark: i.own ? { look: i.own, node: i.mark } : undefined,
    hidden: p.hidden.has(i.key),
  }));
  const bar: PlotBarProps = {
    tool: p.tool === "zoom" ? "zoom" : "move",
    onTool: (tool) => p.onTool(tool === "zoom" ? "zoom" : "pan"),
    wheel: p.wheel,
    onFit: p.onHome,
    away: !p.atHome,
    measure: { on: !!p.cursors, onToggle: p.onCursors },
    more: { open: menu === "more", onOpen: (key, keyboard) => open("more", key, keyboard) },
    onFold: setLevel,
    readoutRef: setGap,
  };
  const toggle = (id: string) => {
    const item = p.items.find((i) => i.key === id);
    if (item) p.onToggle(item.key, item.curve);
  };
  const point = p.cursors ? null : (p.pinned ?? p.hover);
  // where the bar's free room can't hold the pinned point, it has a line of its own, as the cursors have
  const lined = !p.cursors && !!p.pinned && pin.lined;
  return (
    <>
      {!p.short && (!!p.title || signals.length > 0) && (
        <div className="pb-plot2d-above" onPointerDown={own}>
          <PlotHead name={p.title || undefined} nameTex={p.titleTex} wholeName signals={signals} onSignal={toggle} />
        </div>
      )}
      {p.children}
      {p.cursors ? (
        <Cursors at={p.cursors} samples={p.samples} spans={p.spans} />
      ) : lined && p.pinned ? (
        <Point r={p.pinned} pinned onUnpin={p.onUnpin} box={pin.box} lined />
      ) : (
        false
      )}
      <div className={`pb-plot2d-bar pb-tile-foot${menu ? " open" : ""}`}>
        <div onPointerDown={own}>{p.short ? <PlotCaption bar={bar} /> : <PlotBar {...bar} />}</div>
        {gap &&
          point &&
          !lined &&
          createPortal(<Point r={point} pinned={!!p.pinned} onUnpin={p.onUnpin} box={pin.box} />, gap, "point")}
        {menu === "more" && (
          <PlotPopover {...hangs} label="More">
            {p.short && signals.length > 0 && <PlotSignalKeys signals={signals} onSignal={toggle} />}
            <FoldedTools level={level} bar={bar} />
            <PlotRow label="Grid">
              <span data-tip="Grid" data-tip-keys="G">
                <Switch label="Grid" checked={p.gridVisible} onChange={p.onGrid} />
              </span>
            </PlotRow>
            <p className="pb-plot-note">
              {`Drag: move. ${p.wheel === "ctrl" ? `${describe("Ctrl")} and the wheel` : "The wheel"}: zoom. ${describe("Ctrl")} drag: a box. Click: pin a point. Double click: fit.`}
            </p>
          </PlotPopover>
        )}
      </div>
    </>
  );
}

/** The cursors: where A and B stand, their distance, and each curve's values there. */
function Cursors({ at, samples, spans }: { at: [number, number]; samples: readonly CursorSample[]; spans: AxisSpans }) {
  return (
    <div className="pb-plot2d-readout cursors">
      <span>A x={readCoord(at[0], spans.x)}</span>
      <span>B x={readCoord(at[1], spans.x)}</span>
      <span>Δx={formatCoord(at[1] - at[0])}</span>
      {Math.abs(at[1] - at[0]) > 1e-12 && <span>1/Δx={formatCoord(1 / (at[1] - at[0]))}</span>}
      {samples.map((s, i) => (
        <span key={i} className="chip">
          <i className="swatch" style={{ background: s.color }} />
          {s.label}:{" "}
          {s.yA !== null && s.yB !== null
            ? `${readCoord(s.yA, s.y2 ? spans.y2 : spans.y)} → ${readCoord(s.yB, s.y2 ? spans.y2 : spans.y)} (Δ ${s.yB - s.yA >= 0 ? "+" : ""}${formatCoord(s.yB - s.yA)})`
            : "–"}
        </span>
      ))}
    </div>
  );
}

/** Whether the pinned readout (`box`) has no room in the bar's free space (`gap`): measured from the widths of its
 *  parts, which are the same in either place, and from the space's, which doesn't depend on what is in it. */
function usePinRoom(gap: HTMLElement | null, on: boolean, pinned: HoverReadout | null) {
  const box = useRef<HTMLDivElement>(null);
  const [lined, setLined] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another point is another width, and a move another node
  useLayoutEffect(() => {
    if (!gap || !on) return;
    const measure = () => {
      const el = box.current;
      if (!el) return;
      const parts = [...el.children] as HTMLElement[];
      const between = parseFloat(getComputedStyle(el).columnGap) || 0;
      setLined(parts.reduce((w, part) => w + part.scrollWidth, between * (parts.length - 1)) > gap.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(gap);
    return () => ro.disconnect();
  }, [gap, on, pinned, lined]);
  return { box, lined: on && lined };
}

/** The pinned or hovered point's readout; a pinned one has a dot before it and × to let it go. */
function Point({
  r,
  pinned,
  onUnpin,
  box,
  lined,
}: {
  r: HoverReadout;
  pinned: boolean;
  onUnpin: () => void;
  box?: RefObject<HTMLDivElement | null>;
  /** On a line of its own over the bar. */
  lined?: boolean;
}) {
  return (
    <div
      ref={box}
      className={`pb-plot2d-readout${pinned ? " pinned" : ""}${lined ? " lined" : ""}`}
      onPointerDown={own}
    >
      {pinned ? (
        <>
          <i className="pb-plot2d-pin-dot" aria-hidden />
          <button
            type="button"
            className="pb-plot2d-pin-clear"
            title="Clear pinned point [Esc]"
            aria-label="Clear pinned point"
            onClick={onUnpin}
          >
            ×
          </button>
        </>
      ) : null}
      {r.label ? <b>{r.label}</b> : null}
      <span>x={readCoord(r.snapX ?? r.dataX, r.spans?.x)}</span>
      <span>y={readCoord(r.snapY ?? r.dataY, r.spans?.y)}</span>
      {r.y2 !== undefined && <span>y2={readCoord(r.y2, r.spans?.y2)}</span>}
      {r.z !== undefined && <span>z={formatCoord(r.z)}</span>}
    </div>
  );
}

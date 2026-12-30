// Plot2D's row above and bar under (bar/): the figure's title and a button for each entry of its legend; under the plot
// Move | Zoom, Fit, Measure and More (the grid, and what the pointer does), the point under the pointer or pinned in the
// bar's free room, and the cursors' readout on its own line over the bar. A short figure (bar/short.ts) has its title
// and bar in one row under the plot, its legend as text in the plot and the legend's buttons in More. Keys from
// shortcuts.toml's plot rows: C, Z, G, A or Home (Plot2D reads them). A preview has none of this: the plot alone, its
// title and legend drawn in it.
import { type ReactNode, type PointerEvent as ReactPointerEvent, useState } from "react";
import { createPortal } from "react-dom";
import { describe } from "../../commands/keys.ts";
import { Switch } from "../../controls/controls.tsx";
import { tipsRef } from "../../menus/tips.ts";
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
  return (
    <>
      {!p.short && (!!p.title || signals.length > 0) && (
        <div className="pb-plot2d-above" onPointerDown={own}>
          <PlotHead name={p.title || undefined} nameTex={p.titleTex} signals={signals} onSignal={toggle} />
        </div>
      )}
      {p.children}
      {p.cursors ? <Cursors at={p.cursors} samples={p.samples} spans={p.spans} /> : false}
      <div className="pb-plot2d-bar">
        <div onPointerDown={own}>
          {p.short ? <PlotCaption name={p.title || undefined} nameTex={p.titleTex} bar={bar} /> : <PlotBar {...bar} />}
        </div>
        {gap && point && createPortal(<Point r={point} pinned={!!p.pinned} onUnpin={p.onUnpin} />, gap, "point")}
        {menu === "more" && (
          <PlotPopover {...hangs} label="More">
            {p.short && signals.length > 0 && <PlotSignalKeys signals={signals} onSignal={toggle} />}
            <FoldedTools level={level} bar={bar} />
            <PlotRow label="Grid">
              <span ref={tipsRef} data-tip="Grid" data-tip-keys="G">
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

/** The pinned or hovered point's readout; a pinned one has a dot before it and × to let it go. */
function Point({ r, pinned, onUnpin }: { r: HoverReadout; pinned: boolean; onUnpin: () => void }) {
  return (
    <div className={`pb-plot2d-readout${pinned ? " pinned" : ""}`} onPointerDown={own}>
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

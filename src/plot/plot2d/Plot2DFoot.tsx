// Plot2D's foot: the tools (pan, box zoom, the A/B cursors, the grid, Home), and the readout beside them: the cursors
// and each curve's values at them, else the pinned or hovered point, else a "?" over the controls' help.
import { describe } from "../../commands/keys.ts";
import { Icon } from "../../icons/Icon.tsx";
import { formatCoord, readCoord } from "../core/interact.ts";
import type { AxisSpans, HoverReadout } from "./types.ts";

/** A curve's or layer's values at cursors A and B. */
export type CursorSample = { label: string; color: string; yA: number | null; yB: number | null; y2?: boolean };

export type Plot2DFootProps = {
  wheel: "always" | "ctrl";
  tool: "pan" | "zoom";
  /** The pan tool. */
  onPan: () => void;
  /** The box zoom tool, or back to pan. */
  onZoom: () => void;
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
};

export function Plot2DFoot(p: Plot2DFootProps) {
  const { tool, cursors, pinned, hover } = p;
  return (
    <div className="pb-plot2d-foot">
      <div className="pb-plot2d-tools" onPointerDown={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={`pb-plot2d-btn${tool === "pan" ? " on" : ""}`}
          title="Pan (drag)"
          aria-label="Pan"
          onClick={p.onPan}
        >
          <Icon name="move" />
        </button>
        <button
          type="button"
          className={`pb-plot2d-btn${tool === "zoom" ? " on" : ""}`}
          title={`Box zoom (drag a rectangle, or ${describe("Ctrl")} drag) [Z]`}
          aria-label="Box zoom"
          onClick={p.onZoom}
        >
          <Icon name="zoom-in" />
        </button>
        <button
          type="button"
          className={`pb-plot2d-btn${cursors ? " on" : ""}`}
          title="Dual measurement cursors A / B [C]"
          onClick={p.onCursors}
        >
          A/B
        </button>
        <button
          type="button"
          className={`pb-plot2d-btn${p.gridVisible ? " on" : ""}`}
          title="Toggle grid [G]"
          onClick={p.onGrid}
        >
          grid
        </button>
        <button
          type="button"
          className={`pb-plot2d-btn${!p.atHome ? " home-dirty" : ""}`}
          title="Reset to scripted view (double-click) [A]"
          aria-label="Home view"
          onClick={p.onHome}
        >
          <Icon name="screen-full" />
        </button>
      </div>
      <div className={`pb-plot2d-readout${cursors ? " cursors" : ""}${pinned ? " pinned" : ""}`}>
        {cursors ? (
          <>
            <span>A x={readCoord(cursors[0], p.spans.x)}</span>
            <span>B x={readCoord(cursors[1], p.spans.x)}</span>
            <span>Δx={formatCoord(cursors[1] - cursors[0])}</span>
            {Math.abs(cursors[1] - cursors[0]) > 1e-12 && (
              <span>1/Δx={formatCoord(1 / (cursors[1] - cursors[0]))}</span>
            )}
            {p.samples.map((s, i) => (
              <span key={i} className="chip">
                <i className="swatch" style={{ background: s.color }} />
                {s.label}:{" "}
                {s.yA !== null && s.yB !== null
                  ? `${readCoord(s.yA, s.y2 ? p.spans.y2 : p.spans.y)} → ${readCoord(s.yB, s.y2 ? p.spans.y2 : p.spans.y)} (Δ ${s.yB - s.yA >= 0 ? "+" : ""}${formatCoord(s.yB - s.yA)})`
                  : "–"}
              </span>
            ))}
          </>
        ) : pinned || hover ? (
          <Point r={pinned ?? hover!} pinned={!!pinned} onUnpin={p.onUnpin} />
        ) : (
          <span className="pb-plot2d-help-tag" aria-label="Plot controls help">
            ?
          </span>
        )}
      </div>
      <div className="pb-plot2d-help" role="note">
        drag pan · {p.wheel === "ctrl" ? "ctrl+wheel" : "wheel"} zoom · ctrl+drag box · click pin · dblclick home
      </div>
    </div>
  );
}

/** The pinned or hovered point's readout; a pinned one has a dot before it and × to let it go. */
function Point({ r, pinned, onUnpin }: { r: HoverReadout; pinned: boolean; onUnpin: () => void }) {
  return (
    <>
      {pinned ? <i className="pb-plot2d-pin-dot" aria-hidden /> : null}
      {r.label ? <b>{r.label}</b> : null}
      <span>x={readCoord(r.snapX ?? r.dataX, r.spans?.x)}</span>
      <span>y={readCoord(r.snapY ?? r.dataY, r.spans?.y)}</span>
      {r.y2 !== undefined && <span>y2={readCoord(r.y2, r.spans?.y2)}</span>}
      {r.z !== undefined && <span>z={formatCoord(r.z)}</span>}
      {pinned ? (
        <button
          type="button"
          className="pb-plot2d-pin-clear"
          title="Clear pinned point [Esc]"
          aria-label="Clear pinned point"
          onClick={onUnpin}
        >
          ×
        </button>
      ) : null}
    </>
  );
}

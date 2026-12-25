// Plot2D's legend: the figure's own entries, else one a labelled curve and layer, each a button that hides and shows
// what it names, in the corner the figure's location names, or the one the plot chose.
import type { Plot2DLayer } from "../layers2d.ts";
import { choosesCorner, type Corner, legendCorner } from "./legend.ts";
import { seriesColor } from "../../theme/drawTokens.ts";
import { TexText, type Interpreter } from "../TexText.tsx";
import { dashOf, PT, resolveColor } from "./style.ts";
import type { Plot2DInput, PlotAxes } from "./types.ts";

export type Plot2DLegendProps = {
  axes: PlotAxes | undefined;
  input: readonly Plot2DInput[];
  layers: readonly Plot2DLayer[];
  /** The keys hidden: `s:<curve>`, `l:<layer>` or `lbl:<label>`. */
  hidden: ReadonlySet<string>;
  interactive: boolean;
  interpreter: Interpreter;
  /** The plot's choice, for a figure that names no place. */
  corner: Corner;
  /** Hides or shows what a key names; `curve` is its curve's index when it is one. */
  onToggle: (key: string, curve?: number) => void;
};

export function Plot2DLegend({
  axes,
  input,
  layers,
  hidden,
  interactive,
  interpreter,
  corner,
  onToggle,
}: Plot2DLegendProps) {
  const legendEntries = axes?.legend?.entries;
  const location = axes?.legend?.location;
  const legendAt = choosesCorner(location) ? corner : legendCorner(location);
  return (
    <div className={`pb-plot2d-legend ${legendAt}${interactive ? " interactive" : ""}`} role="list">
      {legendEntries?.length
        ? legendEntries.map((entry, idx) => {
            const k = `lbl:${entry.label}`;
            return (
              <button
                key={idx}
                type="button"
                role="listitem"
                className={`pb-plot2d-legend-btn${hidden.has(k) ? " off" : ""}`}
                onClick={() => onToggle(k)}
              >
                <svg width="20" height="10" aria-hidden>
                  {entry.patch ? (
                    <rect x="2" y="2" width="16" height="6" fill={entry.patch.color} stroke={entry.patch.strokecolor} />
                  ) : null}
                  {entry.line ? (
                    <line
                      x1="1"
                      y1="5"
                      x2="19"
                      y2="5"
                      stroke={entry.line.color}
                      strokeWidth={Math.max(1, entry.line.linewidth ?? 1.5)}
                      strokeDasharray={dashOf(entry.line.linestyle, 1).join(" ") || undefined}
                    />
                  ) : null}
                  {entry.marker ? (
                    <circle
                      cx="10"
                      cy="5"
                      r="2.6"
                      fill={entry.marker.color}
                      stroke={entry.marker.strokecolor ?? entry.marker.color}
                    />
                  ) : null}
                </svg>
                <TexText text={entry.label} interpreter={axes?.legend?.interpreter ?? interpreter} />
              </button>
            );
          })
        : [
            ...input.map((s, idx) =>
              s.label
                ? {
                    key: `s:${idx}`,
                    sIdx: idx,
                    label: s.label,
                    color: resolveColor(s.color, seriesColor(idx)),
                    scatter: s.mode === "scatter",
                    lw: s.lineWidth,
                    ls: s.lineStyle,
                    marker: s.marker,
                    filled: s.filled,
                  }
                : null,
            ),
            ...layers.map((l, idx) =>
              l.label
                ? {
                    key: `l:${idx}`,
                    sIdx: undefined,
                    label: l.label,
                    color: "color" in l && typeof l.color === "string" ? l.color : seriesColor(idx),
                    scatter: l.kind === "scatter",
                    lw: "linewidth" in l ? l.linewidth : 1.5,
                    ls: "linestyle" in l ? l.linestyle : "solid",
                    marker: "marker" in l ? l.marker : undefined,
                    filled: true,
                  }
                : null,
            ),
          ]
            .filter((item): item is NonNullable<typeof item> => item !== null)
            .map((item) => (
              <button
                key={item.key}
                type="button"
                role="listitem"
                className={`pb-plot2d-legend-btn${hidden.has(item.key) ? " off" : ""}`}
                onClick={() => onToggle(item.key, item.sIdx)}
              >
                <svg width="22" height="10" aria-hidden>
                  {!item.scatter && (
                    <line
                      x1="1"
                      y1="5"
                      x2="21"
                      y2="5"
                      stroke={item.color}
                      strokeWidth={Math.max(1, (item.lw ?? 0.5) * PT)}
                      strokeDasharray={dashOf(item.ls, 1).join(" ") || undefined}
                    />
                  )}
                  {item.marker && (
                    <circle
                      cx="11"
                      cy="5"
                      r="2.6"
                      fill={item.scatter && item.filled !== false ? item.color : "#fff"}
                      stroke={item.color}
                    />
                  )}
                </svg>
                <TexText text={item.label} interpreter={axes?.legend?.interpreter ?? interpreter} />
              </button>
            ))}
    </div>
  );
}

// What Plot2D's legend names: the figure's own entries, else one a labelled curve and layer. An interactive figure has
// a button for each in the row above it (bar/PlotHead.tsx); a preview, which has no bar, has this legend in the plot, in
// the corner the figure's location names, or the one the plot chose: text and marks alone, nothing to press.
import type { ReactNode } from "react";
import type { Plot2DLayer } from "../layers2d.ts";
import { choosesCorner, type Corner, legendCorner } from "./legend.ts";
import { seriesColor } from "../../theme/drawTokens.ts";
import { TexText, type Interpreter } from "../TexText.tsx";
import { dashOf, PT, resolveColor } from "./style.ts";
import type { Plot2DInput, PlotAxes } from "./types.ts";

export type LegendItem = {
  /** What it hides and shows: `s:<curve>`, `l:<layer>` or `lbl:<label>`. */
  key: string;
  /** Its curve's index, when it is one. */
  curve?: number;
  label: string;
  /** How the label is read (TexText). */
  interpreter: Interpreter;
  color: string;
  dash?: number[];
  /** Its mark as the legend in the plot draws it. */
  mark: ReactNode;
  /** The mark says more than the curve's colour and dash (dots or a marker, a patch): what it is of, so that a key
   *  with it is drawn again when it changes. A plain line has none. */
  own?: string;
};

/** A curve's dots: its marker, or a scatter's round one when it names none (style.ts draws it so). */
const dotsOf = (marker: string | undefined, scatter: boolean) =>
  marker === "none" ? undefined : (marker ?? (scatter ? "o" : undefined));

export function legendItems(
  axes: PlotAxes | undefined,
  input: readonly Plot2DInput[],
  layers: readonly Plot2DLayer[],
  interpreter: Interpreter,
): LegendItem[] {
  const read = axes?.legend?.interpreter ?? interpreter;
  const entries = axes?.legend?.entries;
  if (entries?.length)
    return entries.map((entry) => ({
      key: `lbl:${entry.label}`,
      label: entry.label,
      interpreter: read,
      color: entry.line?.color ?? entry.marker?.color ?? entry.patch?.color ?? "currentColor",
      dash: entry.line ? dashOf(entry.line.linestyle, 1) : undefined,
      own: entry.marker || entry.patch ? JSON.stringify([entry.marker, entry.patch, entry.line]) : undefined,
      mark: (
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
      ),
    }));
  return [
    ...input.map((s, idx) =>
      s.label
        ? {
            key: `s:${idx}`,
            curve: idx,
            label: s.label,
            color: resolveColor(s.color, seriesColor(idx)),
            scatter: s.mode === "scatter",
            lw: s.lineWidth,
            ls: s.lineStyle,
            marker: dotsOf(s.marker, s.mode === "scatter"),
            filled: s.filled,
          }
        : null,
    ),
    ...layers.map((l, idx) =>
      l.label
        ? {
            key: `l:${idx}`,
            curve: undefined,
            label: l.label,
            color: "color" in l && typeof l.color === "string" ? l.color : seriesColor(idx),
            scatter: l.kind === "scatter",
            lw: "linewidth" in l ? l.linewidth : 1.5,
            ls: "linestyle" in l ? l.linestyle : "solid",
            marker: dotsOf("marker" in l ? l.marker : undefined, l.kind === "scatter"),
            filled: true,
          }
        : null,
    ),
  ]
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .map((item) => ({
      key: item.key,
      curve: item.curve,
      label: item.label,
      interpreter: read,
      color: item.color,
      dash: item.scatter ? undefined : dashOf(item.ls, 1),
      own: item.marker
        ? JSON.stringify([item.marker, item.filled, item.scatter, item.color, item.lw, item.ls])
        : undefined,
      mark: (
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
      ),
    }));
}

/** The legend in a preview's plot, or a short figure's; a tile's on its title's line (TileHead). */
export function Plot2DLegend({
  items,
  hidden,
  location,
  corner,
  beside,
}: {
  items: readonly LegendItem[];
  hidden: ReadonlySet<string>;
  /** The figure's `legend.location`. */
  location?: string;
  /** The plot's choice, for a figure that names no place. */
  corner?: Corner;
  /** On the title's line: whether it fits there (it takes no room and is not seen where it doesn't). */
  beside?: boolean;
}) {
  const legendAt =
    beside !== undefined
      ? beside
        ? "beside"
        : "beside away"
      : choosesCorner(location)
        ? (corner ?? "ne")
        : legendCorner(location);
  return (
    <div className={`pb-plot2d-legend ${legendAt}`} role="list" aria-hidden={beside === false || undefined}>
      {items.map((item, idx) => (
        <span key={idx} role="listitem" className={`pb-plot2d-entry${hidden.has(item.key) ? " off" : ""}`}>
          {item.mark}
          <TexText text={item.label} interpreter={item.interpreter} />
        </span>
      ))}
    </div>
  );
}

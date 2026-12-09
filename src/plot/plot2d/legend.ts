// Where Plot2D's legend goes, and whether it has one.
import type { Plot2DLayer } from "../layers2d.ts";
import type { PlotAxes } from "./types.ts";

const LEGEND_CLASS: Record<string, string> = {
  northeast: "ne",
  northwest: "nw",
  southeast: "se",
  southwest: "sw",
  north: "n",
  south: "s",
  east: "e",
  west: "w",
  best: "ne",
  outside: "ne",
  rt: "ne",
  lt: "nw",
  rb: "se",
  lb: "sw",
  ct: "n",
  cb: "s",
  rc: "e",
  lc: "w",
};

/** Whether the figure has a legend: its own entries, or one asked for or implied by a label, with something drawn. */
export function legendShown(
  axes: PlotAxes | undefined,
  labels: readonly string[],
  curves: number,
  layers: readonly Plot2DLayer[],
): boolean {
  const legendLabels = axes?.legend?.labels;
  return Boolean(
    axes?.legend?.entries?.length ||
      (axes?.legend?.show !== false &&
        (axes?.legend?.show === true || labels.some(Boolean) || layers.some((l) => l.label)) &&
        (curves > 0 || layers.length > 0) &&
        (labels.some(Boolean) || Boolean(legendLabels?.length) || layers.some((l) => Boolean(l.label)))),
  );
}

/** The corner class of a legend location (the plot library's names, and its short ones); northeast if unknown. */
export const legendCorner = (location?: string) => LEGEND_CLASS[(location ?? "northeast").toLowerCase()] ?? "ne";

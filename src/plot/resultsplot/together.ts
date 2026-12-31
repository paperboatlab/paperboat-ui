// A figure of several plots, one under the other, as a plot for each variable of the runs compared: More under any of
// them, and Copy picture, export the whole figure. Each plot joins it with what it draws (ResultsPlot's `partOf`).
import type { SvgAxis, SvgFigure, SvgSeries } from "../../results/svg.ts";
import type { Drawn } from "./model.ts";
import type { CsvPlot } from "./shownCsv.ts";
import type { ResultsInput } from "./traces.ts";

/** What a plot of a figure gives of itself to an export, as it is drawn now. */
export type PlotPart = {
  element: Element;
  /** What the picture writes over its lane. */
  title: string;
  csv?: CsvPlot;
  /** Its files, with their names. */
  files: readonly { results: ResultsInput; label: string }[];
  drawn: readonly Drawn[];
  figure: () => SvgFigure | null;
};

export class PlotFigure {
  #parts = new Set<() => PlotPart | null>();

  /** Takes a plot in; the function returned takes it out. */
  join(part: () => PlotPart | null): () => void {
    this.#parts.add(part);
    return () => void this.#parts.delete(part);
  }

  /** The plots' parts in their order on the page. */
  parts(): PlotPart[] {
    return [...this.#parts]
      .flatMap((part) => part() ?? [])
      .sort((a, b) => (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }
}

/** The plots' figures as one, a lane each under its title, over one time axis. The legend is the files', each in the
 * colour it has in every plot: the titles say what the lanes are. */
export function stacked(parts: readonly PlotPart[]): SvgFigure | null {
  const made = parts.flatMap((part) => {
    const figure = part.figure();
    return figure ? [{ part, figure }] : [];
  });
  if (!made.length) return null;
  const axes: SvgAxis[] = [];
  const series: SvgSeries[] = [];
  const legend = new Map<string, SvgFigure["legend"][number]>();
  let lanes = 0;
  for (const { part, figure } of made) {
    const before = axes.length;
    axes.push(...figure.axes.map((a, i) => ({ ...a, lane: lanes + a.lane, title: i ? undefined : part.title })));
    series.push(...figure.series.map((s) => ({ ...s, axis: s.axis + before })));
    lanes += Math.max(1, ...figure.axes.map((a) => a.lane + 1));
    for (const { trace, slot, dash } of part.drawn) {
      const label = part.files[trace.file]?.label;
      if (label !== undefined && !legend.has(label)) legend.set(label, { label, unit: "", slot, dash });
    }
  }
  const first = made[0].figure;
  const from = Math.min(...made.map((m) => m.figure.x.range[0]));
  const to = Math.max(...made.map((m) => m.figure.x.range[1]));
  return { ...first, x: { ...first.x, range: [from, to] }, axes, series, legend: [...legend.values()] };
}

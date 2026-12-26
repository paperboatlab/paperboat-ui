// ResultsPlot's legend (the mockup's, under the plot): each shown signal's line, name, id and unit (and "hold" for
// stairs), but not x–y's x axis, which is no curve; a press hides or shows one, its unit picks a display unit. With
// files compared: a chip each (its line, solid or dashed; its name; *bit-identical* when its tables' hashes match the
// first file's), a press hides or shows it, × takes it out; and Δ, the difference traces.
import type { ReactNode } from "react";
import { seriesColor } from "../../theme/drawTokens.ts";
import { RemoveKey } from "../../controls/Key.tsx";
import { MenuKey } from "../../menus/Menu.tsx";
import { type Drawn, dashOf, type PlotView } from "./model.ts";
import type { Trace } from "./traces.ts";
import { displayChoices, shownUnit } from "./units.ts";

export type LegendFile = { label: string; shown: boolean; identical: boolean | null; edited?: ReactNode };

export function ResultsLegend({
  view,
  onView,
  drawn,
  traces,
  files,
  onFile,
  onRemove,
  diff,
  onDiff,
}: {
  view: PlotView;
  onView: (v: PlotView) => void;
  drawn: readonly Drawn[];
  traces: readonly Trace[];
  files: readonly LegendFile[];
  onFile: (i: number) => void;
  onRemove?: (i: number) => void;
  diff: boolean;
  onDiff?: () => void;
}) {
  const hide = (id: string) =>
    onView({
      ...view,
      hidden: view.hidden.includes(id) ? view.hidden.filter((h) => h !== id) : [...view.hidden, id],
    });
  const unitOf = (id: string, unit: string) => onView({ ...view, displayUnits: { ...view.displayUnits, [id]: unit } });
  // x–y's first trace drawn is its x axis, named there: a signal with no curve of its own has no entry (a press on it
  // would make the next the axis). A vector's other elements are curves, so it keeps its entry.
  const [x, ...curves] = view.mode === "xy" ? drawn.filter((d) => !d.diff) : [];
  const axis = x?.trace.signal.id;
  const noEntry = curves.some((d) => d.trace.signal.id === axis) ? undefined : axis;
  return (
    <div className="pb-results-legend" onPointerDown={(e) => e.stopPropagation()}>
      {view.signals.map((id, slot) => {
        const trace = traces.find((t) => t.file === 0 && t.signal.id === id);
        if (!trace || id === noEntry) return null;
        const s = trace.signal;
        const hidden = view.hidden.includes(id);
        const unit = shownUnit(trace.unit, view.displayUnits[id]);
        const choices = displayChoices(trace.unit);
        return (
          <span key={id} className={`pb-results-entry${hidden ? " off" : ""}`}>
            <button
              type="button"
              aria-pressed={!hidden}
              title={hidden ? "Show it" : "Hide it"}
              onClick={() => hide(id)}
            >
              <i className="pb-results-swatch" style={{ borderColor: seriesColor(slot) }} />
              {s.name ?? s.id}
            </button>
            <span className="u">
              {s.name && s.name !== s.id ? `${s.id} · ` : ""}
              {choices.length > 1 ? (
                <MenuKey
                  plain
                  menu="Unit"
                  label={`Show ${s.name ?? s.id} in`}
                  className="pb-results-unit"
                  title="Show it in another unit"
                  items={choices.map((u) => ({ id: u, label: u, checked: u === unit, run: () => unitOf(id, u) }))}
                >
                  {unit}
                </MenuKey>
              ) : (
                unit
              )}
              {trace.style === "hold" ? " · hold" : ""}
            </span>
          </span>
        );
      })}
      {files.length > 1 && (
        <span className="pb-results-files">
          {files.map((f, i) => (
            <span key={i} className={`pb-results-chip${f.shown ? "" : " off"}`}>
              <button
                type="button"
                aria-pressed={f.shown}
                title={f.shown ? "Hide it" : "Show it"}
                onClick={() => onFile(i)}
              >
                <svg width="16" height="4" aria-hidden>
                  <line x1="0" y1="2" x2="16" y2="2" strokeDasharray={dashOf(i).join(" ") || undefined} />
                </svg>
                {f.label}
              </button>
              {f.identical && <span className="tag">bit-identical</span>}
              {f.edited}
              {i > 0 && onRemove && <RemoveKey label={`Stop comparing ${f.label}`} onClick={() => onRemove(i)} />}
            </span>
          ))}
          {onDiff && (
            <button
              type="button"
              className="key sm quiet"
              aria-pressed={diff}
              title="The difference of each compared file from the first"
              onClick={onDiff}
            >
              Δ difference
            </button>
          )}
        </span>
      )}
      {drawn.length === 0 && view.signals.length > 0 && <span className="u">All hidden</span>}
    </div>
  );
}

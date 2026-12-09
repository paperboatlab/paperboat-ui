// The signal picker (Results format, "A signal picker from the manifest"): the file's signals as a tree by `path`, a
// search over name, id, path and unit, each with its unit and size (rows); a check shows or takes away a signal.
import { useState } from "react";
import type { Results } from "../../results/resultsRead.ts";
import { type PlotView, pickerRows } from "./model.ts";

export function ResultsPicker({
  results,
  view,
  onView,
}: {
  results: Results;
  view: PlotView;
  onView: (v: PlotView) => void;
}) {
  const [query, setQuery] = useState("");
  const rows = pickerRows(results, query);
  const toggle = (id: string) => {
    const on = view.signals.includes(id);
    onView({
      ...view,
      signals: on ? view.signals.filter((s) => s !== id) : [...view.signals, id],
      hidden: view.hidden.filter((s) => s !== id),
    });
  };
  return (
    <div className="pb-results-picker">
      <div className="well">
        <input
          type="search"
          placeholder="Search signals"
          aria-label="Search signals"
          value={query}
          // biome-ignore lint/a11y/noAutofocus: the picker opens to its search
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <ul aria-label="Signals">
        {rows.map((row) =>
          row.kind === "group" ? (
            <li key={`g:${row.path}`} className="group" style={{ paddingLeft: row.depth * 14 + 6 }}>
              {row.name}
            </li>
          ) : (
            <li key={row.signal.id} style={{ paddingLeft: row.depth * 14 + 6 }}>
              <label>
                <input
                  type="checkbox"
                  checked={view.signals.includes(row.signal.id)}
                  onChange={() => toggle(row.signal.id)}
                />
                <span className="name">{row.signal.name ?? row.name}</span>
                <span className="id">{row.signal.id}</span>
                <span className="unit">{row.signal.unit ?? ""}</span>
                <span className="size">{row.rows === undefined ? "" : row.rows.toLocaleString("en")}</span>
              </label>
            </li>
          ),
        )}
        {!rows.length && <li className="none">No signal matches</li>}
      </ul>
    </div>
  );
}

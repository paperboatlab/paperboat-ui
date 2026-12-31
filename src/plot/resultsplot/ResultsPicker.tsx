// The signal picker (Results format, "A signal picker from the manifest"): the file's signals as a tree by `path`, a
// search over name, id, path and unit, each with its unit and size (rows); a check shows or takes away a signal.
import { useState } from "react";
import { listKeys } from "../bar/listKeys.ts";
import { respells, type ResultsInput } from "./traces.ts";
import { type PlotView, pickerRows } from "./model.ts";
import type { ResultsSignal } from "../../results/resultsRead.ts";

export function ResultsPicker({
  results,
  view,
  onView,
}: {
  results: ResultsInput;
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
    // biome-ignore lint/a11y/noStaticElementInteractions: ↓ ↑ from the search go into the list of checks
    <div className="pb-results-picker" onKeyDown={listKeys}>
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
                <span className="id">{respells(row.signal) ? "" : row.signal.id}</span>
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

/** One signal of a results file, chosen: the picker's tree and search, each row a choice (`value` its id). It sits
 *  in a card, among other fields, so it takes no focus of its own. */
export function SignalPicker({
  results,
  value,
  onPick,
}: {
  results: ResultsInput;
  value?: string;
  onPick: (signal: ResultsSignal) => void;
}) {
  const [query, setQuery] = useState("");
  const rows = pickerRows(results, query);
  // the id, unless the row already says it: as its name, or as its name under its groups
  const more = (signal: ResultsSignal, leaf: string) => {
    const { id, name, path } = signal;
    return respells(signal) || id === (name ?? leaf) || (id === (path ?? id) && (name ?? leaf) === leaf) ? "" : id;
  };
  const size = (s: ResultsSignal, n?: number) => {
    if (n === undefined) return "";
    const each = s.shape?.length ? ` × ${s.shape.join(" × ")}` : "";
    return `${n.toLocaleString("en")}${each}`;
  };
  return (
    <div className="pb-results-picker">
      <div className="well">
        <input
          type="search"
          placeholder="Find a signal"
          aria-label="Find a signal"
          value={query}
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
              <button
                type="button"
                data-signal={row.signal.id}
                aria-pressed={value === row.signal.id}
                onClick={() => onPick(row.signal)}
              >
                <span className="name">{row.signal.name ?? row.name}</span>
                <span className="id">{more(row.signal, row.name)}</span>
                <span className="unit">{row.signal.unit ?? ""}</span>
                <span className="size">{size(row.signal, row.rows)}</span>
              </button>
            </li>
          ),
        )}
        {!rows.length && <li className="none">No signal matches</li>}
      </ul>
    </div>
  );
}

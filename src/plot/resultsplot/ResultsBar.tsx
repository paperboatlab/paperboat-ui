// ResultsPlot's bar (the mockup's): the mode (time, x–y, fft), the cursors, the zoom and pan tools and Home, then at
// the right the signals (the picker), + compare and ⋯ (axes or lanes, the grid, the file's saved views, Save view;
// the Export items join it in stage 8). Keys from shortcuts.toml's plot rows: C, Z, G, A or Home.
import { useRef, useState } from "react";
import { Segmented } from "../../controls/controls.tsx";
import { Key } from "../../controls/Key.tsx";
import { Popover } from "../../dialogs/Popover.tsx";
import { type MenuEntry, MenuKey } from "../../menus/Menu.tsx";
import type { TomlTable } from "../../pbr/manifest.ts";
import type { Results } from "../../results/resultsRead.ts";
import type { PlotLayout, PlotMode, PlotView } from "./model.ts";
import { ResultsPicker } from "./ResultsPicker.tsx";

export type ResultsBarProps = {
  results: Results;
  view: PlotView;
  onView: (v: PlotView) => void;
  mode: PlotMode;
  onMode: (m: PlotMode) => void;
  cursors: boolean;
  onCursors: () => void;
  tool: "pan" | "zoom";
  onTool: (t: "pan" | "zoom") => void;
  atHome: boolean;
  onHome: () => void;
  layout: PlotLayout;
  onLayout: (l: PlotLayout) => void;
  grid: boolean;
  onGrid: () => void;
  /** The file's saved views, to show one. */
  views: readonly TomlTable[];
  onApplyView: (v: TomlTable) => void;
  onSaveView?: () => void;
  onCompare?: () => void;
};

export function ResultsBar(p: ResultsBarProps) {
  const [picking, setPicking] = useState(false);
  const pickKey = useRef<HTMLSpanElement>(null);
  const time = p.mode === "time";
  const more: MenuEntry[] = [
    { id: "axes", label: "An axis per unit", checked: p.layout === "axes", run: () => p.onLayout("axes") },
    { id: "lanes", label: "A lane per unit", checked: p.layout === "lanes", run: () => p.onLayout("lanes") },
    { id: "grid", label: "Grid", shortcut: "G", checked: p.grid, run: p.onGrid },
  ];
  if (p.views.length || p.onSaveView) more.push("-", { group: "Views" });
  p.views.forEach((v, i) => {
    more.push({
      id: `view-${i}`,
      label: typeof v.name === "string" ? v.name : `View ${i + 1}`,
      checked: p.view.name !== undefined && p.view.name === v.name,
      run: () => p.onApplyView(v),
    });
  });
  if (p.onSaveView) more.push({ id: "save-view", label: "Save view", run: p.onSaveView });
  return (
    <div className="pb-results-bar" onPointerDown={(e) => e.stopPropagation()}>
      <Segmented
        label="Mode"
        size="sm"
        value={p.mode}
        onChange={p.onMode}
        options={[
          { value: "time", label: "time" },
          { value: "xy", label: "x–y", hint: "The first signal against the others" },
          { value: "fft", label: "fft", hint: "Each signal's spectrum over the span shown" },
        ]}
      />
      <span className="pb-results-sep" aria-hidden>
        ·
      </span>
      <Key
        size="sm"
        kind="quiet"
        aria-pressed={p.cursors}
        disabled={!time}
        title="Two cursors, A and B, with their deltas (C)"
        onClick={p.onCursors}
      >
        cursors
      </Key>
      <Key
        size="sm"
        kind="quiet"
        icon="zoom-in"
        aria-pressed={p.tool === "zoom"}
        title="Box zoom: drag a box, or Ctrl drag (Z)"
        onClick={() => p.onTool(p.tool === "zoom" ? "pan" : "zoom")}
      >
        zoom
      </Key>
      <Key
        size="sm"
        kind="quiet"
        icon="move"
        aria-pressed={p.tool === "pan"}
        title="Pan: drag; the wheel zooms"
        onClick={() => p.onTool("pan")}
      >
        pan
      </Key>
      <Key
        size="sm"
        kind="quiet"
        icon="screen-full"
        round
        label="Home: all the data (A, or a double click)"
        title="Home: all the data (A, or a double click)"
        className={p.atHome ? undefined : "pb-results-away"}
        onClick={p.onHome}
      />
      <span className="pb-results-grow" />
      <span ref={pickKey} className="pb-results-pick">
        <Key
          size="sm"
          kind="quiet"
          icon="chevron-down"
          aria-haspopup="dialog"
          aria-expanded={picking}
          title="The signals shown"
          onClick={() => setPicking((o) => !o)}
        >
          signals
        </Key>
      </span>
      {picking && (
        <Popover anchor={pickKey} label="Signals" align="end" onClose={() => setPicking(false)}>
          <ResultsPicker results={p.results} view={p.view} onView={p.onView} />
        </Popover>
      )}
      {p.onCompare && (
        <Key size="sm" kind="quiet" icon="add" title="Compare with another results file" onClick={p.onCompare}>
          compare
        </Key>
      )}
      <MenuKey menu="More" items={more} size="sm" kind="quiet" icon="kebab-vertical" round label="More" align="end" />
    </div>
  );
}

// ResultsPlot's bar (the mockup's): the mode (time, x–y, fft), the cursors, the zoom and pan tools and Home, then at
// the right the signals (the picker; neither it nor the mode where the app chooses them), + compare and ⋯ (axes or lanes, the grid, the file's saved views, Save view,
// then Export › and Import ›, ResultsExport.tsx). Keys from shortcuts.toml's plot rows: C, Z, G, A or Home. A live run adds
// its status, freeze (F) and the trigger (T) after Home, and its window (the last seconds, or the whole run) in ⋯.
import { type ReactNode, useRef, useState } from "react";
import { describe } from "../../commands/keys.ts";
import { Segmented } from "../../controls/controls.tsx";
import { Key } from "../../controls/Key.tsx";
import { Popover } from "../../dialogs/Popover.tsx";
import { type MenuEntry, MenuKey } from "../../menus/Menu.tsx";
import type { TomlTable } from "../../pbr/manifest.ts";
import type { LiveSpan, LiveStatus, LiveTrigger } from "./live.ts";
import type { PlotLayout, PlotMode, PlotView } from "./model.ts";
import { ResultsPicker } from "./ResultsPicker.tsx";
import type { ResultsInput } from "./traces.ts";

/** A live run's controls in the bar. */
export type LiveBar = {
  status: LiveStatus;
  frozen: boolean;
  onFreeze: () => void;
  trigger?: LiveTrigger;
  onTrigger: (t: LiveTrigger | undefined) => void;
  /** The shown signals a trigger can watch. */
  sources: readonly { id: string; label: string }[];
  span: LiveSpan;
  window: number;
  onSpan: (s: LiveSpan) => void;
};

export type ResultsBarProps = {
  results: ResultsInput;
  view: PlotView;
  /** A choice in the Signals picker; without it, no picker (the app chooses what is shown). */
  onView?: (v: PlotView) => void;
  mode: PlotMode;
  /** Without it, no mode switch (the app's mode). */
  onMode?: (m: PlotMode) => void;
  cursors: boolean;
  onCursors: () => void;
  tool: "pan" | "zoom";
  onTool: (t: "pan" | "zoom") => void;
  /** As the plot's: the hint says whether its wheel takes Ctrl. */
  wheel?: "always" | "ctrl";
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
  live?: LiveBar;
  /** The file's Edited chip, at the head of the right-hand keys. */
  edited?: ReactNode;
  /** ⋯ › Export and Import (ResultsExport.tsx). */
  exports?: readonly MenuEntry[];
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
  const live = p.live;
  if (live)
    more.push(
      "-",
      { group: "Live" },
      {
        id: "tracking",
        label: `The last ${live.window} s`,
        checked: live.span === "tracking",
        run: () => live.onSpan("tracking"),
      },
      {
        id: "squishing",
        label: "The whole run",
        checked: live.span === "squishing",
        run: () => live.onSpan("squishing"),
      },
    );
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
  if (p.exports?.length) more.push("-", ...p.exports);
  return (
    <div className="pb-results-bar" onPointerDown={(e) => e.stopPropagation()}>
      {p.onMode && (
        <>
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
        </>
      )}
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
        title={`Box zoom: drag a box, or ${describe("Ctrl")} drag (Z)`}
        onClick={() => p.onTool(p.tool === "zoom" ? "pan" : "zoom")}
      >
        zoom
      </Key>
      <Key
        size="sm"
        kind="quiet"
        icon="move"
        aria-pressed={p.tool === "pan"}
        title={`Pan: drag; ${p.wheel === "ctrl" ? describe("Ctrl") : "the"} wheel zooms`}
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
      {live && <LiveKeys live={live} time={time} />}
      <span className="pb-results-grow" />
      {p.edited}
      {p.onView && (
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
      )}
      {picking && p.onView && (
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

/** A live run's status, freeze and the trigger's menu. */
function LiveKeys({ live, time }: { live: LiveBar; time: boolean }) {
  const t = live.trigger;
  const set = (patch: Partial<LiveTrigger>) => {
    const source = t?.source ?? live.sources[0]?.id;
    if (source) live.onTrigger({ level: 0, ...t, source, ...patch });
  };
  const items: MenuEntry[] = [
    { id: "off", label: "No trigger", checked: !t, run: () => live.onTrigger(undefined) },
    { id: "rising", label: "Rising edge", checked: !!t && t.edge !== "falling", run: () => set({ edge: "rising" }) },
    { id: "falling", label: "Falling edge", checked: t?.edge === "falling", run: () => set({ edge: "falling" }) },
    {
      id: "single",
      label: "Once (single)",
      checked: !!t?.single,
      disabled: !t,
      run: () => set({ single: !t?.single || undefined }),
    },
  ];
  if (live.sources.length) {
    items.push("-", { group: "On" });
    for (const s of live.sources)
      items.push({ id: `on-${s.id}`, label: s.label, checked: t?.source === s.id, run: () => set({ source: s.id }) });
  }
  return (
    <>
      <span className={`pb-results-status ${live.status}`} title="The live run">
        {live.status}
      </span>
      <Key
        size="sm"
        kind="quiet"
        aria-pressed={live.frozen}
        disabled={!time || live.status === "result"}
        title="Freeze: hold the window; again to follow the run (F)"
        onClick={live.onFreeze}
      >
        freeze
      </Key>
      <MenuKey
        menu="Trigger"
        items={items}
        size="sm"
        kind="quiet"
        icon="chevron-down"
        aria-pressed={!!t}
        disabled={!time}
        title="Trigger: hold the window at an edge of a signal (T); drag its level at the right"
        align="start"
      >
        trigger
      </MenuKey>
    </>
  );
}

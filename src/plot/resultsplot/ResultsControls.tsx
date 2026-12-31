// ResultsPlot's row above and bar under (bar/): the signals' keys (their unit's choices behind a caret), Add signal (the
// picker; neither where the app chooses them), Compare and the Edited chip above the plot; under it the view (where the
// app doesn't choose it), a live run's Freeze, time shown and trigger, Move | Zoom, Fit, Measure and More (the grid, an
// axis or a lane per unit, the file's saved views, Save view, then Export and Import, ResultsExport.tsx). A short plot
// (bar/short.ts) has the run's state, the Edited chip and the bar in one row under it, its signals as a line of text,
// and their keys, Add signal and Compare in More. Keys from shortcuts.toml's plot rows: C, Z, G, A or Home; a live
// run's F and T.
import { type ReactNode, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Segmented, Switch } from "../../controls/controls.tsx";
import { Key } from "../../controls/Key.tsx";
import { Icon } from "../../icons/Icon.tsx";
import { type MenuEntry, MenuKey } from "../../menus/Menu.tsx";
import type { TomlTable } from "../../pbr/manifest.ts";
import { PlotBar, type PlotBarProps } from "../bar/PlotBar.tsx";
import { PlotCaption } from "../bar/PlotCaption.tsx";
import { PlotHead, PlotLegendLine, type PlotSignal } from "../bar/PlotHead.tsx";
import {
  FoldedTools,
  FoldedView,
  PlotItems,
  PlotPopover,
  PlotRow,
  PlotSignalKeys,
  type TriggerChoice,
  TriggerForm,
  TriggerRows,
  type TriggerValue,
  usePlotMenu,
} from "../bar/PlotMore.tsx";
import type { LiveSpan, LiveStatus, LiveTrigger } from "./live.ts";
import type { Drawn, PlotLayout, PlotMode, PlotView } from "./model.ts";
import { ResultsPicker } from "./ResultsPicker.tsx";
import { respells, type ResultsInput, type Trace } from "./traces.ts";
import { displayChoices, shownUnit } from "./units.ts";

/** A live run's controls. */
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

export type ResultsControlsProps = {
  /** The file; none (a thumbnail, or before there is one): the plot alone, in its place. */
  results: ResultsInput | undefined;
  /** A short plot (bar/short.ts). */
  short: boolean;
  view: PlotView;
  /** A signal hidden, shown or picked; without it, no signals and no Add signal (the app chooses what is shown). */
  onView?: (v: PlotView) => void;
  traces: readonly Trace[];
  drawn: readonly Drawn[];
  mode: PlotMode;
  /** Without it, no view switch (the app's mode). */
  onMode?: (m: PlotMode) => void;
  cursors: boolean;
  onCursors: () => void;
  tool: "pan" | "zoom";
  onTool: (t: "pan" | "zoom") => void;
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
  /** The file's Edited chip. */
  edited?: ReactNode;
  /** More's Export and Import (ResultsExport.tsx). */
  exports?: readonly MenuEntry[];
  /** The plot, between the row and the bar. */
  children: ReactNode;
};

/** The row and the bar's presses are theirs: a canvas node the plot is in doesn't move for them. */
const own = (e: ReactPointerEvent) => e.stopPropagation();

/** The signals' keys: each but x–y's x axis, which is no curve (a press on it would make the next the axis); a
 *  vector's other elements are curves, so it keeps its key. */
export function resultsSignals(
  { view, traces, drawn }: Pick<ResultsControlsProps, "view" | "traces" | "drawn">,
  onUnit: (id: string, unit: string) => void,
): PlotSignal[] {
  const [x, ...curves] = view.mode === "xy" ? drawn.filter((d) => !d.diff) : [];
  const axis = x?.trace.signal.id;
  const noKey = curves.some((d) => d.trace.signal.id === axis) ? undefined : axis;
  return view.signals.flatMap((id, slot) => {
    const trace = traces.find((t) => t.file === 0 && t.signal.id === id);
    if (!trace || id === noKey) return [];
    const s = trace.signal;
    const name = s.name ?? s.id;
    const dash = drawn.find((d) => d.trace.file === 0 && d.trace.signal.id === id)?.dash;
    const unit = shownUnit(trace.unit, view.displayUnits[id]);
    const choices = displayChoices(trace.unit);
    const beside = s.name && s.name !== s.id && !respells(s) ? s.id : "";
    const about = [beside, trace.style === "hold" ? "held" : ""].filter(Boolean);
    return [
      {
        id,
        name,
        color: `var(--series-${(slot % 6) + 1})`,
        dash,
        hidden: view.hidden.includes(id),
        unit: unit || undefined,
        about: about.join(", ") || undefined,
        menu:
          choices.length > 1
            ? {
                name: `Show ${name} in`,
                items: choices.map((u) => ({ id: u, label: u, checked: u === unit, run: () => onUnit(id, u) })),
              }
            : undefined,
      },
    ];
  });
}

export function ResultsControls(p: ResultsControlsProps) {
  const { menu, open, close, hangs } = usePlotMenu();
  const [level, setLevel] = useState(0); // the step the bar took
  const view = p.view;
  const onView = p.onView;
  const hide = (id: string) =>
    onView?.({
      ...view,
      hidden: view.hidden.includes(id) ? view.hidden.filter((h) => h !== id) : [...view.hidden, id],
    });
  const signals = onView
    ? resultsSignals(p, (id, unit) => onView({ ...view, displayUnits: { ...view.displayUnits, [id]: unit } }))
    : [];
  const time = p.mode === "time";
  const live = p.live;
  const t = live?.trigger;
  const trigger: TriggerChoice | undefined =
    live && time
      ? {
          value: t && { edge: t.edge ?? "rising", source: t.source, single: !!t.single },
          sources: live.sources.map((s) => ({ id: s.id, name: s.label })),
          onChange: (next: Partial<TriggerValue> | undefined) => {
            if (!next) {
              live.onTrigger(undefined);
              if (menu === "trigger") close();
              return;
            }
            const source = next.source ?? t?.source ?? live.sources[0]?.id;
            const single = next.single ?? t?.single;
            if (source) live.onTrigger({ level: 0, ...t, ...next, source, single: single || undefined });
          },
        }
      : undefined;
  const bar: PlotBarProps = {
    freeze: live && { on: live.frozen, disabled: !time || live.status === "result", onToggle: live.onFreeze },
    view: p.onMode && {
      value: p.mode,
      options: [
        { value: "time", label: "Time" },
        { value: "xy", label: "X–Y", hint: "The first signal against the others" },
        { value: "fft", label: "Frequency", hint: "Each signal's spectrum over the time shown" },
      ],
      onChange: (m) => p.onMode?.(m as PlotMode),
    },
    span:
      live && p.mode !== "xy"
        ? {
            label: live.span === "tracking" ? `Last ${live.window} s` : "Whole run",
            open: menu === "span",
            onOpen: (key, keyboard) => open("span", key, keyboard),
            items: [
              {
                id: "tracking",
                label: `Last ${live.window} s`,
                checked: live.span === "tracking",
                run: () => live.onSpan("tracking"),
              },
              {
                id: "squishing",
                label: "Whole run",
                checked: live.span === "squishing",
                run: () => live.onSpan("squishing"),
              },
            ],
          }
        : undefined,
    trigger:
      trigger && t
        ? {
            edge: t.edge === "falling" ? "Falling" : "Rising",
            open: menu === "trigger",
            onOpen: (key, keyboard) => open("trigger", key, keyboard),
          }
        : undefined,
    tool: p.tool === "zoom" ? "zoom" : "move",
    onTool: (tool) => p.onTool(tool === "zoom" ? "zoom" : "pan"),
    wheel: p.wheel,
    onFit: p.onHome,
    away: !p.atHome,
    measure: time ? { on: p.cursors, onToggle: p.onCursors } : undefined,
    more: { open: menu === "more", onOpen: (key, keyboard) => open("more", key, keyboard) },
    onFold: setLevel,
  };
  const items: MenuEntry[] = [
    ...(p.views.length || p.onSaveView ? [{ group: "Views" }] : []),
    ...p.views.map((v, i) => ({
      id: `view-${i}`,
      label: typeof v.name === "string" ? v.name : `View ${i + 1}`,
      checked: view.name !== undefined && view.name === v.name,
      run: () => p.onApplyView(v),
    })),
    ...(p.onSaveView ? [{ id: "save-view", label: "Save view", run: p.onSaveView }] : []),
    ...(p.exports ?? []),
  ];
  const head = signals.length > 0 || !!onView || !!p.onCompare || !!p.edited || !!live;
  const results = p.results;
  if (!results)
    return (
      <>
        {false}
        {p.children}
        {false}
      </>
    );
  const compare = p.onCompare && (
    <Key
      size="sm"
      icon="add"
      className="pb-plot-compare"
      data-tip="Compare with another results file"
      onClick={p.onCompare}
    >
      <span>Compare</span>
    </Key>
  );
  return (
    <>
      {p.short && signals.length > 0 && <PlotLegendLine signals={signals} />}
      {!p.short && head && (
        <div className="pb-results-above" onPointerDown={own}>
          <PlotHead
            state={live?.status}
            signals={signals}
            onSignal={hide}
            onAdd={onView && ((key) => open("add", key))}
            addOpen={menu === "add"}
          >
            {compare}
            {p.edited}
          </PlotHead>
        </div>
      )}
      {p.children}
      <div className={`pb-results-bar pb-tile-foot${menu ? " open" : ""}`} onPointerDown={own}>
        {p.short ? (
          <PlotCaption state={live?.status} bar={bar}>
            {p.edited}
          </PlotCaption>
        ) : (
          <PlotBar {...bar} />
        )}
        {menu === "add" && onView && (
          <PlotPopover {...hangs} label="Add signal" byKey size="wide">
            <ResultsPicker results={results} view={view} onView={onView} />
          </PlotPopover>
        )}
        {menu === "span" && bar.span && (
          <PlotPopover {...hangs} label="Time shown" size="narrow">
            <PlotItems label="Time shown" items={bar.span.items} onClose={close} />
          </PlotPopover>
        )}
        {menu === "trigger" && trigger && (
          <PlotPopover {...hangs} label="Trigger">
            <TriggerForm {...trigger} />
          </PlotPopover>
        )}
        {menu === "more" && (
          <PlotPopover {...hangs} label="More">
            {p.short && (signals.length > 0 || onView || compare) && (
              <PlotSignalKeys signals={signals} onSignal={hide} onAdd={onView && (() => open("add"))}>
                {compare}
              </PlotSignalKeys>
            )}
            <FoldedView level={level} view={bar.view} />
            {bar.span && level >= 3 && (
              <PlotRow label="Time shown">
                <MenuKey size="sm" menu="Time shown" items={bar.span.items}>
                  {bar.span.label}
                  <Icon name="chevron-down" className="pb-plot-caret" />
                </MenuKey>
              </PlotRow>
            )}
            <FoldedTools level={level} bar={bar} />
            {trigger && <TriggerRows level={level} trigger={trigger} />}
            <PlotRow label="Grid">
              <span data-tip="Grid" data-tip-keys="G">
                <Switch label="Grid" checked={p.grid} onChange={p.onGrid} />
              </span>
            </PlotRow>
            <PlotRow label="Per unit">
              <Segmented
                size="sm"
                label="Per unit"
                value={p.layout}
                onChange={p.onLayout}
                options={[
                  { value: "axes", label: "Axis", hint: "An axis per unit" },
                  { value: "lanes", label: "Lane", hint: "A lane per unit" },
                ]}
              />
            </PlotRow>
            <hr />
            <PlotItems label="Views and export" items={items} onClose={close} />
          </PlotPopover>
        )}
      </div>
    </>
  );
}

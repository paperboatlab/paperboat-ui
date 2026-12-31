/**
 * The Scope (#37): the study instrument. Several channels over time, one lane per unit, zoom and pan, live or frozen,
 * two cursors with deltas, an edge trigger, xy and fft modes, four draw styles, and the plot's Export.
 *
 * The screen is output only. Above it, the row every plot has (name, state, a key for each signal, Add signal); under
 * it, the bar (bar/PlotHead.tsx, bar/PlotBar.tsx). A short Scope has name, state and bar in one row under its screen,
 * and on the screen its signals as text (bar/short.ts).
 * Settings (mode, window, trigger, draw, hidden, ylog) are the caller's to keep (the Board layout); zoom, cursors and
 * freeze are this view's own and are not saved.
 *
 * Since stage 7 (paperboat-ui#307) its screen is ResultsPlot in live mode (`screen`): the channels are a live source
 * (source.ts) that grows as their version ticks, and ResultsPlot follows it (the window, the trigger, a replay's
 * playhead), draws it and takes the pointer. The Scope keeps its props (`ScopeChannel`, `ScopeSettings`) and its chrome:
 * the cursor readout and a short Scope's legend (ScopeReadouts.tsx), More, the time shown and Add signal
 * (ScopeMenus.tsx) and the cursors' copy (save.ts).
 *
 * Its More › Export is the plot's (stage 11 of the Results format: ResultsExport.tsx, the same in every app): CSV, MAT, the
 * picture as PNG or SVG, and Copy picture (Ctrl Shift C). A live source isn't a results file, so the plot's Results
 * items aren't there: an app that keeps the run's results whole offers Save results… in their place (`saveResults`).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { valueAt } from "../../scope/math.ts";
import { PlotBar, type PlotBarProps } from "../bar/PlotBar.tsx";
import { PlotCaption } from "../bar/PlotCaption.tsx";
import { PlotHead, type PlotSignal } from "../bar/PlotHead.tsx";
import { PlotPopover, TriggerForm, type TriggerValue, usePlotMenu } from "../bar/PlotMore.tsx";
import { PlotNow } from "../bar/PlotNow.tsx";
import { useShort } from "../bar/short.ts";
import { plotValues } from "../bar/values.ts";
import { formatCoord as fmt, readCoord } from "../core/interact.ts";
import { isCopyPicture } from "../core/keys.ts";
import type { ResultsSave } from "../ResultsExport.tsx";
import type { LiveStatus } from "../resultsplot/live.ts";
import type { ScreenHandle } from "../resultsplot/screen.ts";
import { axisUnits } from "../resultsplot/model.ts";
import { ResultsPlot } from "../ResultsPlot.tsx";
import { copyText } from "../../plainHttp.ts";
import { scopePeaks, type Shown } from "./data.ts";
import { cursorLines } from "./save.ts";
import { ScopeAddSignal, ScopeMore, ScopeSpan } from "./ScopeMenus.tsx";
import { ScopeCursorReadout, ScopeLegend } from "./ScopeReadouts.tsx";
import { ScopeSource } from "./source.ts";
import { dashOf, lastOf } from "./traces.ts";
import type { ScopeChannel as Channel, ScopeMode, ScopeSettings, ScopeTool, TapPort } from "./types.ts";
import { scopeWidget } from "./scopeWidget.ts";

export type { DrawStyle, ScopeMode, ScopeSettings, ScopeTool, TimeSpanMode, Trigger } from "./types.ts";

const VIEWS = [
  { value: "time", label: "Time" },
  { value: "xy", label: "X–Y", hint: "The first signal against the others" },
  { value: "fft", label: "Frequency", hint: "Each signal's spectrum over the time shown" },
];
const LASTS = [2, 5, 10]; // the time shown's choices, s

/** More › Export › Save results…: the app writes the run's results whole (Simplicial's engine, from what it kept), of this
 * scope's signals; `range` is the time span shown, null in xy and fft. */
export type ScopeSaveResults = {
  shortcut?: string;
  disabled?: boolean;
  why?: string;
  run: (range: [number, number] | null) => void;
};

type Props = {
  name: string;
  channels: readonly Channel[];
  /** Ticks when the channels' samples change (the trace store's version). */
  version: number;
  /** A running source: follow it. False shows a finished result (a check in Articula, a stopped run). */
  live: boolean;
  /** At a replay's playhead (the channels cut there): a time window slides with it, as it does along a live run. */
  replay?: boolean;
  settings: ScopeSettings;
  onSettings?: (next: ScopeSettings) => void;
  /** A Board's Normal or Compact tile: no pointer on the screen, and the view and the time shown are in More. A bar
      too narrow for its keys folds them into More at any size. */
  small?: boolean;
  /** What waits to be plotted before the first sample: its inputs' names. */
  placeholder?: string;
  taps?: readonly TapPort[];
  onTap?: (id: string) => void;
  /** More › Export: each file written by the app where the user says (the plot's `save`); without it, a download. */
  save?: ResultsSave;
  home?: string;
  /** What an export did, or why it failed: for the app's toast. */
  onNotice?: (text: string, failed?: boolean) => void;
  saveResults?: ScopeSaveResults;
};

export function Scope({
  name,
  channels,
  version,
  live,
  replay = false,
  settings,
  onSettings,
  small = false,
  placeholder,
  taps,
  onTap,
  save,
  home,
  onNotice,
  saveResults,
}: Props) {
  const mode = settings.mode ?? "time";
  const hidden = useMemo(() => new Set(settings.hidden ?? []), [settings.hidden]);
  const set = (patch: Partial<ScopeSettings>) => onSettings?.({ ...settings, ...patch });
  // Every channel keeps its slot (colour, line) when others hide: k is its place in `channels`.
  const shown: Shown[] = channels.map((c, k) => ({ c, k })).filter(({ c }) => !hidden.has(c.id));
  const unitsOn = (of: readonly Shown[]) => axisUnits(of.map(({ c }) => ({ unit: c.unit ?? "" })));
  const units = [...new Set(unitsOn(shown))];
  /** In time, one lane per unit, top first (REBRAND: the Scope in lanes). */
  const lanes = mode === "time" ? Math.max(1, units.length) : 1;

  const [cursors, setCursors] = useState<[number, number] | null>(null);
  const [tool, setTool] = useState<ScopeTool>(settings.tool ?? "pan");
  const { menu, open: openMenu, close: closeMenu, hangs } = usePlotMenu();
  const [values] = useState(plotValues);
  const [level, setLevel] = useState(0); // the step the bar took
  /** The live state as the screen has it: following, held, armed or fired. */
  const [plotStatus, setPlotStatus] = useState<LiveStatus>("live");
  const frame = useRef<HTMLElement>(null);
  const screen = useRef<ScreenHandle | null>(null);
  const short = useShort(frame);
  const timeSpanMode = settings.timeSpanMode ?? (settings.window ? "tracking" : "squishing");

  // The channels as a live source, made current on each render (their version ticks one).
  const source = useRef<ScopeSource | null>(null);
  source.current ??= new ScopeSource();
  const results = source.current.sync(channels, live, replay, name);

  const frozen = live && plotStatus === "frozen";
  const status = !live ? (channels.length ? "result" : "idle") : plotStatus;

  // ---- Fit and freeze: the screen's ----
  const autoscale = () => screen.current?.home();
  // A new run follows again: a pan or zoom on the last one's result doesn't hold it frozen.
  useEffect(() => {
    if (live) screen.current?.home();
  }, [live]);

  const toggleCursors = () => {
    const u = screen.current?.plot();
    if (cursors || !u) return setCursors(null);
    const a = u.scales.x.min ?? 0,
      b = u.scales.x.max ?? 1;
    setCursors([a + (b - a) / 3, a + (2 * (b - a)) / 3]);
  };
  const toggleFreeze = () => screen.current?.toggleFreeze();
  const toggleGrid = () => set({ grid: settings.grid === false ? true : false });
  const toggleZoom = () => setTool((t) => (t === "zoom" ? "pan" : "zoom"));
  /** The trigger's chip, or More where the bar has none. */
  const triggerAnchor = () =>
    [".pb-plot-trigger", ".pb-plot-morekey"]
      .map((q) => frame.current?.querySelector<HTMLElement>(q))
      .find((el) => el && el.offsetParent !== null) ?? frame.current;
  const onKey = (e: ReactKeyboardEvent) => {
    if ((e.target as Element).closest("input, select, button")) return;
    if (isCopyPicture(e)) {
      e.preventDefault();
      e.stopPropagation();
      screen.current?.copyPicture();
      return;
    }
    const k = e.key.toLowerCase();
    if (k === "f") toggleFreeze();
    else if (k === "c") toggleCursors();
    else if (k === "t") openMenu("trigger", triggerAnchor(), true, frame.current);
    else if (k === "a") autoscale();
    else if (k === "g") toggleGrid();
    else if (k === "z") toggleZoom();
    else if (k === "escape") {
      if (tool === "zoom") setTool("pan");
      closeMenu();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // ---- Readouts ----
  /** Each shown channel's highest FFT peak (Hz), over the window the spectrum takes (the last window, or the run). */
  const peaks = useMemo(
    () =>
      mode === "fft"
        ? scopePeaks(shown, timeSpanMode === "tracking" ? (settings.window ?? 10) : undefined, { live, replay })
        : new Map<string, number>(),
    [mode, version, channels, hidden, timeSpanMode, settings.window, live, replay], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const legendValue = (c: Channel) =>
    mode === "fft"
      ? peaks.has(c.id)
        ? `${fmt(peaks.get(c.id), 2)}`
        : "–"
      : cursors && mode === "time"
        ? readCoord(
            valueAt(c.buf.times, c.buf.values, cursors[1]),
            source.current?.span(channels.indexOf(c), c.buf.values),
          )
        : fmt(lastOf(c.buf));
  const legendUnit = (c: Channel) => (mode === "fft" ? "Hz" : c.unit);

  /** The time span shown, for Save results…'s visible range: null outside time. */
  const shownSpan = (): [number, number] | null => {
    const x = screen.current?.plot()?.scales.x;
    return mode === "time" && x && x.min != null && x.max != null && x.min < x.max ? [x.min, x.max] : null;
  };
  const timeSpanShown = () => {
    const x = shownSpan();
    return x ? x[1] - x[0] : undefined;
  };
  const copyCursors = () => {
    if (!cursors) return;
    void copyText(cursorLines(cursors, shown, timeSpanShown()));
    closeMenu();
  };

  const trig = settings.trigger;
  const triggerValue: TriggerValue | undefined = trig && {
    edge: trig.edge ?? "rising",
    source: trig.source,
    level: trig.level,
    position: trig.position ?? 10,
    single: !!trig.single,
  };
  const sources = channels.map((c) => ({ id: c.id, name: c.label }));
  const setTrigger = (next: Partial<TriggerValue> | undefined) => {
    if (!next) {
      set({ trigger: undefined });
      if (menu === "trigger") closeMenu();
      return;
    }
    const on = { source: shown[0]?.c.id ?? "", level: 0, ...trig, ...next };
    set({ trigger: { ...on, single: on.single || undefined } });
    if ("single" in next) autoscale(); // follow again, to find the next one
  };

  // ---- The row above and the bar under ----
  const xy = mode === "xy" ? shown[0]?.c : undefined; // x–y's x: no key, and first
  const signals: PlotSignal[] = channels
    .map((c, k) => ({
      id: c.id,
      name: c === xy ? `x ${c.label}` : xy ? `y ${c.label}` : c.label,
      color: `var(--trace-${(k % 8) + 1})`,
      dash: dashOf(k),
      hidden: hidden.has(c.id),
      unit: legendUnit(c),
      fixed: c === xy,
    }))
    .sort((a, b) => Number(b.fixed) - Number(a.fixed));
  const numbers = new Map(channels.map((c) => [c.id, c === xy ? fmt(lastOf(c.buf)) : legendValue(c)]));
  useLayoutEffect(() => values.set(numbers));
  const onSignal = (id: string) =>
    set({ hidden: hidden.has(id) ? [...hidden].filter((h) => h !== id) : [...hidden, id] });

  const last = timeSpanMode === "tracking" ? (settings.window ?? 10) : undefined;
  const track = (window: number) => set({ timeSpanMode: "tracking", window });
  const whole = () => set({ timeSpanMode: "squishing", window: undefined });
  const span: NonNullable<PlotBarProps["span"]> = {
    label: last ? `Last ${last} s` : "Whole run",
    open: menu === "span",
    onOpen: (key, keyboard) => openMenu("span", key, keyboard),
    items: [
      ...[...new Set([...LASTS, ...(last ? [last] : [])])]
        .sort((a, b) => a - b)
        .map((n) => ({ id: `last-${n}`, label: `Last ${n} s`, checked: last === n, run: () => track(n) })),
      { id: "whole", label: "Whole run", checked: !last, run: whole },
    ],
  };
  const bar: PlotBarProps = {
    freeze: { on: frozen, disabled: !live, onToggle: toggleFreeze },
    view: {
      value: mode,
      options: VIEWS,
      onChange: (m) => set({ mode: m === "time" ? undefined : (m as ScopeMode) }),
    },
    span: mode === "xy" ? undefined : span,
    trigger:
      mode === "time" && trig
        ? {
            edge: trig.edge === "falling" ? "Falling" : "Rising",
            open: menu === "trigger",
            onOpen: (key, keyboard) => openMenu("trigger", key, keyboard),
          }
        : undefined,
    tool: tool === "zoom" ? "zoom" : "move",
    onTool: (t) => setTool(t === "zoom" ? "zoom" : "pan"),
    onFit: autoscale,
    fitDisabled: !channels.length,
    measure: mode === "time" ? { on: !!cursors, disabled: !channels.length, onToggle: toggleCursors } : undefined,
    more: { open: menu === "more", onOpen: (key, keyboard) => openMenu("more", key, keyboard) },
    compact: small,
    onFold: setLevel,
  };

  return (
    <figure
      ref={frame}
      className={`instrument scope${channels.length ? "" : " idle"}${small ? " small" : ""}${short ? " short" : ""}`}
      data-widget={scopeWidget.id}
      data-widget-version={scopeWidget.version}
      data-version={version}
      tabIndex={0}
      onKeyDown={onKey}
      aria-label={`Scope ${name}`}
    >
      {!short && (
        <PlotHead
          name={name}
          state={status}
          signals={signals}
          values={values}
          onSignal={onSignal}
          onAdd={onTap ? (key) => openMenu("add", key) : undefined}
          addOpen={menu === "add"}
          compact={small}
        />
      )}
      <div className={`screen${cursors && mode === "time" && channels.length ? " with-readout" : ""}`}>
        {short && channels.length > 0 && (
          <ScopeLegend
            // other numbers than before (a spectrum's peaks, the values at cursor 2): their room is found anew
            key={`${mode} ${!!cursors}`}
            mode={mode}
            channels={channels}
            shown={shown}
            hidden={hidden}
            value={legendValue}
            unit={legendUnit}
          />
        )}
        <div className={`scope-plot${tool === "zoom" ? " tool-zoom" : ""}`}>
          {channels.length > 0 && (
            <ResultsPlot
              results={[results]}
              span={timeSpanMode}
              window={settings.window}
              trigger={mode === "time" ? trig : undefined}
              onTrigger={(t) => set({ trigger: t })}
              screen={{
                mode,
                hidden: settings.hidden ?? [],
                draw: settings.draw ?? "line",
                ylog: !!settings.ylog,
                grid: settings.grid !== false,
                tool,
                cursors,
                onCursors: setCursors,
                small,
                onStatus: setPlotStatus,
                handle: screen,
              }}
              save={save}
              home={home}
              onNotice={onNotice}
            />
          )}
        </div>
        {channels.length > 0 && (
          <>
            {lanes < 2 && (
              <span className="scope-unit y">
                {mode === "fft" ? "dB" : mode === "xy" ? unitsOn(shown.slice(1))[0] : units[0]}
              </span>
            )}
            <span className="scope-unit x">{mode === "fft" ? "Hz" : mode === "xy" ? shown[0]?.c.unit : "s"}</span>
          </>
        )}
        {!short && channels.length > 0 && <PlotNow signals={signals} values={values} />}
        {!channels.length && <output className="scope-placeholder">{placeholder ?? "scope"}</output>}
        {cursors && mode === "time" && channels.length > 0 && (
          <ScopeCursorReadout cursors={cursors} shown={shown} span={timeSpanShown()} />
        )}
      </div>
      {short ? <PlotCaption as="figcaption" name={name} state={status} bar={bar} /> : <PlotBar {...bar} />}
      {menu === "more" && (
        <ScopeMore
          {...hangs}
          settings={settings}
          set={set}
          level={level}
          onSpan={() => openMenu("span")}
          signals={
            short ? { list: signals, values, onSignal, onAdd: onTap ? () => openMenu("add") : undefined } : undefined
          }
          bar={bar}
          trigger={mode === "time" ? { value: triggerValue, sources, onChange: setTrigger } : undefined}
          time={mode === "time"}
          exports={screen.current?.exports() ?? []}
          saveResults={
            saveResults && {
              ...saveResults,
              run: () => saveResults.run(shownSpan()),
            }
          }
          hasChannels={channels.length > 0}
          onCopyCursors={cursors ? copyCursors : undefined}
        />
      )}
      {menu === "span" && mode !== "xy" && (
        <ScopeSpan
          {...hangs}
          items={span.items}
          seconds={last}
          onSeconds={(window) => (window ? track(window) : whole())}
        />
      )}
      {menu === "trigger" && (
        <PlotPopover {...hangs} label="Trigger">
          <TriggerForm value={triggerValue} sources={sources} onChange={setTrigger} />
        </PlotPopover>
      )}
      {menu === "add" && (
        <ScopeAddSignal
          {...hangs}
          taps={taps ?? []}
          onPick={(id) => {
            onTap?.(id);
            closeMenu();
          }}
        />
      )}
    </figure>
  );
}

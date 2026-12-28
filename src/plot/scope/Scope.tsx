/**
 * The Scope (#37): the study instrument. Several channels over time, one lane per unit, zoom and pan, live or frozen,
 * two cursors with deltas, an edge trigger, xy and fft modes, four draw styles, and the plot's Export.
 *
 * The screen is output only; every control sits in the grey caption under it. Settings (mode, window, trigger, draw,
 * hidden, ylog) are the caller's to keep (the Board layout); zoom, cursors and freeze are this view's own and are not
 * saved.
 *
 * Since stage 7 (paperboat-ui#307) its screen is ResultsPlot in live mode (`screen`): the channels are a live source
 * (source.ts) that grows as their version ticks, and ResultsPlot follows it (the window, the trigger, a replay's
 * playhead), draws it and takes the pointer. The Scope keeps its props (`ScopeChannel`, `ScopeSettings`) and its chrome:
 * the legend and cursor readout (ScopeReadouts.tsx), the caption's keys and menus (ScopeKeys.tsx, ScopeMenus.tsx), the
 * caption's fold (useCaptionFold.ts) and the cursors' copy (save.ts).
 *
 * Its ⋯ › Export is the plot's (stage 11 of the Results format: ResultsExport.tsx, the same in every app): CSV, MAT, the
 * picture as PNG or SVG, and Copy picture (Ctrl Shift C). A live source isn't a results file, so the plot's Results
 * items aren't there: an app that keeps the run's results whole offers Save results… in their place (`saveResults`).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { valueAt } from "../../scope/math.ts";
import { formatCoord as fmt, readCoord } from "../core/interact.ts";
import { isCopyPicture } from "../core/keys.ts";
import type { ResultsSave } from "../ResultsExport.tsx";
import type { LiveStatus } from "../resultsplot/live.ts";
import type { ScreenHandle } from "../resultsplot/screen.ts";
import { ResultsPlot } from "../ResultsPlot.tsx";
import { copyText } from "../../plainHttp.ts";
import { scopePeaks, type Shown } from "./data.ts";
import { cursorLines } from "./save.ts";
import { ScopeKeys } from "./ScopeKeys.tsx";
import { ScopeMoreMenu, ScopeTapMenu, ScopeTriggerMenu } from "./ScopeMenus.tsx";
import { ScopeCursorReadout, ScopeLegend } from "./ScopeReadouts.tsx";
import { ScopeSource } from "./source.ts";
import { lastOf } from "./traces.ts";
import type { ScopeChannel as Channel, ScopeSettings, ScopeTool, TapPort } from "./types.ts";
import { useCaptionFold } from "./useCaptionFold.ts";
import { scopeWidget } from "./scopeWidget.ts";

export type { DrawStyle, ScopeMode, ScopeSettings, ScopeTool, TimeSpanMode, Trigger } from "./types.ts";

/** ⋯ › Export › Save results…: the app writes the run's results whole (Simplicial's engine, from what it kept), of this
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
  /** Normal size: corner ranges, a one-line legend, only ⋯ in the caption. A caption too narrow
      for its keys folds them into ⋯ at any size. */
  small?: boolean;
  /** What waits to be plotted before the first sample: its inputs' names. */
  placeholder?: string;
  taps?: readonly TapPort[];
  onTap?: (id: string) => void;
  /** ⋯ › Export: each file written by the app where the user says (the plot's `save`); without it, a download. */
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
  const units = [...new Set(shown.map(({ c }) => c.unit ?? ""))];
  /** In time, one lane per unit, top first (REBRAND: the Scope in lanes). */
  const lanes = mode === "time" ? Math.max(1, units.length) : 1;

  const [cursors, setCursors] = useState<[number, number] | null>(null);
  const [tool, setTool] = useState<ScopeTool>(settings.tool ?? "pan");
  const [menu, setMenu] = useState<"" | "more" | "trigger" | "tap">("");
  const byKey = useRef(false); // the keyboard opened the menu
  const opener = useRef<HTMLElement | null>(null); // where the focus goes back to
  const [tapQuery, setTapQuery] = useState("");
  /** The live state as the screen has it: following, held, armed or fired. */
  const [plotStatus, setPlotStatus] = useState<LiveStatus>("live");
  const frame = useRef<HTMLElement>(null);
  const caption = useRef<HTMLElement>(null);
  const keys = useRef<HTMLSpanElement>(null);
  const screen = useRef<ScreenHandle | null>(null);
  const timeSpanMode = settings.timeSpanMode ?? (settings.window ? "tracking" : "squishing");

  // The channels as a live source, made current on each render (their version ticks one).
  const source = useRef<ScopeSource | null>(null);
  source.current ??= new ScopeSource();
  const results = source.current.sync(channels, live, replay, name);

  const frozen = live && plotStatus === "frozen";
  const isFrozen = frozen || !live;
  const status = !live ? (channels.length ? "result" : "idle") : plotStatus;
  const folded = useCaptionFold(frame, caption, small, [
    name,
    mode,
    timeSpanMode,
    tool,
    frozen,
    cursors,
    settings.trigger,
    onTap,
    channels.length,
    status,
  ]);
  const compact = small || folded;

  /** The menu closes, by any key or press; the focus goes back to what opened it when it was in the menu. */
  const closeMenu = () => {
    const inside = document.activeElement?.closest(".pop-float");
    setMenu("");
    if (inside) opener.current?.focus();
  };
  /** Opens a caption menu, or closes it when it is open. `from`: the key pressed (none: from inside another menu). */
  const openMenu = (
    name: "more" | "trigger" | "tap",
    from?: HTMLElement | null,
    keyboard = !!document.activeElement?.matches(":focus-visible"),
  ) => {
    if (menu === name) return closeMenu();
    if (from) opener.current = from;
    byKey.current = keyboard;
    setMenu(name);
  };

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
    else if (k === "t") openMenu("trigger", frame.current, true);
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

  return (
    <figure
      ref={frame}
      className={`instrument scope${channels.length ? "" : " idle"}${small ? " small" : ""}`}
      data-widget={scopeWidget.id}
      data-widget-version={scopeWidget.version}
      data-version={version}
      tabIndex={0}
      onKeyDown={onKey}
      aria-label={`Scope ${name}`}
    >
      <div className={`screen${cursors && mode === "time" && channels.length ? " with-readout" : ""}`}>
        {channels.length > 0 && (
          <ScopeLegend
            mode={mode}
            channels={channels}
            shown={shown}
            hidden={hidden}
            value={legendValue}
            unit={legendUnit}
            onHidden={(next) => set({ hidden: next })}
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
                {mode === "fft" ? "dB" : mode === "xy" ? shown[1]?.c.unit : units[0]}
              </span>
            )}
            <span className="scope-unit x">{mode === "fft" ? "Hz" : mode === "xy" ? shown[0]?.c.unit : "s"}</span>
          </>
        )}
        {!channels.length && <output className="scope-placeholder">{placeholder ?? "scope"}</output>}
        {cursors && mode === "time" && channels.length > 0 && (
          <ScopeCursorReadout cursors={cursors} shown={shown} span={timeSpanShown()} />
        )}
      </div>
      <figcaption ref={caption}>
        <b>{name}</b>
        <span className={`scope-status ${status}`}>{status}</span>
        <ScopeKeys
          keys={keys}
          compact={compact}
          mode={mode}
          onMode={(m) => set({ mode: m === "time" ? undefined : m })}
          tool={tool}
          onPan={() => setTool("pan")}
          onZoom={toggleZoom}
          live={live}
          isFrozen={isFrozen}
          frozen={frozen}
          onFreeze={toggleFreeze}
          trigger={!!trig}
          onTrigger={(key) => openMenu("trigger", key)}
          canTap={!!onTap}
          onTap={(key) => openMenu("tap", key)}
          hasChannels={channels.length > 0}
          cursors={!!cursors}
          onCursors={toggleCursors}
          grid={settings.grid !== false}
          onGrid={toggleGrid}
          onFit={autoscale}
          moreOpen={menu === "more"}
          onMore={(key) => openMenu("more", key)}
        />
        {menu === "more" && (
          <ScopeMoreMenu
            keys={keys}
            byKey={byKey.current}
            onClose={closeMenu}
            settings={settings}
            set={set}
            mode={mode}
            timeSpanMode={timeSpanMode}
            tool={tool}
            onTool={setTool}
            compact={compact}
            hasChannels={channels.length > 0}
            live={live}
            frozen={frozen}
            cursors={!!cursors}
            trigger={!!trig}
            canTap={!!onTap}
            onFit={() => {
              autoscale();
              closeMenu();
            }}
            onSpan={(m) => {
              if (m === "track") set({ timeSpanMode: "tracking", window: settings.window ?? 10 });
              else set({ timeSpanMode: "squishing", window: undefined });
            }}
            onTap={() => openMenu("tap")}
            onFreeze={toggleFreeze}
            onCursors={toggleCursors}
            onTrigger={() => openMenu("trigger")}
            exports={screen.current?.exports() ?? []}
            saveResults={saveResults}
            onSaveResults={() => {
              closeMenu();
              saveResults?.run(shownSpan());
            }}
            onCopyCursors={copyCursors}
          />
        )}
        {menu === "trigger" && (
          <ScopeTriggerMenu
            keys={keys}
            byKey={byKey.current}
            onClose={closeMenu}
            settings={settings}
            set={set}
            channels={channels}
            shown={shown}
            onRearm={autoscale}
            onOff={() => {
              set({ trigger: undefined });
              closeMenu();
            }}
          />
        )}
        {menu === "tap" && (
          <ScopeTapMenu
            keys={keys}
            byKey={byKey.current}
            onClose={closeMenu}
            taps={taps ?? []}
            query={tapQuery}
            onQuery={setTapQuery}
            onPick={(id) => {
              onTap?.(id);
              closeMenu();
              setTapQuery("");
            }}
          />
        )}
      </figcaption>
    </figure>
  );
}

/**
 * The Scope (#37): the study instrument. Several channels over time on a canvas (uPlot), one
 * y axis per unit, zoom and pan, live or frozen, two cursors with deltas, an edge trigger,
 * xy and fft modes, four draw styles, CSV and PNG export.
 *
 * The screen is output only; every control sits in the grey caption under it. Settings
 * (mode, window, trigger, draw, hidden, ylog) are the caller's to keep (the Board layout);
 * zoom, cursors and freeze are this view's own and are not saved.
 *
 * Imports only React, uPlot and its siblings, and types from the host (tested), so it can move
 * into a shared kit for a studio app (#160) and render a finished result with live={false}.
 *
 * Its parts are beside it: the window and each mode's data (data.ts), the traces (traces.ts), what is drawn over
 * them (draw.ts), the legend and cursor readout (ScopeReadouts.tsx), the caption's keys and menus (ScopeKeys.tsx,
 * ScopeMenus.tsx), the pointer (useScopePointer.ts), the caption's fold (useCaptionFold.ts) and the saves (save.ts).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import uPlot from "uplot";
import { useDismiss } from "../../dialogs/dismiss.tsx";
import { scopeData, scopeXRange } from "./data.ts";
import { decorate, drawLanes, type ScopeDraws } from "./draw.ts";
import { laneRange, yScaleRange } from "../../scope/interact.ts";
import { applyBoxZoom, cursorBind, formatCoord as fmt } from "../core/interact.ts";
import { valueAt } from "../../scope/math.ts";
import { cursorLines, saveCsv, savePng } from "./save.ts";
import { ScopeKeys } from "./ScopeKeys.tsx";
import { ScopeMoreMenu, ScopeTapMenu, ScopeTriggerMenu } from "./ScopeMenus.tsx";
import { ScopeCursorReadout, ScopeLegend } from "./ScopeReadouts.tsx";
import { lastOf, scopeSeries } from "./traces.ts";
import type { ScopeChannel as Channel, ScopeSettings, ScopeTool, TapPort } from "./types.ts";
import { useCaptionFold } from "./useCaptionFold.ts";
import { type ScopeView, useScopePointer } from "./useScopePointer.ts";
import { scopeWidget } from "./scopeWidget.ts";

export type { DrawStyle, ScopeMode, ScopeSettings, ScopeTool, TimeSpanMode, Trigger } from "./types.ts";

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
}: Props) {
  const mode = settings.mode ?? "time";
  const draw = settings.draw ?? "line";
  const hidden = useMemo(() => new Set(settings.hidden ?? []), [settings.hidden]);
  const set = (patch: Partial<ScopeSettings>) => onSettings?.({ ...settings, ...patch });
  // Every channel keeps its slot (colour, line) when others hide: k is its place in `channels`.
  const shown = channels.map((c, k) => ({ c, k })).filter(({ c }) => !hidden.has(c.id));
  const units = [...new Set(shown.map(({ c }) => c.unit ?? ""))];
  /** In time, one lane per unit, top first (REBRAND: the Scope in lanes); lane k > 0 plots on scale y{k+1}. */
  const lanes = mode === "time" ? Math.max(1, units.length) : 1;
  const scaleOf = (unit: string | undefined) => {
    const k = units.indexOf(unit ?? "");
    return k > 0 && mode === "time" ? `y${k + 1}` : "y";
  };
  /** Each lane's data range, as its scale last had it: the lane's ticks are drawn from it. */
  const bands = useRef<[number, number][]>([]);

  const [frozen, setFrozen] = useState(false);
  const [cursors, setCursors] = useState<[number, number] | null>(null);
  const [tool, setTool] = useState<ScopeTool>(settings.tool ?? "pan");
  const [menu, setMenu] = useState<"" | "more" | "trigger" | "tap">("");
  const [menuBelow, setMenuBelow] = useState(false);
  const [tapQuery, setTapQuery] = useState("");
  const [triggered, setTriggered] = useState<number | null>(null);
  const [theme, setTheme] = useState(0);
  const frame = useRef<HTMLElement>(null);
  const caption = useRef<HTMLElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const keys = useRef<HTMLSpanElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  const view = useRef<ScopeView>({ x: null, y: null });
  const liveWindow = useRef<number | undefined>(settings.window);
  const timeSpanMode = settings.timeSpanMode ?? (settings.window ? "tracking" : "squishing");
  /** Each channel's highest FFT peak (Hz), as the last fft data had it: the legend reads it. */
  const peaksNow = useRef(new Map<string, number>());
  const draws = useRef<ScopeDraws>({ cursors, triggered, trigger: settings.trigger, mode });
  draws.current = { cursors, triggered, trigger: settings.trigger, mode };
  const isFrozen = frozen || !live;
  const status = !live
    ? channels.length
      ? "result"
      : "idle"
    : frozen
      ? "frozen"
      : settings.trigger && mode === "time"
        ? triggered === null
          ? "armed"
          : "triggered"
        : "live";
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

  /** Open a caption menu on the side with room: below near the top, above near the bottom. */
  const openMenu = (name: "more" | "trigger" | "tap", element?: HTMLElement | null) => {
    if (menu === name) {
      setMenu("");
      return;
    }
    const rect = (element ?? caption.current)?.getBoundingClientRect();
    setMenuBelow(Boolean(rect && rect.top < window.innerHeight / 2));
    setMenu(name);
  };

  // A press outside the open menu, or Escape, closes it; a press on a caption key is left to that key.
  useDismiss(pop, () => setMenu(""), { enabled: menu !== "", triggerRef: keys });

  useEffect(() => {
    liveWindow.current = settings.window;
  }, [settings.window]);

  // The theme can change under a mounted Scope: the colours are read again.
  useEffect(() => {
    const mo = new MutationObserver(() => setTheme((n) => n + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const on = () => setTheme((n) => n + 1);
    mq?.addEventListener("change", on);
    return () => {
      mo.disconnect();
      mq?.removeEventListener("change", on);
    };
  }, []);

  // ---- Data for the current mode ----
  const xRange = () =>
    scopeXRange({
      shown,
      channels,
      mode,
      frozen: isFrozen,
      viewX: view.current.x,
      window: liveWindow.current,
      timeSpanMode,
      trigger: settings.trigger,
      live,
      replay,
      triggered: draws.current.triggered,
      onTriggered: setTriggered,
      onSingle: () => setFrozen(true),
    });
  const data = () => scopeData(mode, shown, xRange, peaksNow.current);

  // ---- The plot: made again when what it draws changes shape, fed on every version ----
  const showGrid = settings.grid !== false;
  const useLogY = mode === "time" && !!settings.ylog;
  const shape = JSON.stringify([
    mode,
    draw,
    useLogY,
    showGrid,
    tool,
    units,
    shown.map(({ c, k }) => [c.id, k, c.label]),
    theme,
    small,
  ]);
  const laned = lanes > 1;
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || !shown.length) return;
    const css = getComputedStyle(el);
    const ink = css.getPropertyValue("--text-on-screen").trim() || "#f2f2ee";
    const dim = css.getPropertyValue("--text-on-screen-muted").trim() || "#5d5d58";
    const font = `11px ${css.getPropertyValue("--font-mono").trim() || "monospace"}`;
    const screen = css.getPropertyValue("--surface-screen").trim() || "#050505";
    const grid = showGrid
      ? { stroke: css.getPropertyValue("--grid-line").trim() || "#333", width: 1, dash: [2, 4] }
      : { show: false };
    // Units are written in the screen's corners (see the JSX), not as axis titles.
    const axis = (scale: string, side: 1 | 2 | 3): uPlot.Axis => ({
      scale,
      side,
      stroke: dim,
      font,
      grid: side === 1 ? { show: false } : grid,
      ticks: { show: false },
      size: side === 2 ? 22 : small ? 36 : 44,
      gap: 4,
    });
    const series = scopeSeries(mode, draw, shown, css, screen, scaleOf);
    if (useLogY && view.current.y && view.current.y[0] <= 0) view.current.y = null;
    // Lanes: each unit's scale keeps its data in its own band; the lanes' ticks are drawn by hand (drawLanes).
    if (laned) view.current.y = null;
    const laneScale =
      (k: number): uPlot.Scale.Range =>
      (_u, min, max) => {
        const [lo, hi] = yScaleRange(min, max, { log: useLogY && !laned, view: laned ? null : view.current.y });
        bands.current[k] = [lo, hi];
        return laneRange(lo, hi, k, lanes);
      };
    const yScales: Record<string, uPlot.Scale> = {};
    for (let k = 1; k < lanes; k++) yScales[`y${k + 1}`] = { range: laneScale(k) };
    const axes: uPlot.Axis[] = [
      { ...axis("x", 2), grid },
      laned ? { ...axis("y", 3), splits: () => [] } : axis("y", 3),
    ];
    const opts: uPlot.Options = {
      width: el.clientWidth || 300,
      height: el.clientHeight || 120,
      mode: mode === "xy" ? 2 : 1,
      pxAlign: 0,
      legend: { show: false },
      padding: [small ? 6 : 14, 18, 0, 0],
      scales: {
        x:
          mode === "fft"
            ? { time: false, distr: 3 }
            : {
                time: false,
                ...(mode === "time"
                  ? { range: (_u: uPlot, min: number, max: number) => view.current.x ?? [min, max] }
                  : {}),
              },
        y: useLogY && !laned ? { range: laneScale(0), distr: 3 } : { range: laneScale(0) },
        ...yScales,
      },
      axes,
      series,
      select: { show: true, left: 0, top: 0, width: 0, height: 0 },
      cursor: cursorBind(
        () => tool === "zoom",
        () => autoscaleNow.current(),
      ),
      hooks: {
        setSelect: [
          (u) => {
            const box = applyBoxZoom(u, laned ? [] : ["y"]);
            if (box && (laned || box.y.y)) {
              view.current.x = box.x;
              view.current.y = laned ? null : box.y.y;
              setFrozen(true);
              u.redraw(true);
            }
          },
        ],
        drawAxes: [
          (u) => laned && drawLanes(u, units, bands.current, dim, showGrid ? (grid as { stroke: string }) : null, font),
        ],
        draw: [(u) => decorateNow.current(u, ink)],
      },
    };
    const u = new uPlot(opts, data(), el);
    plot.current = u;
    const ro = new ResizeObserver(() => u.setSize({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    return () => {
      ro.disconnect();
      u.destroy();
      plot.current = null;
    };
  }, [shape]); // eslint-disable-line react-hooks/exhaustive-deps -- `shape` says when the plot must be made again

  // New samples: the same plot, new data, the window following the run (unless frozen). Not live (a finished run,
  // a replay's playhead), it fits again each time its data or state changes: the whole run, or the window ending at
  // the playhead; a zoom on it lasts until then.
  const fitted = useRef("");
  useEffect(() => {
    const u = plot.current;
    if (!u) return;
    const now = `${version} ${live} ${replay}`;
    if (!frozen && (live || now !== fitted.current)) {
      if (!live) view.current.x = null;
      view.current.x = mode === "time" ? xRange() : null;
    }
    fitted.current = now;
    u.setData(data(), true);
  }); // every render: version, settings, freeze and cursors all re-render

  // Cursors, the trigger level and its point: drawn over the traces, with this render's channels.
  const decorateNow = useRef((u: uPlot, ink: string) => decorate(u, ink, draws.current, channels, scaleOf));
  decorateNow.current = (u: uPlot, ink: string) => decorate(u, ink, draws.current, channels, scaleOf);

  // ---- Gestures: drag pans (or moves a cursor or the trigger level), Ctrl+wheel zooms ----
  const autoscale = () => {
    view.current = { x: null, y: null };
    liveWindow.current = settings.window;
    setFrozen(false);
    setTriggered(null);
    plot.current?.redraw(true);
  };
  const autoscaleNow = useRef(autoscale);
  autoscaleNow.current = autoscale;
  // A new run follows again: a pan or zoom on the last one's result doesn't hold it frozen.
  useEffect(() => {
    if (live) autoscaleNow.current();
  }, [live]);
  const pointer = useScopePointer({
    plot,
    host,
    view,
    liveWindow,
    draws,
    mode,
    tool,
    lanes,
    logY: useLogY,
    channels,
    scaleOf,
    settings,
    set,
    cursors,
    setCursors,
    frozen,
    isFrozen,
    setFrozen,
  });

  const toggleCursors = () => {
    const u = plot.current;
    if (cursors || !u) return setCursors(null);
    const a = u.scales.x.min ?? 0,
      b = u.scales.x.max ?? 1;
    setCursors([a + (b - a) / 3, a + (2 * (b - a)) / 3]);
  };
  const toggleFreeze = () => {
    if (frozen) autoscale();
    else {
      const u = plot.current;
      if (u && mode === "time") view.current.x = [u.scales.x.min ?? 0, u.scales.x.max ?? 1];
      setFrozen(true);
    }
  };
  const toggleGrid = () => set({ grid: settings.grid === false ? true : false });
  const toggleZoom = () => setTool((t) => (t === "zoom" ? "pan" : "zoom"));
  const onKey = (e: ReactKeyboardEvent) => {
    if ((e.target as Element).closest("input, select, button")) return;
    const k = e.key.toLowerCase();
    if (k === "f") toggleFreeze();
    else if (k === "c") toggleCursors();
    else if (k === "t") {
      const rect = caption.current?.getBoundingClientRect();
      setMenuBelow(Boolean(rect && rect.top < window.innerHeight / 2));
      setMenu((m) => (m === "trigger" ? "" : "trigger"));
    } else if (k === "a") autoscale();
    else if (k === "g") toggleGrid();
    else if (k === "z") toggleZoom();
    else if (k === "escape") {
      if (tool === "zoom") setTool("pan");
      setMenu("");
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // ---- Readouts ----
  const peaks = peaksNow.current;
  const legendValue = (c: Channel) =>
    mode === "fft"
      ? peaks.has(c.id)
        ? `${fmt(peaks.get(c.id), 2)}`
        : "–"
      : cursors && mode === "time"
        ? fmt(valueAt(c.buf.times, c.buf.values, cursors[1]))
        : fmt(lastOf(c.buf));
  const legendUnit = (c: Channel) => (mode === "fft" ? "Hz" : c.unit);

  const exportCsv = (all: boolean) => {
    saveCsv(name, plot.current, mode, shown, all);
    setMenu("");
  };
  const exportPng = () => {
    const u = plot.current;
    if (!u) return;
    // The screen, with the legend written along its top.
    savePng(name, u, shown, ({ c }) => `${c.label} ${legendValue(c)}${legendUnit(c) ? ` ${legendUnit(c)}` : ""}`);
    setMenu("");
  };
  const copyCursors = () => {
    if (!cursors) return;
    void navigator.clipboard?.writeText(cursorLines(cursors, shown));
    setMenu("");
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
        <div
          ref={host}
          className={`scope-plot${tool === "zoom" ? " tool-zoom" : ""}`}
          onPointerDown={pointer.onPointerDown}
          onPointerMove={pointer.onPointerMove}
          onPointerUp={pointer.onPointerUp}
          onPointerCancel={pointer.onPointerUp}
        />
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
        {cursors && mode === "time" && channels.length > 0 && <ScopeCursorReadout cursors={cursors} shown={shown} />}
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
            pop={pop}
            below={menuBelow}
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
              setMenu("");
            }}
            onSpan={(m) => {
              if (m === "track") {
                const nextW = settings.window ?? liveWindow.current ?? 10;
                liveWindow.current = nextW;
                set({ timeSpanMode: "tracking", window: nextW });
              } else {
                liveWindow.current = undefined;
                set({ timeSpanMode: "squishing", window: undefined });
              }
            }}
            onTap={() => openMenu("tap")}
            onFreeze={toggleFreeze}
            onCursors={toggleCursors}
            onTrigger={() => openMenu("trigger")}
            onCsv={exportCsv}
            onPng={exportPng}
            onCopyCursors={copyCursors}
          />
        )}
        {menu === "trigger" && (
          <ScopeTriggerMenu
            pop={pop}
            below={menuBelow}
            settings={settings}
            set={set}
            channels={channels}
            shown={shown}
            onRearm={autoscale}
            onOff={() => {
              set({ trigger: undefined });
              setMenu("");
              setTriggered(null);
            }}
          />
        )}
        {menu === "tap" && (
          <ScopeTapMenu
            pop={pop}
            below={menuBelow}
            taps={taps ?? []}
            query={tapQuery}
            onQuery={setTapQuery}
            onPick={(id) => {
              onTap?.(id);
              setMenu("");
              setTapQuery("");
            }}
          />
        )}
      </figcaption>
    </figure>
  );
}

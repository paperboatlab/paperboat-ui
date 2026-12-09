// ResultsPlot (Results format, "One plot viewer for every app"): a results file drawn the same way in every app.
// Each signal on its own time base, `hold` as stairs, events as markers; an axis or a lane per unit, display units;
// wheel and box zoom, pan, Home, the hover's readout, cursors A and B with their deltas, the plot's keys, linked x
// across a window's plots; the signal picker; compare (several files overlaid, the older dashed, a chip each, a
// difference trace, *bit-identical* by the tables' hashes); time, x–y and fft; a `[[results.view]]` in and out.
// Large data: each trace is thinned for the screen (min and max per pixel) from a pyramid built once, never the data.
// Its parts are in resultsplot/: the traces (traces.ts), what it shows (model.ts, display units in units.ts), what it
// draws on the canvas (draw.ts) and around it (ResultsBar.tsx, ResultsLegend.tsx, ResultsPicker.tsx). The interaction
// is the kit's shared core (core/), with Plot2D's.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import uPlot from "uplot";
import { useLatest } from "../hooks/useLatest.ts";
import type { TomlTable } from "../pbr/manifest.ts";
import type { Results, ResultsRecord } from "../results/resultsRead.ts";
import { drawLanes } from "../scope/draw.ts";
import { seriesColor, token } from "../theme/drawTokens.ts";
import { useThemeVersion } from "../theme/theme.tsx";
import { applyBoxZoom, cursorBind, formatCoord, laneRange, yScaleRange } from "./core/interact.ts";
import { plotKey } from "./core/keys.ts";
import type { PlotLink } from "./core/link.ts";
import { usePlotPointer } from "./core/pointer.ts";
import {
  bitIdentical,
  type Drawn,
  difference,
  drawnOf,
  fftData,
  type PlotLayout,
  type PlotMode,
  type PlotView,
  type Range,
  scaleExtent,
  shownAt,
  viewFrom,
  viewTable,
  xyData,
  xyPairs,
} from "./resultsplot/model.ts";
import {
  drawCursors,
  drawEvents,
  drawHoverLine,
  drawUnits,
  type Inks,
  pathOf,
  strokeOnly,
  timePaths,
} from "./resultsplot/draw.ts";
import { ResultsBar } from "./resultsplot/ResultsBar.tsx";
import { ResultsLegend } from "./resultsplot/ResultsLegend.tsx";
import { timeSpan, type Trace, TraceSource } from "./resultsplot/traces.ts";
import { formatTick } from "./ticks.ts";

/** A file the plot shows: read results, with what its chip says. */
export type ResultsPlotFile = { results: Results; label?: string };

export type ResultsPlotProps = {
  /** The files: the first is the run shown; each other is compared with it (overlaid, dashed). */
  results: readonly (Results | ResultsPlotFile)[];
  /** The view to show first: a `[[results.view]]`; by default the first file's first view, else its first three
   *  signals over the whole run. */
  view?: TomlTable;
  /** ⋯ › Save view: the view as a `[[results.view]]`, for the app to write into the file. Without it, no Save view. */
  onSaveView?: (view: TomlTable) => void;
  /** + compare: the app picks a file to compare and adds it to `results`. Without it, no + compare. */
  onCompare?: () => void;
  /** A compared file's ×: the app takes it out of `results`. */
  onRemove?: (file: number) => void;
  /** Plots sharing a link show the same time span. */
  link?: PlotLink;
  /** The wheel zooms always, or only with Ctrl (a plot in a page that scrolls, as in a note). */
  wheel?: "always" | "ctrl";
  /** An axis per unit beside the plot (the default), or a lane per unit; the user can change it in ⋯. */
  layout?: PlotLayout;
  /** A thumbnail: no bar, no legend, no interaction. */
  small?: boolean;
  className?: string;
};

/** The point under the pointer: its time (or x) and where it is. */
type Hover = { x: number; px: number; py: number };

const Y_AXIS = 44;
const fileOf = (f: Results | ResultsPlotFile): ResultsPlotFile => ("results" in f ? f : { results: f });

export function ResultsPlot({
  results,
  view: initial,
  onSaveView,
  onCompare,
  onRemove,
  link,
  wheel = "always",
  layout: initialLayout = "axes",
  small = false,
  className,
}: ResultsPlotProps) {
  const files = results.map(fileOf);
  const main = files[0]?.results;
  // Each file's traces, read on demand and kept while the file is the same.
  const sources = useRef(new Map<Results, TraceSource>());
  const sourceOf = (r: Results, i: number) => {
    let s = sources.current.get(r);
    if (!s || s.file !== i) sources.current.set(r, (s = new TraceSource(r, i)));
    return s;
  };

  const [view, setView] = useState<PlotView>(() => viewFrom(initial ?? main?.views[0], main as Results));
  const [layout, setLayout] = useState<PlotLayout>(initialLayout);
  const [grid, setGrid] = useState(true);
  const [tool, setTool] = useState<"pan" | "zoom">("pan");
  const [cursors, setCursors] = useState<[number, number] | null>(view.cursors);
  const [hover, setHover] = useState<Hover | null>(null);
  const [shownFiles, setShownFiles] = useState<boolean[]>([]);
  const [diff, setDiff] = useState(false);
  const [traces, setTraces] = useState<Trace[]>([]);
  const [events, setEvents] = useState<ResultsRecord[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [atHome, setAtHome] = useState(!view.x);
  const theme = useThemeVersion();

  // A new first file starts again from its own view.
  const first = useRef(main);
  useEffect(() => {
    if (first.current === main || !main) return;
    first.current = main;
    const v = viewFrom(initial ?? main.views[0], main);
    setView(v);
    setCursors(v.cursors);
    zoom.current = { x: v.x, y: {} };
    setAtHome(!v.x);
  }, [main, initial]);

  // The traces of the shown signals in every file, and the first file's events.
  const fileKey = files.map((f) => f.results);
  useEffect(() => {
    let live = true;
    setLoading(true);
    Promise.all(fileKey.map((r, i) => sourceOf(r, i).traces(view.signals)))
      .then((all) => live && (setTraces(all.flat()), setFailed(null)))
      .catch((e: Error) => live && setFailed(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [view.signals.join("\n"), ...fileKey]); // eslint-disable-line react-hooks/exhaustive-deps -- by identity
  useEffect(() => {
    let live = true;
    main
      ?.events()
      .then((e) => live && setEvents(e))
      .catch(() => live && setEvents([]));
    return () => {
      live = false;
    };
  }, [main]);

  // Differences: each compared file's trace minus the first file's, of the same column.
  const differences = useMemo(() => {
    if (!diff) return [];
    const out: Trace[] = [];
    for (const b of traces) {
      if (b.file === 0) continue;
      const a = traces.find((t) => t.file === 0 && t.column === b.column && t.signal.id === b.signal.id);
      if (a) out.push(difference(a, b));
    }
    return out;
  }, [diff, traces]);
  const filesShown = files.map((_, i) => shownFiles[i] !== false);
  const { drawn, axes } = useMemo(
    () =>
      drawnOf(
        traces.filter((t) => filesShown[t.file]),
        view,
        { layout, differences: differences.filter((d) => filesShown[d.file]) },
      ),
    [traces, view, layout, differences, filesShown.join()], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const span = useMemo(() => timeSpan(traces), [traces]);
  const mode = view.mode;
  const laned = mode === "time" && axes.some((a) => a.lane > 0);

  // ---- What uPlot reads when it draws: this render's, through refs ----
  const zoom = useRef<{ x: Range | null; y: Record<string, Range | null> }>({ x: view.x, y: {} });
  const drawnRef = useLatest(drawn);
  const axesRef = useLatest(axes);
  const spanRef = useLatest(span);
  const eventsRef = useLatest(events);
  const cursorsRef = useLatest(cursors);
  const hoverRef = useLatest(hover);
  const toolRef = useLatest(tool);
  const viewRef = useLatest(view);
  const bands = useRef<Range[]>([]);
  // The view's y ranges (by unit) as zoom by scale, once the axes are known.
  const yFromView = useRef(view.y);
  useEffect(() => {
    yFromView.current = view.y;
  }, [view.y]);

  // x–y and fft data, made again when what they show or the span changes.
  const xy = useMemo(
    () => (mode === "xy" ? xyPairs(drawn).map((p) => ({ ...p, data: xyData(p.x, p.y) })) : null),
    [mode, drawn],
  );
  const [fftSpan, setFftSpan] = useState<Range | null>(null);
  const fft = useMemo(() => {
    if (mode !== "fft" || !span) return null;
    const [a, b] = fftSpan ?? span;
    return drawn.map((d) => fftData(d, a, b));
  }, [mode, drawn, span, fftSpan]);
  const xyRef = useLatest(xy);
  const fftRef = useLatest(fft);

  const inks = (): Inks => {
    const el = host.current;
    return {
      text: token("--text", "#161616", el),
      muted: token("--text-muted", "#4f4f4a", el),
      line: token("--line", "#dcdcd8", el),
      strong: token("--line-strong", "#cfcfca", el),
      ink: token("--line-ink", "#161616", el),
      bg: token("--surface-panel", "#f4f4f2", el),
      font: token("--font-mono", "monospace", el),
    };
  };

  const host = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  const me = useRef({});

  /** The view moved (a pan, a zoom, Home): Home's key shows it, linked plots follow. */
  const moved = () => {
    const homeNow = zoom.current.x === null && Object.values(zoom.current.y).every((r) => !r);
    setAtHome(homeNow);
    if (mode === "time") link?.set(zoom.current.x, me.current);
  };
  const home = () => {
    zoom.current = { x: null, y: {} };
    yFromView.current = {};
    setFftSpan(null);
    plot.current?.redraw(true);
    moved();
  };

  // ---- The plot: made again when what it draws changes shape; redrawn as the view moves ----
  const shape = JSON.stringify([
    mode,
    layout,
    grid,
    axes.map((a) => [a.scale, a.unit, a.side, a.lane]),
    drawn.map((d) => [d.trace.key, d.slot, d.dash, d.scale, d.trace.style]),
    theme,
    small,
    xy?.length ?? -1,
    !!fft,
  ]);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || !drawn.length || !span) return;
    const ink = inks();
    const font = `10px ${ink.font}`;
    const gridLine = grid ? { stroke: ink.line, width: 1 } : { show: false };
    const fmt = (_u: uPlot, splits: number[]) => splits.map(formatTick);
    const axis = (scale: string, side: 0 | 1 | 2 | 3, withGrid: boolean): uPlot.Axis => ({
      scale,
      side,
      stroke: ink.muted,
      font,
      grid: withGrid ? gridLine : { show: false },
      ticks: { show: false },
      size: side === 2 ? 22 : Y_AXIS,
      // Round time ticks with room between them (the mockup's 0 … 5 s), the y axes' a little closer.
      space: side === 2 ? 64 : 36,
      gap: 4,
      values: fmt,
    });
    const xr = (): Range => {
      if (mode === "xy") return extentOf(...(xyRef.current ?? []).map((p) => p.data.x)) ?? [0, 1];
      if (mode === "fft") {
        const f = fftRef.current?.find((s) => s.f.length)?.f;
        return f ? [f[0], f[f.length - 1]] : [1, 10];
      }
      return span;
    };
    const yRange =
      (k: number, scale: string, unit: string): uPlot.Scale.Range =>
      (u) => {
        const z = zoom.current.y[scale] ?? (laned ? null : (yFromView.current[unit] ?? null));
        let lo: number | null = null,
          hi: number | null = null;
        if (mode === "time") {
          const e = scaleExtent(drawnRef.current, scale, u.scales.x.min ?? span[0], u.scales.x.max ?? span[1]);
          if (e) [lo, hi] = e;
        } else if (mode === "xy") {
          const e = extentOf(...(xyRef.current ?? []).map((p) => p.data.y));
          if (e) [lo, hi] = e;
        } else {
          const e = extentOf(...(fftRef.current ?? []).map((s) => s.db));
          if (e) [lo, hi] = e;
        }
        const [a, b] = yScaleRange(lo, hi, { view: laned ? null : z });
        bands.current[k] = [a, b];
        return laned ? laneRange(a, b, k, axes.length) : [a, b];
      };
    const scales: Record<string, uPlot.Scale> = {
      x: {
        time: false,
        ...(mode === "fft" ? { distr: 3 } : {}),
        range: () => zoom.current.x ?? xr(),
      },
    };
    const yAxes: uPlot.Axis[] = [];
    const yKeys = mode === "time" ? axes : axes.slice(0, 1);
    yKeys.forEach((a, k) => {
      scales[a.scale] = { range: yRange(k, a.scale, a.unit) };
      if (laned) {
        if (!k) yAxes.push({ ...axis(a.scale, 3, false), splits: () => [] });
      } else yAxes.push(axis(a.scale, a.side === "left" ? 3 : 1, k === 0));
    });
    // Every trace in x–y and fft is on the first scale: one unit (or dB) up the side.
    const scaleOf = (d: Drawn) => (mode === "time" ? d.scale : axes[0].scale);
    const series: uPlot.Series[] = [{}];
    const paths = timePaths(
      () => drawnRef.current,
      () => spanRef.current?.[1],
    );
    const xyPath =
      (j: number): uPlot.Series.PathBuilder =>
      (u) => {
        const data = xyRef.current?.[j]?.data;
        if (!data) return strokeOnly(new Path2D());
        const p = new Path2D();
        let pen = false;
        for (let k = 0; k < data.x.length; k++) {
          if (Number.isNaN(data.y[k]) || Number.isNaN(data.x[k])) {
            pen = false;
            continue;
          }
          const px = u.valToPos(data.x[k], "x", true),
            py = u.valToPos(data.y[k], axes[0].scale, true);
          if (pen) p.lineTo(px, py);
          else p.moveTo(px, py);
          pen = true;
        }
        return strokeOnly(p);
      };
    const fftPath =
      (i: number): uPlot.Series.PathBuilder =>
      (u) => {
        const s = fftRef.current?.[i];
        return strokeOnly(s ? pathOf(u, { t: s.f, v: s.db }, axes[0].scale, {}) : new Path2D());
      };
    const plotted =
      mode === "time"
        ? drawn.map((d, i) => ({ d, paths: paths(i) }))
        : mode === "xy"
          ? (xy ?? []).map((p, j) => ({ d: p.y, paths: xyPath(j) }))
          : drawn.map((d, i) => ({ d, paths: fftPath(i) }));
    for (const { d, paths: built } of plotted)
      series.push({
        label: d.trace.label,
        scale: scaleOf(d),
        stroke: seriesColor(d.slot, el),
        width: d.diff ? 1.2 : 1.6,
        dash: d.dash,
        spanGaps: false,
        points: { show: false },
        paths: built,
      });
    const yScaleKeys = () => (laned ? [] : yKeys.map((a) => a.scale));
    let drawStart = 0;
    const opts: uPlot.Options = {
      width: Math.max(1, el.clientWidth),
      height: Math.max(1, el.clientHeight),
      pxAlign: 0,
      legend: { show: false },
      padding: [18, axes.some((a) => a.side === "right") && !laned && mode === "time" ? 0 : 22, 0, 0],
      scales,
      axes: [axis("x", 2, false), ...yAxes],
      series,
      select: { show: !small, left: 0, top: 0, width: 0, height: 0 },
      cursor: small
        ? { show: false }
        : cursorBind(
            () => toolRef.current === "zoom",
            () => home(),
          ),
      hooks: {
        drawClear: [
          () => {
            drawStart = performance.now();
          },
        ],
        setSelect: [
          (u) => {
            const box = applyBoxZoom(u, yScaleKeys());
            if (!box) return;
            zoom.current.x = box.x;
            for (const [k, r] of Object.entries(box.y)) zoom.current.y[k] = r;
            if (mode === "fft") setFftSpan(null);
            u.redraw(true);
            moved();
          },
        ],
        drawAxes: [
          (u) => {
            if (laned)
              drawLanes(
                u,
                axesRef.current.map((a) => a.unit),
                bands.current,
                ink.muted,
                grid ? { stroke: ink.line } : null,
                font,
              );
          },
        ],
        draw: [
          (u) => {
            // What the plot shows, for a test or a host that asks: the span drawn, and how long the draw took.
            const el = u.root.parentElement?.closest(".pb-results");
            el?.setAttribute("data-span", `${u.scales.x.min ?? ""} ${u.scales.x.max ?? ""}`);
            const pairs = xyRef.current ?? [];
            const units = (us: string[]) => [...new Set(us)].join(", ");
            const x = mode === "time" ? "s" : mode === "fft" ? "Hz" : units(pairs.map((p) => p.x.unit));
            const y0 = axesRef.current[0];
            const shownAxes = laned
              ? []
              : mode === "time"
                ? yKeys
                : [{ ...y0, unit: mode === "fft" ? "dB" : units(pairs.map((p) => p.y.unit)) }];
            drawUnits(u, shownAxes, x, Y_AXIS, ink);
            if (mode === "time") {
              drawEvents(u, eventsRef.current, ink);
              if (cursorsRef.current) drawCursors(u, cursorsRef.current, ink);
              if (hoverRef.current && !cursorsRef.current) drawHoverLine(u, hoverRef.current.x, ink);
            }
            el?.setAttribute("data-draw-ms", (performance.now() - drawStart).toFixed(1));
          },
        ],
      },
    };
    const u = new uPlot(opts, [[0, 1], ...series.slice(1).map(() => [0, 0])] as unknown as uPlot.AlignedData, el);
    plot.current = u;
    const ro = new ResizeObserver(() => u.setSize({ width: Math.max(1, el.clientWidth), height: el.clientHeight }));
    ro.observe(el);
    return () => {
      ro.disconnect();
      u.destroy();
      plot.current = null;
    };
  }, [shape, !!span]); // eslint-disable-line react-hooks/exhaustive-deps -- `shape` says when the plot must be made again

  // Redraw on what doesn't change its shape: cursors, the hover, new x–y or fft data, the view's y.
  useEffect(() => {
    plot.current?.redraw(true);
  }, [cursors, xy, fft, view.y, events]);
  useEffect(() => {
    plot.current?.redraw(false);
  }, [hover]);

  // Linked x: another plot's pan or zoom moves this one.
  useEffect(() => {
    if (!link) return;
    if (link.x && mode === "time") zoom.current.x = link.x;
    return link.listen((x, from) => {
      if (from === me.current || viewRef.current.mode !== "time") return;
      zoom.current.x = x;
      setAtHome(x === null && Object.values(zoom.current.y).every((r) => !r));
      plot.current?.redraw(true);
    });
  }, [link, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const pointer = usePlotPointer<Hover>({
    plot,
    host,
    interactive: !small,
    wheel,
    x: { log: mode === "fft" },
    yScales: () => (laned ? [] : (mode === "time" ? axes : axes.slice(0, 1)).map((a) => ({ key: a.scale }))),
    setX: (r) => {
      zoom.current.x = r;
    },
    setY: (key, r) => {
      zoom.current.y[key] = r;
    },
    tool: toolRef,
    cursors: cursorsRef,
    setCursors: (c) => {
      cursorsRef.current = c;
      setCursors(c);
    },
    hover: hoverRef,
    setHover,
    sample: (u, p) => {
      const x = u.posToVal(p.x, "x");
      return Number.isFinite(x) ? { x, px: p.x, py: p.y } : null;
    },
    onView: () => moved(),
  });

  // ---- Commands ----
  const toggleCursors = () => {
    const u = plot.current;
    if (cursors || !u) return setCursors(null);
    const a = u.scales.x.min ?? 0,
      b = u.scales.x.max ?? 1;
    setCursors([a + (b - a) / 3, a + (2 * (b - a)) / 3]);
  };
  const setMode = (m: PlotMode) => {
    zoom.current = { x: m === "time" ? zoom.current.x : null, y: {} };
    if (m === "fft") setFftSpan(view.mode === "time" ? (zoom.current.x ?? null) : null);
    setView({ ...view, mode: m });
  };
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (small) return;
    const k = plotKey(e);
    if (k === "zoom") setTool((t) => (t === "zoom" ? "pan" : "zoom"));
    else if (k === "cursors" && mode === "time") toggleCursors();
    else if (k === "grid") setGrid((g) => !g);
    else if (k === "home") home();
    else if (k === "escape" && tool === "zoom") setTool("pan");
    else return;
    e.preventDefault();
  };
  /** The view as it is now: the span and ranges the user moved to, the cursors. */
  const current = (): PlotView => {
    const y: Record<string, Range> = {};
    for (const a of axes) {
      const r = zoom.current.y[a.scale] ?? view.y[a.unit];
      if (r && !laned) y[a.unit] = r;
    }
    return { ...view, x: mode === "time" ? zoom.current.x : null, y, cursors };
  };
  const applyView = (entry: TomlTable) => {
    if (!main) return;
    const v = viewFrom(entry, main);
    zoom.current = { x: v.x, y: {} };
    yFromView.current = v.y;
    setView(v);
    setCursors(v.cursors);
    setAtHome(!v.x);
  };

  const end = span?.[1];
  const readouts = drawn
    .filter((d) => mode === "time" && (d.trace.file === 0 || d.diff || filesShown[d.trace.file]))
    .slice(0, 8);
  const identical = files.map((f, i) => (i && main ? bitIdentical(main, f.results) : null));

  return (
    <div
      className={`pb-results${small ? " small" : ""}${className ? ` ${className}` : ""}`}
      tabIndex={small ? undefined : 0}
      onKeyDown={onKeyDown}
      aria-label={main?.manifest.title ? `Results plot: ${String(main.manifest.title)}` : "Results plot"}
    >
      {!small && main && (
        <ResultsBar
          results={main}
          view={view}
          onView={(v) => setView(v)}
          mode={mode}
          onMode={setMode}
          cursors={!!cursors}
          onCursors={toggleCursors}
          tool={tool}
          onTool={setTool}
          atHome={atHome}
          onHome={home}
          layout={layout}
          onLayout={setLayout}
          grid={grid}
          onGrid={() => setGrid((g) => !g)}
          views={main.views}
          onApplyView={applyView}
          onSaveView={onSaveView && (() => onSaveView(viewTable(current())))}
          onCompare={onCompare}
        />
      )}
      <div className={`pb-results-plot${tool === "zoom" ? " tool-zoom" : ""}`}>
        <div
          ref={host}
          className="pb-results-canvas"
          onPointerDown={pointer.onPointerDown}
          onPointerMove={pointer.onPointerMove}
          onPointerUp={pointer.onPointerUp}
          onPointerCancel={pointer.onPointerUp}
          onPointerLeave={pointer.onPointerLeave}
        />
        {(loading || failed || !drawn.length) && (
          <output className={`pb-results-note${failed ? " failed" : ""}`}>
            {failed ?? (loading ? "Reading…" : "No signal shown: pick one in Signals")}
          </output>
        )}
        {cursors && mode === "time" && drawn.length > 0 && (
          <CursorBox plot={plot.current} cursors={cursors} drawn={readouts} end={end} />
        )}
        {hover && !cursors && mode === "time" && drawn.length > 0 && (
          <HoverBox plot={plot.current} hover={hover} drawn={readouts} end={end} />
        )}
      </div>
      {!small && (
        <ResultsLegend
          view={view}
          onView={setView}
          drawn={drawn}
          traces={traces}
          files={files.map((f, i) => ({
            label: f.label ?? String(f.results.manifest.title ?? (i ? `compared ${i}` : "this run")),
            shown: filesShown[i],
            identical: identical[i],
          }))}
          onFile={(i) => {
            const next = files.map((_, j) => filesShown[j]);
            next[i] = !next[i];
            setShownFiles(next);
          }}
          onRemove={onRemove}
          diff={diff}
          onDiff={files.length > 1 ? () => setDiff((d) => !d) : undefined}
        />
      )}
    </div>
  );
}

/** The least and greatest finite value over arrays; null when none. */
function extentOf(...arrays: (ArrayLike<number> | undefined)[]): Range | null {
  let lo = Number.POSITIVE_INFINITY,
    hi = Number.NEGATIVE_INFINITY;
  for (const a of arrays)
    if (a)
      for (let i = 0; i < a.length; i++) {
        const v = a[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
  return lo <= hi ? [lo, hi] : null;
}

const signed = (x: number) => `${x >= 0 ? "+" : "−"}${formatCoord(Math.abs(x))}`;

/** The cursors' deltas, beside B (the mockup's box): Δt, then each trace's Δ in its unit. */
function CursorBox({
  plot,
  cursors,
  drawn,
  end,
}: {
  plot: uPlot | null;
  cursors: [number, number];
  drawn: readonly Drawn[];
  end?: number;
}) {
  const left = plot ? plot.valToPos(Math.max(...cursors), "x") + plot.bbox.left / (devicePixelRatio || 1) + 10 : 10;
  const flip = plot ? left > plot.over.clientWidth - 150 : false;
  const style = flip
    ? { left: Math.max(4, (plot?.valToPos(Math.min(...cursors), "x") ?? 0) - 170) }
    : { left: Math.max(4, left) };
  return (
    <div className="pb-results-box cursors" style={style} aria-label="Cursors">
      <div>
        <span>Δt</span> {formatCoord(cursors[1] - cursors[0])} s
      </div>
      {drawn.map((d) => {
        const a = shownAt(d, cursors[0], end),
          b = shownAt(d, cursors[1], end);
        return (
          <div key={d.trace.key}>
            <span>Δ {d.trace.file ? `${d.trace.column} (${d.trace.file + 1})` : d.trace.column}</span>{" "}
            {a === null || b === null ? "–" : `${signed(b - a)} ${d.unit}`}
          </div>
        );
      })}
    </div>
  );
}

/** The hover's readout: the time under the pointer, and each trace's value there. */
function HoverBox({
  plot,
  hover,
  drawn,
  end,
}: {
  plot: uPlot | null;
  hover: Hover;
  drawn: readonly Drawn[];
  end?: number;
}) {
  const left = hover.px + (plot ? plot.bbox.left / (devicePixelRatio || 1) : Y_AXIS);
  const flip = plot ? hover.px > plot.over.clientWidth - 190 : false;
  return (
    <div
      className="pb-results-box hover"
      style={flip ? { right: (plot?.root.clientWidth ?? 0) - left + 12 } : { left: left + 12 }}
      aria-label="Readout"
    >
      <div>
        <span>t</span> {formatCoord(hover.x)} s
      </div>
      {drawn.map((d) => {
        const y = shownAt(d, hover.x, end);
        return (
          <div key={d.trace.key}>
            <i className="pb-results-swatch" style={{ borderColor: seriesColor(d.slot) }} />
            <span>{d.trace.file ? `${d.trace.column} (${d.trace.file + 1})` : d.trace.column}</span>{" "}
            {y === null ? "–" : `${formatCoord(y)} ${d.unit}`}
          </div>
        );
      })}
    </div>
  );
}

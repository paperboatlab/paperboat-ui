// An interactive 2D figure: white paper (or theme background), boxed axes, grid, ticks,
// title/labels, a button for each legend entry, Move / Zoom / Wheel-Zoom / Fit, live hover crosshair
// + coordinate readout, and draggable dual measurement cursors A/B (with Δx, Δy).
// Its parts are in plot2d/: the axes and scales, the curves' style, what it draws over uPlot, the legend, the row and
// the bar, and the pointer; this file holds the state they share and builds the uPlot.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from "react";
import uPlot from "uplot";
import { AxisTitle } from "./AxisTitle.tsx";
import { heldWidth, X_SLACK, xEdge, Y_SLACK } from "./core/gutter.ts";
import { applyBoxZoom, cursorBind, drawXCursors, sampleSeriesAtX } from "./core/interact.ts";
import { plotKey } from "./core/keys.ts";
import { sharpCanvas } from "./core/zoom.ts";
import { seriesColor, token } from "../theme/drawTokens.ts";
import { useLatest } from "../hooks/useLatest.ts";
import { useThemeVersion } from "../theme/theme.tsx";
import { drawPlotLayers, layersBounds, sampleLayersAtX } from "./layers2d.ts";
import { TexText } from "./TexText.tsx";
import { isDarkColor, paperClass } from "./paper.ts";
import { isLog, plotAxes, plotScales, tickFont } from "./plot2d/axes.ts";
import { sameCurves, sameValues, tableOf } from "./plot2d/data.ts";
import { useShort } from "./bar/short.ts";
import { tipsRef } from "../menus/tips.ts";
import { drawFrame, drawHover, drawPin, type PlotInks } from "./plot2d/draw.ts";
import { choosesCorner, type Corner, freeCorner, legendShown } from "./plot2d/legend.ts";
import { Plot2DControls } from "./plot2d/Plot2DControls.tsx";
import { legendItems, Plot2DLegend } from "./plot2d/Plot2DLegend.tsx";
import { TileHead } from "./plot2d/TileHead.tsx";
import { isAlone, plotSeries, resolveColor } from "./plot2d/style.ts";
import type { HoverReadout, Plot2DInput, Plot2DProps, PlotSeries, ViewLimitsRef } from "./plot2d/types.ts";
import { axisSpans, pinAfter, sampleAt, usePlot2DPointer } from "./plot2d/usePointer.ts";

export type {
  PlotText,
  PlotSeries,
  PlotLegendEntry,
  PlotLegend,
  PlotAxes,
  PlotViewLimits,
  PlotViewState,
  Plot2DProps,
} from "./plot2d/types.ts";

// Numbers that change again within this are a run that is going: the legend waits for it to stop before it moves.
const SETTLE_MS = 1000;

/** Tells the legend (beside the host) where the plot's frame is, so it stays inside it and off the tick labels. */
function placeLegend(host: HTMLElement, left: number, width: number) {
  const main = host.parentElement;
  if (!main) return;
  const at = host.offsetLeft + left;
  main.style.setProperty("--pb-plot-left", `${at}px`);
  main.style.setProperty("--pb-plot-right", `${Math.max(0, main.clientWidth - at - width)}px`);
}

export function Plot2D({
  series,
  layers = [],
  axes,
  title,
  className,
  interactive = true,
  tile = false,
  wheel = "always",
  viewLimits,
  onViewChange,
}: Plot2DProps) {
  const host = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  const heatmapCache = useRef(new WeakMap<object, HTMLCanvasElement>());
  // the room the labels need: the y axes' widths, and the margins the x labels hang over into
  const held = useRef({
    y: heldWidth(Y_SLACK),
    y2: heldWidth(Y_SLACK),
    left: heldWidth(X_SLACK),
    right: heldWidth(X_SLACK),
  });
  const fitAgain = () => {
    for (const h of Object.values(held.current)) h.reset();
  };

  const [tool, setTool] = useState<"pan" | "zoom">("pan");
  const [cursors, setCursors] = useState<[number, number] | null>(null);
  const [gridVisible, setGridVisible] = useState<boolean>(() => Boolean(axes?.grid ?? (axes?.xgrid || axes?.ygrid)));
  const [atHome, setAtHome] = useState(true);
  const [hover, setHover] = useState<HoverReadout | null>(null);
  const [pinned, setPinned] = useState<HoverReadout | null>(null);
  const [hiddenSet, setHiddenSet] = useState<Set<string>>(() => new Set());
  const root = useRef<HTMLDivElement>(null);
  const low = useShort(root);
  const short = low || tile;
  const tips = useCallback(
    (el: HTMLDivElement | null) => {
      root.current = el;
      return tile ? tipsRef(el) : undefined;
    },
    [tile],
  );
  const initialGrid = Boolean(axes?.grid ?? (axes?.xgrid || axes?.ygrid));
  useEffect(() => {
    setGridVisible(initialGrid);
    gridVisibleRef.current = initialGrid;
    plot.current?.redraw(false);
  }, [initialGrid]);

  // the paper and its ink from the theme where the plot stands (brand.html §14), unless the figure names its own
  // background; read on every render, and a theme change renders (the background is in `shape`, so uPlot is rebuilt)
  const themed = useThemeVersion(root);
  const ownBg = !!axes?.background && axes.background !== "transparent";
  const bgColor = ownBg ? axes!.background! : token("--surface-raised", "#ffffff", root.current);
  const dark = isDarkColor(bgColor);
  const ink = ownBg ? (dark ? "#e5e7eb" : "#262626") : token("--text", "#161616", root.current);
  const gridColor = ownBg ? (dark ? "rgba(255, 255, 255, 0.14)" : "#e5e5e5") : token("--line", "#dcdcd8", root.current);
  const cursorInk = ownBg ? ink : token("--line-ink", ink, root.current); // cursors A and B in ink, never the accent
  // grid and axes recede: labels muted, the frame and ticks a strong line
  const axisInk = ownBg ? ink : token("--text-muted", "#4f4f4a", root.current);
  const frameInk = ownBg ? ink : token("--line-strong", "#cfcfca", root.current);

  const visible = useMemo(
    () =>
      (series ?? []).filter(
        (s): s is PlotSeries & { x: number[]; y: number[] } =>
          Array.isArray(s.x) && Array.isArray(s.y) && s.x.length > 0 && s.x.length === s.y.length,
      ),
    [series],
  );
  const interpreter = axes?.interpreter ?? "tex";
  const legendLabels = axes?.legend?.labels;
  const labels = useMemo(
    () => visible.map((s, i) => legendLabels?.[i]?.trim() || s.label?.trim() || ""),
    [visible, legendLabels],
  );
  const showLegend = legendShown(axes, labels, visible.length, layers);
  // A preview's legend, and a short figure's, is text in the plot. With no place it takes the freest corner: chosen at
  // the next draw at Home once `pick` asks for it, which a build does, and new numbers; never for a zoom.
  const textLegend = showLegend && (!interactive || short);
  const autoLegend = textLegend && !tile && choosesCorner(axes?.legend?.location);
  const [corner, setCorner] = useState<Corner>("ne");
  const cornerRef = useLatest(corner);
  const pick = useRef(true);
  const renewed = useRef(Number.NEGATIVE_INFINITY);
  const settling = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settling.current), []);
  const titleText = axes?.title?.text ?? title ?? "";
  const subtitleText = axes?.subtitle?.text ?? "";

  const input = useMemo((): Plot2DInput[] => {
    const xLog = isLog(axes?.xscale);
    const yLog = isLog(axes?.yscale);
    const y2Log = isLog(axes?.y2scale);
    return visible.map((s, index) => {
      const x: number[] = [],
        y: number[] = [];
      const positive = s.secondaryY ? y2Log : yLog;
      // what the axes can show: no NaN or ±Inf, and on a log axis nothing of zero or less
      const there = (i: number) =>
        Number.isFinite(s.x[i]) && Number.isFinite(s.y[i]) && !(xLog && s.x[i] <= 0) && !(positive && s.y[i] <= 0);
      let missing = false,
        broken = false;
      for (let i = 0; i < s.x.length; i++) {
        if (!there(i)) {
          missing = true;
          continue;
        }
        if (missing && x.length) broken = true;
        missing = false;
        x.push(s.x[i]);
        y.push(s.y[i]);
      }
      const line = broken
        ? { t: Array.from(s.x), v: Array.from(s.y, (v, i) => (there(i) ? v : Number.NaN)) }
        : undefined;
      return { ...s, x, y, line, label: labels[index] };
    });
  }, [visible, labels, axes?.xscale, axes?.yscale, axes?.y2scale]);

  const hasY2 = useMemo(
    () =>
      Boolean(
        axes?.y2lim || axes?.ylabel2?.text || input.some((s) => s.secondaryY) || layers.some((l) => l.secondaryY),
      ),
    [axes?.y2lim, axes?.ylabel2, input, layers],
  );
  const layerBounds1 = useMemo(() => layersBounds(layers, false), [layers]);
  const layerBounds2 = useMemo(() => layersBounds(layers, true), [layers]);
  const layerBounds = useLatest({ primary: layerBounds1, secondary: layerBounds2 });

  // what uPlot's hooks and the pointer read at the time, not as they were when uPlot was built
  const viewRef = useRef<ViewLimitsRef>({ x: null, y: null, y2: null });
  const toolRef = useLatest(tool);
  const gridVisibleRef = useLatest(gridVisible);
  const cursorsRef = useLatest(cursors);
  const hoverRef = useLatest(hover);
  const pinnedRef = useLatest(pinned);
  const hiddenLayers = useMemo(() => {
    const out = new Set<number>();
    layers.forEach((l, i) => {
      if (hiddenSet.has(`l:${i}`) || (l.label && hiddenSet.has(`lbl:${l.label}`))) out.add(i);
    });
    return out;
  }, [layers, hiddenSet]);
  const hiddenSeriesRef = useLatest(
    useMemo(() => {
      const out = new Set<number>();
      input.forEach((s, i) => {
        if (hiddenSet.has(`s:${i}`) || (s.label && hiddenSet.has(`lbl:${s.label}`))) out.add(i);
      });
      return out;
    }, [input, hiddenSet]),
  );
  const hiddenLayersRef = useLatest(hiddenLayers);
  const layersRef = useLatest(layers);
  const inputRef = useLatest(input);
  const onViewChangeRef = useLatest(onViewChange);

  const baseBounds = () => {
    const u = plot.current;
    const x = axes?.xlim ?? layerBounds1.x ?? [u?.scales.x.min ?? 0, u?.scales.x.max ?? 1];
    const y = axes?.ylim ?? layerBounds1.y ?? [u?.scales.y.min ?? 0, u?.scales.y.max ?? 1];
    const y2 = axes?.y2lim ?? layerBounds2.y ?? undefined;
    return { x, y, y2 };
  };

  const emitView = (nextGrid = gridVisibleRef.current) => {
    const u = plot.current;
    const b = baseBounds();
    const x =
      viewRef.current.x ??
      (u && Number.isFinite(u.scales.x.min) && Number.isFinite(u.scales.x.max)
        ? [u.scales.x.min!, u.scales.x.max!]
        : b.x);
    const y =
      viewRef.current.y ??
      (u && Number.isFinite(u.scales.y.min) && Number.isFinite(u.scales.y.max)
        ? [u.scales.y.min!, u.scales.y.max!]
        : b.y);
    const y2 =
      viewRef.current.y2 ??
      (u && hasY2 && Number.isFinite(u.scales.y2?.min) && Number.isFinite(u.scales.y2?.max)
        ? [u.scales.y2.min!, u.scales.y2.max!]
        : b.y2);
    const homeNow = viewRef.current.x === null && viewRef.current.y === null && viewRef.current.y2 === null;
    setAtHome(homeNow);
    onViewChangeRef.current?.({
      limits: [x[0], x[1], y[0], y[1]],
      ...(y2 ? { y2lim: [y2[0], y2[1]] } : {}),
      gridVisible: nextGrid,
      atHome: homeNow,
    });
  };

  const resetHome = () => {
    viewRef.current = { x: null, y: null, y2: null };
    fitAgain();
    setAtHome(true);
    setPinned(null);
    pinnedRef.current = null;
    // x back to the data's extent, as uPlot first ranged it (a redraw hands x's range its current, zoomed, ends); and
    // at once, not in uPlot's next microtask, so the view told below is Home's and not the one before it
    const u = plot.current;
    u?.batch(() => {
      const xs = u.data[0] as ArrayLike<number>;
      if (xs?.length) u.setScale("x", { min: xs[0], max: xs[xs.length - 1] });
      else u.redraw(true);
    });
    emitView();
  };

  // Reset local viewport when switching to a genuinely different plot specification.
  const specSignature = useMemo(
    () =>
      JSON.stringify([
        axes?.xlim,
        axes?.ylim,
        axes?.y2lim,
        axes?.xscale,
        axes?.yscale,
        input.length,
        layers.length,
        axes?.title?.text,
      ]),
    [axes?.xlim, axes?.ylim, axes?.y2lim, axes?.xscale, axes?.yscale, input.length, layers.length, axes?.title?.text],
  );
  useEffect(() => {
    viewRef.current = { x: null, y: null, y2: null };
    setAtHome(true);
    setCursors(null);
    setHover(null);
    setPinned(null);
    setHiddenSet(new Set());
  }, [specSignature]);

  // Apply external linked-axis updates without bouncing notifications back.
  useEffect(() => {
    if (!viewLimits) return;
    let changed = false;
    if (viewLimits.x !== undefined) {
      viewRef.current.x = viewLimits.x;
      changed = true;
    }
    if (viewLimits.y !== undefined) {
      viewRef.current.y = viewLimits.y;
      changed = true;
    }
    if (viewLimits.y2 !== undefined) {
      viewRef.current.y2 = viewLimits.y2;
      changed = true;
    }
    if (changed) {
      setAtHome(viewRef.current.x === null && viewRef.current.y === null && viewRef.current.y2 === null);
      plot.current?.redraw(true);
    }
  }, [viewLimits]);

  const shape = JSON.stringify([
    input.map((s) => [
      s.mode,
      s.color,
      s.lineStyle,
      s.lineWidth,
      s.marker,
      s.markerSize,
      s.markerFill,
      s.area,
      s.filled,
      s.label,
      s.secondaryY,
      isAlone(s.x, s.y), // a curve of one point has a dot, which uPlot takes only when it is built
    ]),
    layers.length,
    axes?.xlim,
    axes?.ylim,
    axes?.y2lim,
    axes?.xscale,
    axes?.yscale,
    axes?.y2scale,
    axes?.xreversed,
    axes?.yreversed,
    axes?.y2reversed,
    axes?.ySide,
    axes?.box,
    axes?.topspine,
    axes?.bottomspine,
    axes?.leftspine,
    axes?.rightspine,
    axes?.axis,
    axes?.xticks,
    axes?.yticks,
    axes?.y2ticks,
    axes?.xticklabels,
    axes?.yticklabels,
    axes?.y2ticklabels,
    axes?.xticksvisible,
    axes?.yticksvisible,
    axes?.xticklabelsvisible,
    axes?.yticklabelsvisible,
    bgColor,
    interactive,
    hasY2,
    autoLegend,
    tile,
  ]);

  // the numbers uPlot was last given, and the ones the screen and the readouts were last made from
  const given = useRef({ input, layers });
  const shown = useRef({ input, layers });

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const axisOff = axes?.axis === "off";
    const xLog = isLog(axes?.xscale);
    const data = tableOf(input, xLog);
    given.current = { input, layers };
    heatmapCache.current = new WeakMap();
    const yLog = isLog(axes?.yscale);
    const box = !axisOff && axes?.box !== false;
    const inks: PlotInks = { frame: frameInk, cursor: cursorInk, bg: bgColor, dark };
    fitAgain();
    pick.current = true;
    const right = tile ? 3 : hasY2 ? 6 : 7;
    const top = tile ? 4 : 8;

    const opts: uPlot.Options = {
      width: Math.max(1, el.clientWidth),
      height: Math.max(1, el.clientHeight),
      pxAlign: 0,
      legend: { show: false },
      padding: axisOff
        ? [top, right, 0, 0]
        : [top, xEdge(held.current.right, right, tickFont()), 0, xEdge(held.current.left, 0, tickFont())],
      scales: plotScales(axes, viewRef, layerBounds, hasY2, input.length > 0),
      axes: axisOff
        ? []
        : plotAxes(
            axes,
            viewRef,
            hasY2,
            { axis: axisInk, frame: frameInk, grid: () => (gridVisibleRef.current ? gridColor : "transparent") },
            held.current,
            tile,
          ),
      series: plotSeries(input, hiddenSeriesRef.current, root.current, () => inputRef.current),
      select: { show: interactive, left: 0, top: 0, width: 0, height: 0 },
      cursor: interactive ? cursorBind(() => toolRef.current === "zoom") : { show: false },
      plugins: [sharpCanvas()],
      hooks: {
        setSelect: interactive
          ? [
              (u) => {
                const boxZoom = applyBoxZoom(u, hasY2 ? ["y", "y2"] : ["y"]);
                if (boxZoom?.y.y) {
                  viewRef.current.x = boxZoom.x;
                  viewRef.current.y = boxZoom.y.y;
                  if (hasY2 && boxZoom.y.y2) viewRef.current.y2 = boxZoom.y.y2;
                  u.redraw(true);
                  emitView();
                }
              },
            ]
          : [],
        draw: [
          (u: uPlot) => {
            const dpr = devicePixelRatio || 1;
            // uPlot leaves the last dashed curve's pattern on the canvas: the layers and the frame would take it
            u.ctx.setLineDash([]);
            drawPlotLayers(u, layersRef.current, hiddenLayersRef.current, xLog, yLog, heatmapCache.current, dpr);
            if (!axisOff && box) drawFrame(u, axes, hasY2, inks, dpr);
            if (cursorsRef.current) {
              drawXCursors(u.ctx, u, cursorsRef.current, {
                labels: ["A", "B"],
                ink: cursorInk,
                screenBg: bgColor,
                r: dpr,
              });
            }
            if (hoverRef.current) drawHover(u, hoverRef.current, inks, dpr);
            if (pinnedRef.current) drawPin(u, pinnedRef.current, inks, dpr);
            placeLegend(el, u.bbox.left / dpr, u.bbox.width / dpr);
            const { x, y, y2 } = viewRef.current;
            if (pick.current && autoLegend && !x && !y && !y2) {
              const next = freeCorner(
                u,
                el,
                inputRef.current.filter((_, i) => !hiddenSeriesRef.current.has(i)),
                layersRef.current.filter((l, i) => !l.hidden && !hiddenLayersRef.current.has(i)),
                cornerRef.current,
              );
              if (next) {
                pick.current = false;
                setCorner(next);
              }
            }
          },
        ],
      },
    };
    const u = new uPlot(opts, data, el);
    plot.current = u;
    const observer = new ResizeObserver(() =>
      u.setSize({ width: Math.max(1, el.clientWidth), height: Math.max(1, el.clientHeight) }),
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      u.destroy();
      plot.current = null;
    };
  }, [shape]); // eslint-disable-line react-hooks/exhaustive-deps

  const sample = (u: uPlot, p: { x: number; y: number }) =>
    sampleAt(u, p, input, hiddenSeriesRef.current, layersRef.current, hiddenLayersRef.current, hasY2);

  // New numbers under the same look go into the plot that is there: a zoom or a pan stays, Home follows them.
  const [, renumbered] = useState(0);
  useLayoutEffect(() => {
    const was = shown.current;
    if (sameCurves(was.input, input) && sameValues(was.layers, layers)) return;
    // copies of the layers: an app that puts new values into one it handed over before is heard too
    shown.current = { input, layers: layers.map((l) => ({ ...l })) };
    const u = plot.current;
    if (!u) return;
    heatmapCache.current = new WeakMap(); // a heatmap's picture is made from its values
    const pin = pinnedRef.current;
    const under = hoverRef.current;
    pinnedRef.current = null;
    hoverRef.current = null;
    // the legend chooses again, now if these numbers came alone, else once they stop coming
    const now = performance.now();
    clearTimeout(settling.current);
    pick.current = now - renewed.current > SETTLE_MS;
    if (!pick.current)
      settling.current = setTimeout(() => {
        pick.current = true;
        plot.current?.redraw(false);
      }, SETTLE_MS);
    renewed.current = now;
    // at once, not in uPlot's next microtask: the pin and the pointer are read on the new axes
    u.batch(() => {
      // a plot just built has them already
      if (given.current.input !== input || given.current.layers !== layers)
        u.setData(tableOf(input, isLog(axes?.xscale)));
      else u.redraw(false);
    });
    given.current = { input, layers };
    if (pin) {
      const next = pinAfter(u, pin, input, sample);
      pinnedRef.current = next;
      setPinned(next);
    }
    if (under) {
      const { left = -1, top = -1 } = u.cursor;
      const next = left >= 0 && top >= 0 ? sample(u, { x: left, y: top }) : null;
      hoverRef.current = next;
      setHover(next);
    }
    if (pin || under) u.redraw(false);
    if (cursorsRef.current) renumbered((n) => n + 1); // A and B's digits go by the axes, which may have moved
  }, [input, layers]); // eslint-disable-line react-hooks/exhaustive-deps -- the rest changes `shape`, which builds anew

  const pointer = usePlot2DPointer({
    plot,
    host,
    interactive,
    wheel,
    axes,
    hasY2,
    view: viewRef,
    tool: toolRef,
    cursors: cursorsRef,
    setCursors,
    hover: hoverRef,
    setHover,
    pinned: pinnedRef,
    setPinned,
    sample,
    emitView: () => emitView(),
    onHome: resetHome,
  });

  const toggleCursors = () => {
    const u = plot.current;
    if (cursors || !u) {
      setCursors(null);
      cursorsRef.current = null;
      u?.redraw(false);
      return;
    }
    const a = u.scales.x.min ?? 0,
      b = u.scales.x.max ?? 1;
    const next: [number, number] = [a + (b - a) / 3, a + (2 * (b - a)) / 3];
    setCursors(next);
    cursorsRef.current = next;
    u.redraw(false);
  };

  const toggleGrid = () => {
    const next = !gridVisible;
    setGridVisible(next);
    gridVisibleRef.current = next;
    plot.current?.redraw(false);
    emitView(next);
  };

  const unpin = () => {
    setPinned(null);
    pinnedRef.current = null;
    plot.current?.redraw(false);
  };

  const toggleVisibility = (key: string, seriesIdx?: number) => {
    setHiddenSet((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      const u = plot.current;
      if (u && seriesIdx !== undefined && seriesIdx < input.length) {
        u.setSeries(seriesIdx + 1, { show: !next.has(key) });
      }
      if (seriesIdx === undefined && key.startsWith("l:")) {
        const li = Number(key.slice(2));
        const nextLayers = new Set(hiddenLayersRef.current);
        if (next.has(key)) nextLayers.add(li);
        else nextLayers.delete(li);
        hiddenLayersRef.current = nextLayers;
      } else if (key.startsWith("lbl:")) {
        const lbl = key.slice(4);
        const nextLayers = new Set(hiddenLayersRef.current);
        layersRef.current.forEach((l, li) => {
          if (l.label === lbl) {
            if (next.has(key)) nextLayers.add(li);
            else nextLayers.delete(li);
          }
        });
        hiddenLayersRef.current = nextLayers;
      }
      u?.redraw(false);
      return next;
    });
  };

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (!interactive) return;
    const k = plotKey(e);
    if (k === "zoom") setTool((t) => (t === "zoom" ? "pan" : "zoom"));
    else if (k === "cursors") toggleCursors();
    else if (k === "grid") toggleGrid();
    else if (k === "home") resetHome();
    else if (k === "escape") {
      if (tool === "zoom") setTool("pan");
      else if (pinnedRef.current) unpin();
      else return;
    } else return;
    e.preventDefault();
  };

  // Build A/B cursor delta readout values across native series and generalized layers.
  const cursorSamples = useMemo(() => {
    if (!cursors) return [];
    const [xA, xB] = cursors;
    const fromSeries = input
      .map((s, idx) => ({
        label: s.label || `y${idx + 1}`,
        color: resolveColor(s.color, seriesColor(idx, root.current)),
        hidden: hiddenSet.has(`s:${idx}`),
        y2: s.secondaryY,
        yA: sampleSeriesAtX(s.line?.t ?? s.x, s.line?.v ?? s.y, xA),
        yB: sampleSeriesAtX(s.line?.t ?? s.x, s.line?.v ?? s.y, xB),
      }))
      .filter((s) => !s.hidden);
    const fromLayers = sampleLayersAtX(layers, hiddenLayers, xA, xB, root.current);
    return [...fromSeries, ...fromLayers].slice(0, 4);
  }, [cursors, input, layers, hiddenSet, hiddenLayers, themed]);

  const items = showLegend ? legendItems(axes, input, layers, interpreter, root.current) : [];
  const titleTex = axes?.title?.interpreter ?? interpreter;
  const titleAbove = !interactive || short; // else it stands in the row above
  const xlabelText = axes?.xlabel?.text && axes?.axis !== "off" ? axes.xlabel.text : "";
  // a tile draws neither its subtitle nor its x label: the tooltips of its title and of its plot say them
  const titleTip = [titleText, subtitleText].filter(Boolean).join("\n");

  return (
    <div
      ref={tips}
      className={`pb-plot2d${tile ? " pb-tile" : ""}${ownBg ? ` ${paperClass(bgColor)}` : ""}${className ? ` ${className}` : ""}`}
      // a figure with a paper of its own gives it to its open names too (names.css)
      style={
        {
          background: bgColor,
          color: ink,
          ...(ownBg ? { "--pb-names-paper": bgColor, "--pb-names-muted": ink } : null),
        } as CSSProperties
      }
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={onKeyDown}
    >
      <Plot2DControls
        on={interactive}
        short={short}
        title={titleAbove ? "" : titleText}
        titleTex={titleTex}
        items={items}
        hidden={hiddenSet}
        onToggle={toggleVisibility}
        wheel={wheel}
        tool={tool}
        onTool={setTool}
        cursors={cursors}
        onCursors={toggleCursors}
        gridVisible={gridVisible}
        onGrid={toggleGrid}
        atHome={atHome}
        onHome={resetHome}
        hover={hover}
        pinned={pinned}
        onUnpin={unpin}
        samples={cursorSamples}
        spans={axisSpans(plot.current)}
      >
        {tile && (titleText || (textLegend && items.length > 0)) ? (
          <TileHead
            title={titleText}
            titleTex={titleTex}
            tip={titleTip}
            items={textLegend ? items : []}
            hidden={hiddenSet}
          />
        ) : titleAbove && titleText ? (
          <TexText as="div" className="pb-plot2d-title" text={titleText} interpreter={titleTex} />
        ) : null}
        {subtitleText && !(tile && titleText) ? (
          <TexText
            as="div"
            className="pb-plot2d-xlabel"
            text={subtitleText}
            interpreter={axes?.subtitle?.interpreter ?? interpreter}
          />
        ) : null}
        <div className="pb-plot2d-main">
          {axes?.ylabel?.text && axes?.axis !== "off" && axes?.ySide !== "right" ? (
            <AxisTitle
              className="pb-plot2d-ylabel"
              text={axes.ylabel.text}
              interpreter={axes.ylabel.interpreter ?? interpreter}
            />
          ) : null}
          <div
            className={`pb-plot2d-plot${tool === "zoom" ? " tool-zoom" : ""}`}
            ref={host}
            onPointerDown={pointer.onPointerDown}
            onPointerMove={pointer.onPointerMove}
            onPointerUp={pointer.onPointerUp}
            onPointerCancel={pointer.onPointerUp}
            onPointerLeave={pointer.onPointerLeave}
            onDoubleClick={pointer.onDoubleClick}
            data-tip={(tile && xlabelText) || undefined}
          />
          {axes?.ylabel?.text && axes?.axis !== "off" && axes?.ySide === "right" ? (
            <AxisTitle
              className="pb-plot2d-ylabel2"
              text={axes.ylabel.text}
              interpreter={axes.ylabel.interpreter ?? interpreter}
            />
          ) : null}
          {axes?.ylabel2?.text && axes?.axis !== "off" ? (
            <AxisTitle
              className="pb-plot2d-ylabel2"
              text={axes.ylabel2.text}
              interpreter={axes.ylabel2.interpreter ?? interpreter}
            />
          ) : null}
          {textLegend && !tile ? (
            <Plot2DLegend items={items} hidden={hiddenSet} location={axes?.legend?.location} corner={corner} />
          ) : null}
        </div>
        {xlabelText && !tile ? (
          <TexText
            as="div"
            className="pb-plot2d-xlabel"
            text={xlabelText}
            interpreter={axes?.xlabel?.interpreter ?? interpreter}
          />
        ) : null}
      </Plot2DControls>
    </div>
  );
}

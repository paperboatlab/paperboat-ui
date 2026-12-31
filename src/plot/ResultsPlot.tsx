// ResultsPlot (Results format, "One plot viewer for every app"): a results file drawn the same way in every app.
// Each signal on its own time base, `hold` as stairs, events as markers; an axis or a lane per unit, display units;
// wheel and box zoom, pan, Home, the hover's readout, cursors A and B with their deltas, the plot's keys, linked x
// across a window's plots; the signal picker; compare (several files overlaid, the older dashed, a chip each, a
// difference trace, *bit-identical* by the tables' hashes); time, x–y and fft; a `[[results.view]]` in and out.
// Large data: each trace is thinned for the screen (min and max per pixel) from a pyramid built once, never the data.
// Live (stage 7): given a live source (`LiveResults`), it follows the run as it grows: the last window (tracking), the
// whole run (squishing), or a trigger's window; F freezes it, Home follows again; at a replay's playhead the window ends
// there. The window's rules are in resultsplot/live.ts. As an instrument's screen (`screen`: the Scope), it is the plot
// alone, in the screen's inks, its state the instrument's (resultsplot/screen.ts). Where the app chooses what is drawn
// (`shown`), the plot keeps its tools and More and leaves every choice of signal, colour and file to the app; its CSV is
// then every file's (resultsplot/shownCsv.ts).
// Its parts are in resultsplot/: the traces (traces.ts), what it shows (model.ts, display units in units.ts), what it
// draws on the canvas (draw.ts) and around it (ResultsControls.tsx on the plots' shared row and bar, bar/;
// ResultsFiles.tsx, ResultsPicker.tsx). The interaction is the kit's shared core (core/), with Plot2D's. More › Export
// and Import (stage 8) are ResultsExport.tsx: Results,
// CSV, MAT, the picture (results/svg.ts, the same drawing as the static form) and Copy picture (Ctrl Shift C).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import uPlot from "uplot";
import { useLatest } from "../hooks/useLatest.ts";
import { usePanelShown } from "../layout/panelShown.ts";
import type { PbrClient } from "../pbr/client.ts";
import type { TomlTable } from "../pbr/manifest.ts";
import { isLive, type LiveResults } from "../results/resultsLive.ts";
import { isRemote, type RemoteResults } from "../results/resultsRemote.ts";
import type { ResultsRecord } from "../results/resultsRead.ts";
import { drawnFigure, type SvgFigure } from "../results/svg.ts";
import { EditedChip } from "./EditedChip.tsx";
import { type ResultsSave, useResultsExport } from "./ResultsExport.tsx";
import { seriesColor, token } from "../theme/drawTokens.ts";
import { useThemeVersion } from "../theme/theme.tsx";
import { drawableX, laneRange, yScaleRange } from "../scope/interact.ts";
import { type Held, heldWidth, X_SLACK, xEdge, Y_SLACK, yGutter } from "./core/gutter.ts";
import { applyBoxZoom, cursorBind, drawXCursors, formatCoord, readCoord } from "./core/interact.ts";
import { isCopyPicture, plotKey } from "./core/keys.ts";
import type { PlotLink } from "./core/link.ts";
import { usePlotPointer } from "./core/pointer.ts";
import { scaleOf, sharpCanvas } from "./core/zoom.ts";
import {
  axisName,
  axisUnits,
  bitIdentical,
  type Drawn,
  difference,
  displayUnitsOf,
  drawnOf,
  fftData,
  type PlotLayout,
  type PlotMode,
  type PlotView,
  type Range,
  type TraceLine,
  scaleExtent,
  shownAt,
  viewFrom,
  viewTable,
  xyData,
  xyPairs,
} from "./resultsplot/model.ts";
import {
  drawCursors,
  drawEdited,
  drawEvents,
  drawHoverLine,
  drawLanes,
  drawNewest,
  drawTrigger,
  drawUnits,
  type Inks,
  laneLabels,
  lanesTight,
  oneTick,
  unitsApart,
  pathOf,
  strokeOnly,
  timePaths,
} from "./resultsplot/draw.ts";
import { useFollowed } from "./resultsplot/follow.ts";
import { DEFAULT_WINDOW, type LiveSpan, type LiveTrigger, liveRange, liveStatus } from "./resultsplot/live.ts";
import { useShort } from "./bar/short.ts";
import { ResultsControls } from "./resultsplot/ResultsControls.tsx";
import { ResultsFiles } from "./resultsplot/ResultsFiles.tsx";
import { type ResultsScreen, screenColour, screenDash, screenInks } from "./resultsplot/screen.ts";
import { shownCsv } from "./resultsplot/shownCsv.ts";
import { type PlotFigure, type PlotPart, stacked } from "./resultsplot/together.ts";
import { convert } from "./resultsplot/units.ts";
import { DifferenceSource } from "./resultsplot/difference.ts";
import { labelOf, type ResultsInput, timeSpan, type Trace, TraceSource } from "./resultsplot/traces.ts";
import { localTick, tickLabels, tickSpace, tickText } from "./ticks.ts";

/** A file the plot shows: read results (or a live run), with what its chip says. */
export type ResultsPlotFile = {
  results: ResultsInput;
  label?: string;
  /** What this file calls a signal of the plot, where not by the plot's id (`{ "load.w": "rotor.w" }`): drawn in its
   * place. A name the file lacks draws nothing of it. */
  names?: Readonly<Record<string, string>>;
};

/** What is drawn, where the app chooses it. */
export type ResultsShown = {
  mode: PlotMode;
  /** The signals drawn, by their ids; in x–y the first is x. */
  signals: readonly string[];
  /** A trace's colour and dash, by its signal (as in `signals`) and its file's place in `results`; without it, a colour
   * a signal and a dash a file. */
  line?: (signal: string, file: number) => TraceLine;
};

export type ResultsPlotProps = {
  /** The files: the first is the run shown; each other is compared with it (overlaid, dashed). */
  results: readonly (ResultsInput | ResultsPlotFile)[];
  /** The view to show first: a `[[results.view]]`; by default the first file's first view, else its first three
   *  signals over the whole run. */
  view?: TomlTable;
  /** More › Save view: the view as a `[[results.view]]`, for the app to write into the file. Without it, no Save view. */
  onSaveView?: (view: TomlTable) => void;
  /** Compare: the app picks a file to compare and adds it to `results`. Without it, no Compare. */
  onCompare?: () => void;
  /** A compared file's ×: the app takes it out of `results`. */
  onRemove?: (file: number) => void;
  /** Plots sharing a link show the same time span. */
  link?: PlotLink;
  /** This plot is one of a figure's, one under the other, each under its title: More under any of them, and Copy
   * picture, export them all. */
  partOf?: { of: PlotFigure; title: string };
  /** The wheel zooms always, or only with Ctrl (a plot in a page that scrolls, as in a note). */
  wheel?: "always" | "ctrl";
  /** An axis per unit beside the plot (the default), or a lane per unit; the user can change it in More. */
  layout?: PlotLayout;
  /** A thumbnail: no row, no bar, no interaction. */
  small?: boolean;
  /** A live run: how its window follows it (the last `window` seconds, 10 by default, or the whole run). The user
   * changes it on the bar; `onSpan` hears it. */
  span?: LiveSpan;
  window?: number;
  onSpan?: (span: LiveSpan, window?: number) => void;
  /** A live run's trigger; the user sets it (the trigger key, T) and drags its level; `onTrigger` hears it. */
  trigger?: LiveTrigger;
  onTrigger?: (trigger: LiveTrigger | undefined) => void;
  /** An instrument's screen (the Scope): the plot alone, in the screen's inks, its state the instrument's. */
  screen?: ResultsScreen;
  /** What is drawn, as the app chooses it and changes it: the plot then has no signals' keys, file chips, Add signal,
   * view switch or saved views, and its CSV is every file's. */
  shown?: ResultsShown;
  /** More › Export and Import: the app writes each file at the path the user gave (`usePickSave`: the system's save
   * dialog, or the path typed). Without it, each is a browser download. */
  save?: ResultsSave;
  /** The home folder, for the typed path's ~. */
  home?: string;
  /** The app, for an edit's Undo in the Edited chip's list: a file the pbr service holds. Without it, no Undo. */
  app?: string;
  appVersion?: string;
  /** More › Import › CSV or MAT: the service made this `.pbr`, at `path`; the app opens it. Without it, no Import. */
  onImport?: (results: RemoteResults, path: string) => void;
  /** The service an import goes to while the run shown isn't one it holds: an app whose page isn't at its server's root
   * (a shared hub's) gives the client it opens files with. */
  client?: PbrClient;
  /** What an export did, or why it failed: for the app's toast. */
  onNotice?: (text: string, failed?: boolean) => void;
  className?: string;
};

/** The point under the pointer: its time (or x) and where it is. */
type Hover = { x: number; px: number; py: number };

const Y_AXIS = 44;
const fileOf = (f: ResultsInput | ResultsPlotFile): ResultsPlotFile => ("results" in f ? f : { results: f });
/** What a picture and a figure's export call a file. */
const fileName = (f: ResultsPlotFile, i: number) =>
  f.label ?? String(f.results.manifest.title ?? (i ? `compared ${i}` : ""));

export function ResultsPlot({
  results,
  view: initial,
  onSaveView,
  onCompare,
  onRemove,
  link,
  partOf,
  wheel = "always",
  layout: initialLayout = "axes",
  small = false,
  className,
  span: spanProp = "tracking",
  window: windowProp,
  onSpan,
  trigger: triggerProp,
  onTrigger,
  screen,
  shown,
  save,
  home: homeFolder,
  app,
  appVersion,
  onImport,
  client,
  onNotice,
}: ResultsPlotProps) {
  // A file the service is still writing is drawn as a live source that follows it.
  const given = results.map(fileOf);
  const followed = useFollowed(
    given.map((f) => f.results),
    (e) => setFailed(e.message),
  );
  const files = given.map((f) => ({ ...f, results: followed(f.results) }));
  const main = files[0]?.results;
  const chosen = screen ? undefined : shown;
  /** What a file calls a signal of the plot. */
  const idIn = (id: string, file: number) => files[file]?.names?.[id] ?? id;
  const namesKey = JSON.stringify(files.map((f) => f.names ?? null));
  // Each file's traces, read on demand and kept while the file is the same.
  const sources = useRef(new Map<ResultsInput, TraceSource>());
  const root = useRef<HTMLDivElement>(null);
  const short = useShort(root);
  const sourceOf = (r: ResultsInput, i: number) => {
    let s = sources.current.get(r);
    if (!s || s.file !== i) sources.current.set(r, (s = new TraceSource(r, i)));
    return s;
  };

  const [viewState, setView] = useState<PlotView>(() => viewFrom(initial ?? main?.views[0], main as ResultsInput));
  const [layoutState, setLayout] = useState<PlotLayout>(initialLayout);
  const [gridState, setGrid] = useState(true);
  const [toolState, setTool] = useState<"pan" | "zoom">("pan");
  const [cursorsState, setCursorsState] = useState<[number, number] | null>(viewState.cursors);
  // What is shown may be given: on a screen it is the instrument's (its mode, every signal, each keeping its colour, but
  // the hidden), in `shown` the app's (each signal in the unit its file asks for, where the first view said no other).
  const givenKey = screen
    ? JSON.stringify([screen.mode, screen.hidden, main?.signals.map((s) => s.id)])
    : chosen
      ? JSON.stringify([chosen.mode, chosen.signals, namesKey])
      : "";
  const view = useMemo<PlotView>(() => {
    if (screen && main)
      return { ...viewState, mode: screen.mode, signals: main.signals.map((s) => s.id), hidden: [...screen.hidden] };
    if (!chosen || !main) return viewState;
    const units = displayUnitsOf(main, chosen.signals, (id) => idIn(id, 0));
    const displayUnits = { ...units, ...viewState.displayUnits };
    // the first view's ranges are its own mode's: a span in time is none in x–y
    const ranges = chosen.mode === viewState.mode ? {} : { x: null, y: {} };
    return { ...viewState, ...ranges, mode: chosen.mode, signals: [...chosen.signals], hidden: [], displayUnits };
  }, [viewState, givenKey, main]); // eslint-disable-line react-hooks/exhaustive-deps -- by its key
  const layout: PlotLayout = screen ? "lanes" : layoutState;
  const grid = screen ? screen.grid : gridState;
  const tool = screen ? screen.tool : toolState;
  const cursors = screen ? screen.cursors : cursorsState;
  const setCursors = (c: [number, number] | null) => (screen ? screen.onCursors(c) : setCursorsState(c));
  const ylog = !!screen?.ylog && view.mode === "time";
  const [hover, setHover] = useState<Hover | null>(null);
  const [shownFiles, setShownFiles] = useState<boolean[]>([]);
  const [diff, setDiff] = useState(false);
  const [traces, setTraces] = useState<Trace[]>([]);
  const [events, setEvents] = useState<ResultsRecord[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [atHome, setAtHome] = useState(!view.x);
  /** The span held where the user put it (a pan, a zoom, freeze): a live run's window doesn't follow it then. */
  const [held, setHeld] = useState(!!view.x);
  const theme = useThemeVersion(root);

  // ---- A live run: the window it follows, its trigger; redrawn as it grows ----
  const liveRun: LiveResults | null =
    (files.map((f) => f.results).find((r) => isLive(r) && r.live) as LiveResults | undefined) ?? null;
  /** Counts the live run's changes React draws (the readouts, x–y and fft), at most ten a second. */
  const [liveVersion, setLiveVersion] = useState(0);
  const [liveSpan, setLiveSpan] = useState<LiveSpan>(spanProp);
  const [liveWindow, setLiveWindow] = useState<number | undefined>(windowProp);
  useEffect(() => {
    setLiveSpan(spanProp);
    setLiveWindow(windowProp);
  }, [spanProp, windowProp]);
  const [trigger, setTriggerState] = useState<LiveTrigger | undefined>(triggerProp);
  const triggerKey = JSON.stringify(triggerProp ?? null);
  /** A single trigger armed again (Freeze, after it fired): the run's time then. */
  const armed = useRef(-Infinity);
  useEffect(() => {
    armed.current = -Infinity; // another trigger
    setTriggerState(triggerProp);
  }, [triggerKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [triggered, setTriggered] = useState<number | null>(null);
  const triggeredRef = useRef<number | null>(null);
  /** The window the live run is followed by, as last worked out; a pan or zoom holds it (zoom.x) instead. */
  const follow = useRef<Range | null>(null);
  /** The trigger's level while its handle is dragged. */
  const dragLevel = useRef<number | null>(null);

  // A new first file starts again from its own view; the live source that follows the same file keeps it.
  const first = useRef(given[0]?.results);
  useEffect(() => {
    if (first.current === given[0]?.results || !main) return;
    first.current = given[0]?.results;
    const v = viewFrom(initial ?? main.views[0], main);
    setView(v);
    if (!screen) setCursors(v.cursors);
    const x = chosen && chosen.mode !== v.mode ? null : v.x;
    zoom.current = { x, y: {} };
    setAtHome(!x);
    setHeld(!!x);
  }, [main, initial]); // eslint-disable-line react-hooks/exhaustive-deps

  // The traces of the shown signals in every file, and the first file's events.
  const fileKey = files.map((f) => f.results);
  // A file edited under the plot (an undo in its Edited chip) is the same object with other data: read all again.
  const [edition, setEdition] = useState(0);
  const readAgain = () => {
    sources.current.clear();
    differing.current.clear();
    setEdition((n) => n + 1);
  };
  // x–y and fft take every sample, of a long table the service holds too; so does a difference it can't give, when a
  // compared file isn't read from where the first is.
  const oneService =
    isRemote(main) &&
    main.serves("difference") &&
    files.every((f) => isRemote(f.results) && f.results.where === main.where);
  const diffShown = diff && !chosen; // Δ is the legend's
  const whole = view.mode !== "time" || (diffShown && !oneService);
  useEffect(() => {
    let live = true;
    setLoading(true);
    Promise.all(fileKey.map((r, i) => sourceOf(r, i).traces([...new Set(view.signals.map((s) => idIn(s, i)))], whole)))
      .then((all) => live && (setTraces(all.flat()), setFailed(null)))
      .catch((e: Error) => live && setFailed(e.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [view.signals.join("\n"), namesKey, whole, edition, ...fileKey]); // eslint-disable-line react-hooks/exhaustive-deps -- by identity
  useEffect(() => {
    let live = true;
    main
      ?.events()
      .then((e) => live && setEvents(e))
      .catch(() => live && setEvents([]));
    return () => {
      live = false;
    };
  }, [main, edition]);

  // Differences: each compared file's trace minus the first file's, of the same column: the service's own where either
  // is thinned (a long table it holds), else worked out here.
  const pairs = useMemo(
    () =>
      traces.flatMap((b) => {
        const id = b.file ? view.signals.find((s) => idIn(s, b.file) === b.signal.id) : undefined;
        if (id === undefined) return [];
        const element = (t: Trace) => t.column.slice(t.signal.id.length);
        const a = traces.find((t) => t.file === 0 && t.signal.id === idIn(id, 0) && element(t) === element(b));
        return a ? [{ a, b }] : [];
      }),
    [traces, view.signals, namesKey], // eslint-disable-line react-hooks/exhaustive-deps -- the names by their key
  );
  const differing = useRef(new Map<ResultsInput, DifferenceSource>());
  const differenceOf = (file: number) => {
    const [base, other] = [files[0]!.results as RemoteResults, files[file]!.results as RemoteResults];
    let d = differing.current.get(other);
    if (!d || d.base !== base) differing.current.set(other, (d = new DifferenceSource(base, other)));
    return d;
  };
  /** The service's differences, by the compared file's trace. */
  const [served, setServed] = useState<ReadonlyMap<Trace, Trace>>(new Map());
  useEffect(() => {
    if (!diffShown || !oneService) return;
    let live = true;
    const long = pairs.filter(({ a, b }) => a.thinned || b.thinned);
    Promise.all(long.map(async ({ a, b }) => [b, await differenceOf(b.file).trace(a, b)] as const))
      .then((all) => live && setServed(new Map(all)))
      .catch((e: Error) => live && setFailed(e.message));
    return () => {
      live = false;
    };
  }, [diffShown, oneService, pairs]); // eslint-disable-line react-hooks/exhaustive-deps -- the files are the pairs' own
  const differences = useMemo(
    () =>
      diffShown
        ? pairs.flatMap(({ a, b }) => (a.thinned || b.thinned ? (served.get(b) ?? []) : [difference(a, b)]))
        : [],
    [diffShown, pairs, served],
  );
  /** The sources of the differences drawn: looked at and read out as the files' are. */
  const differencesOf = () =>
    diffShown ? files.flatMap((f) => differing.current.get(f.results) ?? []) : ([] as DifferenceSource[]);
  const filesShown = files.map((_, i) => !!chosen || shownFiles[i] !== false);
  // What data edits of the shown files changed, shaded on the time axis (files the service holds).
  const [edited, setEdited] = useState<readonly (readonly [number, number])[]>([]);
  useEffect(() => {
    let live = true;
    const of = files.flatMap((f, i) => (filesShown[i] && isRemote(f.results) && f.results.edited ? [f.results] : []));
    Promise.all(of.map((r) => r.edits()))
      .then((all) => {
        const marks = all.flat().filter((m) => m.what === "data" && m.in_force);
        if (live) setEdited(marks.flatMap((m) => (m.spans ?? []).map((s) => [s.from, s.to] as const)));
      })
      .catch(() => live && setEdited([]));
    return () => {
      live = false;
    };
  }, [filesShown.join(), edition, ...fileKey]); // eslint-disable-line react-hooks/exhaustive-deps -- by identity
  /** The chip of a file the service holds: nothing while no data edit of it is in force. */
  const chipOf = (r: ResultsInput) =>
    isRemote(r) ? (
      <EditedChip results={r} app={app} appVersion={appVersion} onChange={readAgain} onNotice={onNotice} />
    ) : undefined;
  // the app's lines by what they say, not by the function, which may be new at each render
  const linesKey = chosen?.line
    ? JSON.stringify(view.signals.map((id) => files.map((_, i) => chosen.line!(id, i))))
    : "";
  const { drawn, axes } = useMemo(() => {
    let seen = traces.filter((t) => filesShown[t.file]);
    // the app's x–y has the first signal as x: a file without it has no curve, rather than its next signal as x
    if (chosen && view.mode === "xy") {
      const x = new Set(seen.filter((t) => t.signal.id === idIn(view.signals[0], t.file)).map((t) => t.file));
      seen = seen.filter((t) => x.has(t.file));
    }
    const shownDifferences = differences.filter((d) => filesShown[d.file]);
    return drawnOf(seen, view, { layout, differences: shownDifferences, idIn, line: chosen?.line });
  }, [traces, view, layout, differences, filesShown.join(), namesKey, linesKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const span = useMemo(() => timeSpan(traces), [traces, liveVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const mode = view.mode;
  const laned = mode === "time" && axes.some((a) => a.lane > 0);

  // ---- What uPlot reads when it draws: this render's, through refs ----
  const zoom = useRef<{ x: Range | null; y: Record<string, Range | null> }>({ x: view.x, y: {} });
  const drawnRef = useLatest(drawn);
  const axesRef = useLatest(axes);
  const spanRef = useLatest(span);
  const eventsRef = useLatest(events);
  const editedRef = useLatest(edited);
  const cursorsRef = useLatest(cursors);
  const hoverRef = useLatest(hover);
  const toolRef = useLatest(tool);
  const tracesRef = useLatest(traces);
  const triggerRef = useLatest(mode === "time" ? trigger : undefined);
  const liveRef = useLatest(liveRun);
  const liveCfg = useLatest({ span: liveSpan, window: liveWindow });
  const viewRef = useLatest(view);
  const bands = useRef<Range[]>([]);
  /** What a y range set by hand is kept by (`zoom.y`): in time its axis' unit, so that it stays with that unit as
   * axes come and go; in x–y and fft the one scale. */
  const zoomKey = (scale: string) =>
    mode === "time" ? (axesRef.current.find((a) => a.scale === scale)?.unit ?? scale) : scale;
  // The view's y ranges (by unit), until the user sets others.
  const yFromView = useRef(view.y);
  useEffect(() => {
    yFromView.current = view.y;
  }, [view.y]);

  // x–y and fft data, made again when what they show or the span changes.
  const xy = useMemo(
    () => (mode === "xy" ? xyPairs(drawn).map((p) => ({ ...p, data: xyData(p.x, p.y) })) : null),
    [mode, drawn, liveVersion], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // x–y draws a trace against its file's first: with one signal shown there is no pair, and a sentence says so
  const unpaired = !screen && !!xy && !xy.length;
  const [fftSpan, setFftSpan] = useState<Range | null>(null);
  const fft = useMemo(() => {
    if (mode !== "fft" || !span) return null;
    const [a, b] = fftSpan ?? (liveRun ? follow.current : null) ?? span;
    return drawn.map((d) => fftData(d, a, b));
  }, [mode, drawn, span, fftSpan, liveVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const xyRef = useLatest(xy);
  const fftRef = useLatest(fft);

  const inks = (): Inks => {
    const el = host.current;
    if (screen) return screenInks(el);
    return {
      text: token("--text", "#161616", el),
      muted: token("--text-muted", "#4f4f4a", el),
      line: token("--line", "#dcdcd8", el),
      strong: token("--line-strong", "#cfcfca", el),
      ink: token("--line-ink", "#161616", el),
      bg: token("--surface-panel", "#f4f4f2", el),
      font: token("--font-mono", "monospace", el),
      edited: token("--edited", "#b03d0a", el),
    };
  };

  const host = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  const me = useRef({});
  // The room the labels need: each y axis's width, and the margins the x labels hang over into.
  const rooms = useRef(new Map<string, Held>());
  const roomOf = (key: string, slack: number) => {
    let h = rooms.current.get(key);
    if (!h) rooms.current.set(key, (h = heldWidth(slack)));
    return h;
  };
  // each keeps its room: uPlot's `size` and padding hold on to them
  const fitAgain = () => {
    for (const h of rooms.current.values()) h.reset();
  };

  /** The view moved (a pan, a zoom, Home): Home's key shows it, linked plots follow. */
  const moved = () => {
    const homeNow = zoom.current.x === null && Object.values(zoom.current.y).every((r) => !r);
    setAtHome(homeNow);
    setHeld(zoom.current.x !== null);
    if (mode === "time") link?.set(zoom.current.x, me.current);
  };
  const home = () => {
    zoom.current = { x: null, y: {} };
    fitAgain();
    // A screen's Fit follows with the instrument's own window again (a wheel zoom while live changed it).
    if (screen) {
      setLiveWindow(windowProp);
      liveCfg.current = { ...liveCfg.current, window: windowProp };
      triggeredRef.current = null;
      setTriggered(null);
    }
    yFromView.current = {};
    setFftSpan(null);
    advance.current();
    plot.current?.redraw(true, true);
    moved();
  };

  /** The trigger source's trace as drawn (the first file's), for its scale, colour and unit. */
  const triggerDrawn = (t: LiveTrigger) =>
    drawnRef.current.find((d) => !d.diff && d.trace.file === 0 && d.trace.signal.id === t.source);

  /** The live run's window worked out again from its samples now: the last window, the whole run or the trigger's;
   * a single trigger that fired holds it. Nothing moves while the user holds a span of their own. */
  const advance = useRef(() => {});
  advance.current = () => {
    const run = liveRef.current;
    if (!run) return;
    spanRef.current = timeSpan(tracesRef.current);
    // a run that started again, or a replay scrubbed back: what it was armed at is not of this run
    if (spanRef.current && spanRef.current[1] < armed.current) armed.current = -Infinity;
    if (zoom.current.x) return;
    const tr = triggerRef.current;
    const res = liveRange({
      bounds: spanRef.current,
      span: liveCfg.current.span,
      window: liveCfg.current.window,
      running: run.running,
      replay: run.playhead !== null,
      fft: viewRef.current.mode === "fft",
      trigger: tr,
      after: tr?.single ? armed.current : undefined,
      source: tr ? (triggerDrawn(tr)?.trace.minmax ?? null) : null,
      held: follow.current,
    });
    follow.current = res.x;
    if (res.triggered !== triggeredRef.current) {
      triggeredRef.current = res.triggered;
      setTriggered(res.triggered);
    }
    if (res.triggered !== null && tr?.single && run.running && res.x) {
      zoom.current.x = res.x;
      moved();
    }
  };

  // The live run's changes: its traces grown, the window moved, the plot redrawn on the next frame; what React draws
  // (the readouts, x–y and fft, the events, the status) at most ten times a second. In a panel's content that is off the
  // samples are still taken in and the window moves, but nothing is drawn until it shows again.
  const panelShown = usePanelShown();
  const drawing = useLatest(panelShown);
  const wake = useRef(() => {});
  const fileIds = files.map((f) => f.results);
  useEffect(() => {
    const runs = fileIds.filter(isLive);
    if (!runs.length) return;
    let raf = 0,
      last = 0,
      later: ReturnType<typeof setTimeout> | 0 = 0;
    const show = () => {
      last = performance.now();
      setLiveVersion((n) => n + 1);
      void runs[0].events().then((e) => setEvents((old) => (old.length === e.length ? old : e)));
    };
    const tick = () => {
      raf = 0;
      let grew = false;
      for (const src of sources.current.values()) grew = src.refresh() || grew;
      advance.current();
      if (!drawing.current) return grew;
      plot.current?.redraw(true);
      if (performance.now() - last > 100) show();
      else if (!later)
        later = setTimeout(() => {
          later = 0;
          show();
        }, 100);
      return grew;
    };
    wake.current = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const stops = runs.map((r) => r.subscribe(() => wake.current()));
    wake.current();
    return () => {
      for (const stop of stops) stop();
      if (raf) cancelAnimationFrame(raf);
      if (later) clearTimeout(later);
      wake.current = () => {};
    };
  }, fileIds); // eslint-disable-line react-hooks/exhaustive-deps -- by identity
  useEffect(() => {
    if (panelShown) wake.current();
  }, [panelShown]);
  // A new window, trigger or mode, or new traces: worked out again at once.
  useEffect(() => {
    if (!liveRun) return;
    follow.current = null;
    triggeredRef.current = null;
    setTriggered(null);
    wake.current();
  }, [trigger, liveSpan, liveWindow, mode, traces]); // eslint-disable-line react-hooks/exhaustive-deps

  const setTrigger = (t: LiveTrigger | undefined) => {
    armed.current = -Infinity;
    setTriggerState(t);
    onTrigger?.(t);
  };
  /** F: hold the window where it is; again, follow the run. */
  const toggleFreeze = () => {
    const u = plot.current;
    if (!liveRun || !u || mode !== "time") return;
    if (zoom.current.x) {
      // a trigger set to Once that has fired: going on arms it again, for an edge from now on
      if (trigger?.single && triggeredRef.current !== null) armed.current = spanRef.current?.[1] ?? -Infinity;
      return home();
    }
    zoom.current.x = [u.scales.x.min ?? 0, u.scales.x.max ?? 1];
    moved();
  };
  /** T: a rising trigger on the first shown signal, at the middle of what it shows; again, none. */
  const toggleTrigger = () => {
    if (!liveRun || mode !== "time") return;
    if (trigger) return setTrigger(undefined);
    const d = drawnRef.current.find((x) => !x.diff && x.trace.file === 0);
    const u = plot.current;
    if (!d) return;
    const e = d.trace.minmax.extent(u?.scales.x.min ?? -Infinity, u?.scales.x.max ?? Infinity);
    const level = e ? +((e[0] + e[1]) / 2).toPrecision(3) : 0;
    setTrigger({ source: d.trace.signal.id, level, edge: "rising" });
  };

  // ---- A long table the service holds: thinned over what is shown, its readouts the service's own values ----
  /** Counts the times thinned samples or values arrived, so that what React draws of them is drawn again. */
  const [, setLooked] = useState(0);
  const lookLater = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Called as the plot draws: a moment after what it shows last moved, the samples there are asked for. */
  const lookRef = useRef<(x0: number, x1: number, pixels: number) => void>(() => {});
  lookRef.current = (x0, x1, pixels) => {
    if (!files.some((f) => isRemote(f.results))) return;
    clearTimeout(lookLater.current);
    lookLater.current = setTimeout(() => {
      const shown = [...files.map((f, i) => sourceOf(f.results, i)), ...differencesOf()];
      Promise.all(shown.map((s) => s.look(x0, x1, pixels)))
        .then((changed) => {
          if (!changed.some(Boolean)) return;
          setLooked((n) => n + 1);
          plot.current?.redraw(true);
        })
        .catch((e: Error) => setFailed(e.message));
    }, 80);
  };
  useEffect(() => () => clearTimeout(lookLater.current), []);
  const readAt = mode === "time" ? (cursors ?? (hover ? [hover.x] : [])).join() : "";
  useEffect(() => {
    if (!readAt) return;
    const later = setTimeout(() => {
      const xs = readAt.split(",").map(Number);
      // without the service's values the readouts keep the ones between the thinned samples
      const shown = [...files.map((f, i) => sourceOf(f.results, i)), ...differencesOf()];
      Promise.all(shown.map((s) => s.read(xs)))
        .then((read) => read.some(Boolean) && setLooked((n) => n + 1))
        .catch(() => {});
    }, 60);
    return () => clearTimeout(later);
  }, [readAt, traces, differences]); // eslint-disable-line react-hooks/exhaustive-deps -- the files are the traces' own

  // The mode given from outside changed (the instrument's, or the app's): x–y and fft fit their own data, every mode
  // its own y. Before the plot is made again, so that it is made over the new ranges.
  const lastMode = useRef(mode);
  useLayoutEffect(() => {
    const was = lastMode.current;
    lastMode.current = mode;
    if ((!screen && !chosen) || was === mode) return;
    // the app's fft is of the span its plot showed in time, as the plot's own switch does it
    setFftSpan(chosen && mode === "fft" && was === "time" ? zoom.current.x : null);
    zoom.current = { x: mode === "time" ? zoom.current.x : null, y: {} };
    moved();
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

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
    screen ? [screen.draw, ylog, !!screen.small] : null,
  ]);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || !drawn.length || unpaired || !span) return;
    const ink = inks();
    const size = screen ? 11 : 10;
    const font = `${size}px ${ink.font}`;
    // What the plot keeps over its drawing and under it for the time labels. A small card keeps under it only what
    // those take: its drawing has half of the screen.
    const over = screen ? (screen.small ? 6 : 14) : 18;
    const under = screen?.small ? 18 : 22;
    // A screen's grid is dotted, as an oscilloscope's graticule.
    const gridLine = grid ? { stroke: ink.line, width: 1, ...(screen ? { dash: [2, 4] } : {}) } : { show: false };
    // A screen writes its numbers as uPlot does; neighbouring ticks never read the same on either.
    const written = screen ? localTick : tickText;
    const fmt = (_u: uPlot, splits: number[]) => tickLabels(splits, written);
    const yAxisSize = screen?.small ? 36 : Y_AXIS;
    rooms.current.clear();
    const axis = (
      scale: string,
      side: 0 | 1 | 2 | 3,
      withGrid: boolean,
      labels?: () => readonly string[],
    ): uPlot.Axis => ({
      scale,
      side,
      stroke: ink.muted,
      font,
      grid: withGrid ? gridLine : { show: false },
      ticks: { show: false },
      // a y axis: as wide as its labels and its unit need, `yAxisSize` at least
      size: side === 2 ? under : yGutter(roomOf(scale, Y_SLACK), yAxisSize, font, 6, labels),
      gap: 4,
      // Round time ticks with room between them (the mockup's 0 … 5 s), the y axes' a little closer; a screen keeps
      // uPlot's own spacing.
      values: fmt,
      ...(side === 2
        ? {
            space: (_u: uPlot, _i: number, min: number, max: number, length: number) =>
              tickSpace(min, max, length, screen ? 50 : 64, written),
          }
        : screen
          ? {}
          : { space: 36 }),
    });
    const xr = (): Range => {
      if (mode === "xy") return extentOf(...(xyRef.current ?? []).map((p) => p.data.x)) ?? [0, 1];
      if (mode === "fft") {
        const f = fftRef.current?.find((s) => s.f.length)?.f;
        return f ? [f[0], f[f.length - 1]] : [1, 10];
      }
      return spanRef.current ?? span;
    };
    /** The x range drawn: the user's, the live window, or the data's. uPlot works out the y scales before it sets the
     * x scale's new range, so they read it here, not from the scale. Never of zero width: uPlot wouldn't redraw again. */
    const xNow = (): Range =>
      drawableX(
        zoom.current.x ?? (liveRef.current && mode === "time" ? follow.current : null) ?? xr(),
        mode === "time" ? "time" : mode === "fft" ? "log" : "value",
      );
    const yRange =
      (k: number, scale: string, unit: string): uPlot.Scale.Range =>
      () => {
        const z = zoom.current.y[zoomKey(scale)] ?? (laned ? null : (yFromView.current[unit] ?? null));
        let lo: number | null = null,
          hi: number | null = null;
        if (mode === "time") {
          const [x0, x1] = xNow();
          const e = scaleExtent(drawnRef.current, scale, x0, x1, ylog && !laned);
          if (e) [lo, hi] = e;
        } else if (mode === "xy") {
          const e = extentOf(...(xyRef.current ?? []).map((p) => p.data.y));
          if (e) [lo, hi] = e;
        } else {
          const e = extentOf(...(fftRef.current ?? []).map((s) => s.db));
          if (e) [lo, hi] = e;
        }
        const [a, b] = yScaleRange(lo, hi, { view: laned ? null : z, log: ylog && !laned });
        bands.current[k] = [a, b];
        return laned ? laneRange(a, b, k, axes.length) : [a, b];
      };
    const scales: Record<string, uPlot.Scale> = {
      x: {
        time: false,
        ...(mode === "fft" ? { distr: 3 } : {}),
        range: xNow,
      },
    };
    const yAxes: uPlot.Axis[] = [];
    const yKeys = mode === "time" ? axes : axes.slice(0, 1);
    yKeys.forEach((a, k) => {
      scales[a.scale] = { range: yRange(k, a.scale, a.unit), ...(ylog && !laned ? { distr: 3 } : {}) };
      if (laned) {
        // The lanes' one axis: its width holds the labels drawLanes writes. Lanes too low to have the unit over
        // their data have it left of them, beside a tick: the axis holds both, where units are written at all.
        const inLanes = () => {
          const high = el.clientHeight - over - under;
          const beside = lanesTight(high, axes.length, size) && unitsApart(high, axes.length, size);
          return bands.current.flatMap(([lo, hi], j) => {
            const { ticks, labels } = laneLabels(lo, hi);
            return beside ? [...labels, `${axes[j]?.unit} ${labels[oneTick(ticks)]}`] : labels;
          });
        };
        if (!k) yAxes.push({ ...axis(a.scale, 3, false, inLanes), splits: () => [] });
      } else yAxes.push(axis(a.scale, a.side === "left" ? 3 : 1, k === 0, screen ? undefined : () => [a.unit]));
    });
    // Every trace in x–y and fft is on the first scale: one unit (or dB) up the side.
    const scaleOf = (d: Drawn) => (mode === "time" ? d.scale : axes[0].scale);
    const series: uPlot.Series[] = [{}];
    const paths = timePaths(
      () => drawnRef.current,
      () => spanRef.current?.[1],
      screen
        ? { smooth: screen.draw === "smooth", dots: screen.draw === "points", rings: screen.draw === "line+points" }
        : {},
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
        stroke: screen ? screenColour(d.slot, el) : seriesColor(d.slot, el),
        width: screen ? 1.5 : d.diff ? 1.2 : 1.6,
        dash: screen ? screenDash(d.slot) : d.dash,
        spanGaps: false,
        points: { show: false },
        paths: built,
      });
    const yScaleKeys = () => (laned ? [] : yKeys.map((a) => a.scale));
    const units = (us: string[]) => [...new Set(us)].join(", ");
    // what stands after the x axis: its unit; in x–y the signal it is, which the legend doesn't list (a screen writes
    // nothing there, so it keeps the unit's room only)
    const xTitle = () =>
      mode === "time"
        ? "s"
        : mode === "fft"
          ? "Hz"
          : units((xyRef.current ?? []).map((p) => (screen ? p.x.unit : axisName(p.x))));
    let drawStart = 0;
    const opts: uPlot.Options = {
      width: Math.max(1, el.clientWidth),
      height: Math.max(1, el.clientHeight),
      pxAlign: 0,
      legend: { show: false },
      // Room for half the first and last x labels, and the unit after the last.
      padding: [
        over,
        xEdge(
          roomOf("x right", X_SLACK),
          screen ? 18 : axes.some((a) => a.side === "right") && !laned && mode === "time" ? 0 : 22,
          font,
          xTitle,
        ),
        0,
        xEdge(roomOf("x left", X_SLACK), 0, font),
      ],
      scales,
      // A screen has its graticule both ways; a plot, its y grid only.
      axes: [axis("x", 2, !!screen), ...yAxes],
      series,
      select: { show: !small, left: 0, top: 0, width: 0, height: 0 },
      cursor: small ? { show: false } : cursorBind(() => toolRef.current === "zoom"),
      plugins: [sharpCanvas()],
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
            for (const [k, r] of Object.entries(box.y)) zoom.current.y[zoomKey(k)] = r;
            if (mode === "fft") setFftSpan(null);
            u.redraw(true);
            moved();
          },
        ],
        drawAxes: [
          (u) => {
            // behind the traces; how many spans are drawn, for a test or a host that asks
            if (mode === "time") {
              const n = drawEdited(u, editedRef.current, ink);
              u.root.parentElement?.closest(".pb-results")?.setAttribute("data-edited", String(n));
            }
            if (laned)
              drawLanes(
                u,
                axesRef.current.map((a) => a.unit),
                bands.current,
                ink.muted,
                grid ? { stroke: ink.line, dash: !!screen } : null,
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
            const y0 = axesRef.current[0];
            const shownAxes = laned
              ? []
              : mode === "time"
                ? yKeys
                : [{ ...y0, unit: mode === "fft" ? "dB" : units(axisUnits(pairs.map((p) => p.y))) }];
            // A screen writes its units in its corners itself (the instrument's chrome).
            if (!screen) drawUnits(u, shownAxes, xTitle(), ink);
            if (mode === "xy" && screen)
              drawNewest(
                u,
                pairs.map((p) => {
                  const k = p.data.x.length - 1;
                  return { x: p.data.x[k], y: p.data.y[k], scale: axes[0].scale, colour: screenColour(p.y.slot, el) };
                }),
              );
            if (mode === "time") {
              lookRef.current(u.scales.x.min ?? 0, u.scales.x.max ?? 0, u.bbox.width / (devicePixelRatio || 1));
              drawEvents(u, eventsRef.current, ink);
              const tr = triggerRef.current;
              const src = tr && triggerDrawn(tr);
              if (tr && src)
                drawTrigger(
                  u,
                  {
                    level: convert(dragLevel.current ?? tr.level, src.conv),
                    scale: src.scale,
                    at: triggeredRef.current,
                    // A screen's trigger is in its first trace colour, the accent, whatever its source.
                    colour: screen ? screenColour(0, u.root) : seriesColor(src.slot, u.root),
                  },
                  ink,
                );
              const cs = cursorsRef.current;
              if (cs && screen)
                drawXCursors(u.ctx, u, cs, {
                  labels: ["1", "2"],
                  ink: ink.ink,
                  screenBg: ink.bg,
                  r: devicePixelRatio || 1,
                });
              else if (cs) drawCursors(u, cs, ink);
              if (hoverRef.current && !cs) drawHoverLine(u, hoverRef.current.x, ink);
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
  }, [cursors, xy, fft, view.y, events, edited, drawn]);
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

  const noHover = useRef<Hover | null>(null);
  const pointer = usePlotPointer<Hover>({
    plot,
    host,
    interactive: !small,
    wheel: screen ? "screen" : wheel,
    x: { log: mode === "fft" },
    yScales: () => (laned ? [] : (mode === "time" ? axes : axes.slice(0, 1)).map((a) => ({ key: a.scale, log: ylog }))),
    setX: (r) => {
      zoom.current.x = r;
    },
    // On a screen following a live run, a wheel's zoom is its new window: it goes on following.
    setWheelX: (r) => {
      if (screen && liveRun?.running && !zoom.current.x && mode === "time") {
        setLiveWindow(r[1] - r[0]);
        liveCfg.current = { ...liveCfg.current, window: r[1] - r[0] };
        advance.current();
      } else zoom.current.x = r;
    },
    setY: (key, r) => {
      zoom.current.y[zoomKey(key)] = r;
    },
    keep: () => {
      const { x, y } = zoom.current;
      const was = { x, y: { ...y } };
      return () => {
        zoom.current = was;
      };
    },
    tool: toolRef,
    cursors: cursorsRef,
    setCursors: (c) => {
      cursorsRef.current = c;
      setCursors(c);
    },
    // A screen has no hover readout: its cursors are its readout.
    hover: screen ? noHover : hoverRef,
    setHover: screen ? () => {} : setHover,
    sample: (u, p) => {
      const x = u.posToVal(p.x, "x");
      return Number.isFinite(x) ? { x, px: p.x, py: p.y } : null;
    },
    onView: () => moved(),
    onHome: home,
  });

  // The trigger's level: a drag that starts on its handle (the plot's right edge, at the level) moves it.
  const levelDrag = useRef(false);
  const onLevel = (e: { clientX: number; clientY: number }) => {
    const u = plot.current;
    const src = trigger && mode === "time" && triggerDrawn(trigger);
    if (!u || !src) return null;
    const r = u.over.getBoundingClientRect();
    const k = scaleOf(u.over);
    return { u, src, x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k, w: r.width / k };
  };
  const onPointerDown = (e: ReactPointerEvent) => {
    if (screen && mode !== "time") return; // a screen's x–y and fft hold still
    const at = e.button === 0 && !small ? onLevel(e) : null;
    if (at && trigger) {
      const y = at.u.valToPos(convert(trigger.level, at.src.conv), at.src.scale);
      if (at.x > at.w - 18 && at.x <= at.w && Math.abs(y - at.y) < 9) {
        levelDrag.current = true;
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        e.stopPropagation();
        return;
      }
    }
    pointer.onPointerDown(e);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const at = levelDrag.current ? onLevel(e) : null;
    if (!at) return pointer.onPointerMove(e);
    const shown = at.u.posToVal(at.y, at.src.scale);
    dragLevel.current = (shown - at.src.conv.offset) / at.src.conv.scale;
    at.u.redraw(false);
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    if (!levelDrag.current) return pointer.onPointerUp(e);
    levelDrag.current = false;
    if ((e.currentTarget as Element).hasPointerCapture(e.pointerId))
      (e.currentTarget as Element).releasePointerCapture(e.pointerId);
    // a finger the browser took for the page's scroll leaves the level where it was
    const level = e.type === "pointercancel" ? null : dragLevel.current;
    dragLevel.current = null;
    if (level !== null && trigger) setTrigger({ ...trigger, level: +level.toPrecision(4) });
    else plot.current?.redraw(false);
  };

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
    if (isCopyPicture(e)) {
      e.preventDefault();
      return exports.copyPicture();
    }
    const k = plotKey(e);
    if (k === "zoom") setTool((t) => (t === "zoom" ? "pan" : "zoom"));
    else if (k === "cursors" && mode === "time") toggleCursors();
    else if (k === "grid") setGrid((g) => !g);
    else if (k === "home") home();
    else if (k === "escape" && tool === "zoom") setTool("pan");
    else if (k === "freeze" && liveRun) toggleFreeze();
    else if (k === "trigger" && liveRun) toggleTrigger();
    else return;
    e.preventDefault();
  };
  /** The view as it is now: the span and ranges the user moved to, the cursors. */
  const current = (): PlotView => {
    const y: Record<string, Range> = {};
    for (const a of axes) {
      const r = zoom.current.y[zoomKey(a.scale)] ?? view.y[a.unit];
      if (r && !laned) y[a.unit] = r;
    }
    return { ...view, x: mode === "time" ? zoom.current.x : null, y, cursors };
  };
  /** A view in the first file's own ids, which is where Save view writes it. */
  const inFirst = (v: PlotView): PlotView => {
    const ids = (list: readonly string[]) => list.map((id) => idIn(id, 0)).filter(Boolean);
    const displayUnits = Object.fromEntries(Object.entries(v.displayUnits).map(([id, u]) => [idIn(id, 0), u]));
    return { ...v, signals: ids(v.signals), hidden: ids(v.hidden), displayUnits };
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

  // ---- More › Export and Import (ResultsExport.tsx): what is drawn now, as a figure, and its time span ----
  const scaleRange = (key: string): Range | null => {
    const sc = plot.current?.scales[key];
    return sc && sc.min != null && sc.max != null && sc.min < sc.max ? [sc.min, sc.max] : null;
  };
  const visible = (): Range | null => (mode === "time" ? (scaleRange("x") ?? span) : null);
  const figure = (): SvgFigure | null => {
    if (!drawn.length || unpaired || !span) return null;
    const y: Record<string, Range> = {};
    for (const a of axes) {
      // In lanes a scale's range spans every lane: only a zoom the user made is a lane's own.
      const r = laned ? zoom.current.y[zoomKey(a.scale)] : scaleRange(a.scale);
      if (r) y[a.scale] = r;
    }
    return drawnFigure(drawn, axes, {
      mode,
      x: mode === "time" ? (visible() ?? span) : mode === "fft" ? (fftSpan ?? span) : span,
      xScale: mode === "time" ? undefined : (scaleRange("x") ?? undefined),
      y: mode === "time" ? y : undefined,
      events: mode === "time" ? events : [],
      end,
      title: typeof main?.manifest.title === "string" ? main.manifest.title : undefined,
      grid,
      files: files.map(fileName),
    });
  };
  // What this plot gives an export of the figure it is part of; alone, it exports itself.
  const part = useLatest(
    (): PlotPart | null =>
      host.current && {
        element: host.current,
        title: partOf?.title ?? "",
        csv: chosen && { results: files, shown: chosen },
        files: files.map((f, i) => ({ results: f.results, label: fileName(f, i) })),
        drawn,
        figure,
      },
  );
  useEffect(() => partOf?.of.join(() => part.current()), [partOf?.of]); // eslint-disable-line react-hooks/exhaustive-deps
  const parts = () => partOf?.of.parts() ?? [];
  const exports = useResultsExport(
    {
      results: main,
      // .pbr and MAT hold one file: what the run shown draws, in this plot and the figure's others
      drawn: () =>
        parts().length
          ? parts().flatMap((p) =>
              p.drawn.flatMap((d) =>
                p.files[d.trace.file]?.results === main ? [{ ...d, trace: { ...d.trace, file: 0 } }] : [],
              ),
            )
          : drawn,
      csv:
        chosen &&
        ((range) =>
          shownCsv(partOf ? parts().flatMap((p) => p.csv ?? []) : [{ results: files, shown: chosen }], range)),
      visible,
      figure: partOf ? () => stacked(parts()) : figure,
      size: () => {
        const b = host.current?.getBoundingClientRect();
        // a figure: its plots' heights, and a row for each one's title
        const high = parts().reduce((h, p) => h + p.element.getBoundingClientRect().height + 16, 0);
        return [b?.width || 720, high || b?.height || 360];
      },
      element: () => host.current,
    },
    { save, home: homeFolder, onImport, client, onNotice },
  );

  const readouts = drawn
    .filter((d) => mode === "time" && (d.trace.file === 0 || d.diff || filesShown[d.trace.file]))
    .slice(0, 8);
  /** What a readout calls a trace: its name as its button says it, an element's with its index, and, of a compared
   * file, the file's number; where the app chooses what is shown, so no chip says which file that is, the file's name. */
  const named = (d: Drawn) => {
    const name = labelOf(d.trace.signal, d.trace.column);
    const label = chosen && files.length > 1 ? files[d.trace.file]?.label : undefined;
    const which = label ?? (d.trace.file ? d.trace.file + 1 : undefined);
    return which === undefined ? name : `${name} (${which})`;
  };
  const status = liveRun
    ? liveStatus({
        running: liveRun.running,
        frozen: held,
        trigger: mode === "time" ? trigger : undefined,
        triggered,
      })
    : undefined;
  const identical = files.map((f, i) => (i && main ? bitIdentical(main, f.results) : null));

  // ---- On a screen: the instrument hears the status, and holds the handle its keys and saves use ----
  const onStatus = screen?.onStatus;
  useEffect(() => {
    if (status) onStatus?.(status);
  }, [status, onStatus]);
  if (screen?.handle)
    screen.handle.current = {
      plot: () => plot.current,
      home,
      toggleFreeze,
      exports: () => exports.items,
      copyPicture: exports.copyPicture,
    };
  if (screen)
    return (
      <div className={`pb-results pb-screen${className ? ` ${className}` : ""}`} data-status={status}>
        <div className={`pb-results-plot${tool === "zoom" ? " tool-zoom" : ""}`}>
          <div
            ref={host}
            className="pb-results-canvas"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={pointer.onDoubleClick}
          />
        </div>
        {exports.element}
      </div>
    );

  return (
    <div
      ref={root}
      className={`pb-results${small ? " small" : ""}${className ? ` ${className}` : ""}`}
      tabIndex={small ? undefined : 0}
      data-status={status}
      onKeyDown={onKeyDown}
      aria-label={main?.manifest.title ? `Results plot: ${String(main.manifest.title)}` : "Results plot"}
    >
      <ResultsControls
        // no row or bar on a thumbnail, or before there is a file; the plot keeps its place
        results={small ? undefined : main}
        short={short}
        // with files compared, each has its chip beside its name instead
        edited={main && (files.length > 1 && !chosen ? undefined : chipOf(main))}
        view={view}
        onView={chosen ? undefined : (v) => setView(v)}
        traces={traces}
        drawn={drawn}
        mode={mode}
        onMode={chosen ? undefined : setMode}
        cursors={!!cursors}
        onCursors={toggleCursors}
        tool={tool}
        onTool={setTool}
        wheel={wheel}
        atHome={atHome}
        onHome={home}
        layout={layout}
        onLayout={setLayout}
        grid={grid}
        onGrid={() => setGrid((g) => !g)}
        views={chosen || !main ? [] : main.views}
        onApplyView={applyView}
        onSaveView={onSaveView && (() => onSaveView(viewTable(inFirst(current()))))}
        onCompare={onCompare}
        exports={exports.items}
        live={
          liveRun && status
            ? {
                status,
                frozen: held && liveRun.running,
                onFreeze: toggleFreeze,
                trigger,
                onTrigger: setTrigger,
                sources: drawn
                  .filter((d) => !d.diff && d.trace.file === 0)
                  .map((d) => ({ id: d.trace.signal.id, label: d.trace.label })),
                span: liveSpan,
                window: liveWindow ?? DEFAULT_WINDOW,
                onSpan: (sp) => {
                  setLiveSpan(sp);
                  onSpan?.(sp, liveWindow);
                  home();
                },
              }
            : undefined
        }
      >
        <div className={`pb-results-plot${tool === "zoom" ? " tool-zoom" : ""}`}>
          <div
            ref={host}
            className="pb-results-canvas"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={pointer.onPointerLeave}
            onDoubleClick={pointer.onDoubleClick}
          />
          {(loading || failed || !drawn.length || unpaired) && (
            <output className={`pb-results-note${failed ? " failed" : ""}`}>
              {failed ??
                (loading
                  ? "Reading…"
                  : !drawn.length
                    ? chosen
                      ? "No signal shown"
                      : view.signals.length && view.signals.every((id) => view.hidden.includes(id))
                        ? "All hidden"
                        : "No signal shown: pick one with Add signal"
                    : !chosen && (main?.signals.length ?? 0) > 1
                      ? "x–y takes two signals: pick another with Add signal"
                      : "x–y takes two signals")}
            </output>
          )}
          {cursors && mode === "time" && drawn.length > 0 && (
            <CursorBox plot={plot.current} cursors={cursors} drawn={readouts} end={end} named={named} />
          )}
          {hover && !cursors && mode === "time" && drawn.length > 0 && (
            <HoverBox plot={plot.current} hover={hover} drawn={readouts} end={end} named={named} />
          )}
        </div>
        {!small && !chosen && (
          <ResultsFiles
            files={files.map((f, i) => ({
              label: f.label ?? String(f.results.manifest.title ?? (i ? `compared ${i}` : "this run")),
              shown: filesShown[i],
              identical: identical[i],
              edited: files.length > 1 ? chipOf(f.results) : undefined,
            }))}
            onFile={(i) => {
              const next = files.map((_, j) => filesShown[j]);
              next[i] = !next[i];
              setShownFiles(next);
            }}
            onRemove={onRemove}
            diff={diff}
            onDiff={() => setDiff((d) => !d)}
          />
        )}
      </ResultsControls>
      {!small && exports.element}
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

/** The range a scale of the plot shows. */
const spanOf = (plot: uPlot | null, scale: string) => {
  const s = plot?.scales[scale];
  return s?.min != null && s.max != null ? s.max - s.min : undefined;
};

const signed = (x: number) => `${x >= 0 ? "+" : "−"}${formatCoord(Math.abs(x))}`;

/** A box over the plot starts at `after` where it fits there, else it ends at `before`, held inside the plot's edges.
 * Its width is that of its names and values, so it is measured. */
function useBoxBeside(plot: uPlot | null, after: number, before: number) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const room = (plot?.root.clientWidth ?? Number.POSITIVE_INFINITY) - 4;
    const width = el.offsetWidth;
    const x = after + width <= room ? after : before - width;
    el.style.left = `${Math.max(4, Math.min(x, room - width))}px`;
  });
  return box;
}

/** The cursors' deltas, beside B (the mockup's box): Δt, then each trace's Δ in its unit. */
function CursorBox({
  plot,
  cursors,
  drawn,
  end,
  named,
}: {
  plot: uPlot | null;
  cursors: [number, number];
  drawn: readonly Drawn[];
  end?: number;
  named: (d: Drawn) => string;
}) {
  const at = (x: number) => (plot ? plot.valToPos(x, "x") + plot.bbox.left / (devicePixelRatio || 1) : 0);
  const box = useBoxBeside(plot, at(Math.max(...cursors)) + 10, at(Math.min(...cursors)) - 10);
  return (
    <div ref={box} className="pb-results-box cursors" aria-label="Cursors">
      <div>
        <span>Δt</span> {formatCoord(cursors[1] - cursors[0])} s
      </div>
      {drawn.map((d) => {
        const a = shownAt(d, cursors[0], end),
          b = shownAt(d, cursors[1], end);
        return (
          <div key={d.trace.key}>
            <span>Δ {named(d)}</span> {a === null || b === null ? "–" : `${signed(b - a)} ${d.unit}`}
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
  named,
}: {
  plot: uPlot | null;
  hover: Hover;
  drawn: readonly Drawn[];
  end?: number;
  named: (d: Drawn) => string;
}) {
  const left = hover.px + (plot ? plot.bbox.left / (devicePixelRatio || 1) : Y_AXIS);
  const box = useBoxBeside(plot, left + 12, left - 12);
  return (
    <div ref={box} className="pb-results-box hover" aria-label="Readout">
      <div>
        <span>t</span> {readCoord(hover.x, spanOf(plot, "x"))} s
      </div>
      {drawn.map((d) => {
        const y = shownAt(d, hover.x, end);
        return (
          <div key={d.trace.key}>
            <i className="pb-results-swatch" style={{ borderColor: seriesColor(d.slot, plot?.root) }} />
            <span>{named(d)}</span> {y === null ? "–" : `${readCoord(y, spanOf(plot, d.scale))} ${d.unit}`}
          </div>
        );
      })}
    </div>
  );
}

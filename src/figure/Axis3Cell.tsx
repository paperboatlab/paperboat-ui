// One 3D axis of a figure, on the 3D stage (SceneView): orbit, zoom, pan and the view cube, and under it the plots'
// bar (PlotBar, as a 2D figure has it): Persp or Iso, a picked point's coordinates or the camera's angles, Fit, and in
// More the grid and what the mouse does.
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { describe } from "../commands/keys.ts";
import { Switch } from "../controls/controls.tsx";
import { tipsRef } from "../menus/tips.ts";
import {
  FoldedTools,
  FoldedView,
  formatCoord,
  paperClass,
  PlotBar,
  type PlotBarProps,
  PlotCaption,
  PlotPopover,
  PlotRow,
  TexText,
  usePlotMenu,
  useShort,
} from "../plot/index.ts";
import { SceneView, type SceneCameraState, type ScenePlotPick } from "../stage/index.ts";
import {
  axis3CameraFor,
  axis3ToSceneData,
  cameraToAzEl,
  interpreterOf,
  sceneYUpToXYZ,
  type SceneAxis3D,
  type Typeset,
} from "./scene.ts";

type Projection = "persp" | "iso";

/** "az 30° · el 20°": the angles in the axis's foot. */
function angleText(azimuth: number, elevation: number): string {
  const deg = (r: number) => `${Math.round((r * 180) / Math.PI)}°`;
  return `az ${deg(azimuth)} · el ${deg(elevation)}`;
}

/** A CSS colour laid over `under`, as the one opaque hex three.js reads (the dark paper's grid has alpha). */
function opaque(color: string, under: string): string {
  const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", {
    willReadFrequently: true,
  });
  if (!g) return color;
  g.fillStyle = under;
  g.fillRect(0, 0, 1, 1);
  g.fillStyle = color;
  g.fillRect(0, 0, 1, 1);
  const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
  return `#${((1 << 24) | (r << 16) | (gr << 8) | b).toString(16).slice(1)}`;
}

/** Whether the frame has its size: the same in five frames running, as a pane slides open round it. */
function useStill(frame: RefObject<HTMLElement | null>): boolean {
  const [still, setStill] = useState(false);
  useEffect(() => {
    let [size, same, next] = ["", 0, 0];
    const look = () => {
      const { clientWidth = 0, clientHeight = 0 } = frame.current ?? {};
      const now = `${clientWidth} ${clientHeight}`;
      same = now === size && clientWidth > 0 ? same + 1 : 0;
      size = now;
      if (same < 4) next = requestAnimationFrame(look);
      else setStill(true);
    };
    look();
    return () => cancelAnimationFrame(next);
  }, [frame]);
  return still;
}

/** The axis's view as the user moves it: the camera (its angles written straight into the foot, not redrawn),
 *  Persp or Iso, the grid, a picked point and the reset. */
function useAxis3View(
  ax: SceneAxis3D,
  stageRef: RefObject<HTMLElement | null>,
  still: boolean,
  globalResetKey: number,
) {
  const [localReset, setLocalReset] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the frame is measured when it stands still and at each reset
  const homeCam = useMemo(() => {
    const { clientWidth = 0, clientHeight = 0 } = stageRef.current ?? {};
    return axis3CameraFor(ax, still ? clientWidth / Math.max(clientHeight, 1) : undefined);
  }, [ax, still, globalResetKey, localReset]);
  const initialGrid = ax.xgridvisible || ax.ygridvisible || ax.zgridvisible;
  const [projection, setProjection] = useState<Projection>(homeCam.projection);
  const [grid, setGrid] = useState(initialGrid);
  const [picked3d, setPicked3d] = useState<{ scene: [number, number, number]; data: [number, number, number] } | null>(
    null,
  );
  // the camera's angles go straight into the bar, not by a render; their place is made anew as it moves
  const angles = useRef(angleText(ax.azimuth, ax.elevation));
  const anglesAt = useRef<HTMLSpanElement | null>(null);
  const writeAngles = useCallback((text: string) => {
    angles.current = text;
    if (anglesAt.current) anglesAt.current.textContent = text;
  }, []);
  const angleRef = useCallback((el: HTMLSpanElement | null) => {
    anglesAt.current = el;
    if (el) el.textContent = angles.current;
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the home camera is set again when a reset is asked (the reset keys are the triggers)
  useEffect(() => {
    setProjection(homeCam.projection);
    setGrid(initialGrid);
    setPicked3d(null);
    writeAngles(angleText(ax.azimuth, ax.elevation));
  }, [ax.azimuth, ax.elevation, globalResetKey, homeCam, initialGrid, localReset, writeAngles]);

  const handleCameraChange = useCallback(
    (cam: SceneCameraState) => {
      const { azimuth, elevation } = cameraToAzEl(cam.eye, cam.target);
      writeAngles(angleText(azimuth, elevation));
    },
    [writeAngles],
  );

  const toggleProj = () => setProjection((p) => (p === "persp" ? "iso" : "persp"));
  const toggleGrid = () => setGrid((g) => !g);
  // The fit draws the view anew: the focus of the one that goes is given to the one that comes, its ring as it was.
  const refocus = useRef<{ focusVisible: boolean } | null>(null);
  const reset3d = () => {
    const had = document.activeElement;
    refocus.current = had && stageRef.current?.contains(had) ? { focusVisible: had.matches(":focus-visible") } : null;
    setPicked3d(null);
    setLocalReset((n) => n + 1);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: each fit is a new view (localReset is the trigger)
  useLayoutEffect(() => {
    const how = refocus.current;
    refocus.current = null;
    if (how)
      stageRef.current?.querySelector<HTMLElement>(".scene")?.focus({ preventScroll: true, ...how } as FocusOptions);
  }, [localReset, stageRef]);
  const handlePlotPick = useCallback(
    (pick: ScenePlotPick | null) => {
      if (!pick) {
        setPicked3d(null);
        return;
      }
      setPicked3d({
        scene: pick.point,
        data: sceneYUpToXYZ(pick.point, ax.limits, ax.half),
      });
    },
    [ax.limits, ax.half],
  );
  return {
    homeCam,
    projection,
    grid,
    localReset,
    picked3d,
    clearPick: () => setPicked3d(null),
    angleRef,
    handleCameraChange,
    handlePlotPick,
    toggleProj,
    toggleGrid,
    reset3d,
  };
}

/** Whether the readout (`box`) has no room in the bar's free space (`gap`), as the kit does for a 2D figure's pinned
 *  point: it then has a line of its own over the bar. */
function useRoom(gap: HTMLElement | null, shown: unknown) {
  const box = useRef<HTMLDivElement>(null);
  const [lined, setLined] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another point is another width, and a move another node
  useLayoutEffect(() => {
    if (!gap) return;
    const measure = () => {
      const el = box.current;
      if (!el) return;
      const parts = [...el.children] as HTMLElement[];
      const between = parseFloat(getComputedStyle(el).columnGap) || 0;
      setLined(parts.reduce((w, part) => w + part.scrollWidth, between * (parts.length - 1)) > gap.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(gap);
    return () => ro.disconnect();
  }, [gap, shown, lined]);
  return { box, lined };
}

/** The axis's foot, the plots' bar: Persp or Iso, the picked point's coordinates (else the camera's angles), Fit and More
 *  (the grid, and what the mouse does). A low axis has the short form. */
function Axis3Foot({
  short,
  projection,
  grid,
  picked,
  wheel,
  angleRef,
  onProjection,
  onGrid,
  onReset,
  onClearPick,
}: {
  short: boolean;
  projection: Projection;
  grid: boolean;
  /** A picked point, in the data's x, y and z. */
  picked: [number, number, number] | null;
  wheel: "zoom" | "ctrl";
  /** The angles' place, which the camera writes into as it moves. */
  angleRef: (el: HTMLSpanElement | null) => void;
  onProjection: () => void;
  onGrid: () => void;
  onReset: () => void;
  onClearPick: () => void;
}) {
  const { menu, open, hangs } = usePlotMenu();
  const [level, setLevel] = useState(0);
  const [gap, setGap] = useState<HTMLElement | null>(null);
  const { box, lined } = useRoom(gap, picked);
  const bar: PlotBarProps = {
    view: {
      value: projection,
      options: [
        { value: "persp", label: "Persp", hint: "Perspective: what is farther is smaller" },
        { value: "iso", label: "Iso", hint: "Orthographic: parallel lines stay parallel" },
      ],
      onChange: (value) => {
        if (value !== projection) onProjection();
      },
    },
    onFit: onReset,
    more: { open: menu === "more", onOpen: (key, keyboard) => open("more", key, keyboard) },
    onFold: setLevel,
    readoutRef: setGap,
  };
  const readout = (
    <div ref={box} className={`pb-plot2d-readout${picked ? " pinned" : ""}${lined ? " lined" : ""}`}>
      {picked && (
        <>
          <i className="pb-plot2d-pin-dot" aria-hidden />
          <button
            type="button"
            className="pb-plot2d-pin-clear"
            title="Clear picked 3D point"
            aria-label="Clear picked 3D point"
            onClick={onClearPick}
          >
            ×
          </button>
          <span>x={formatCoord(picked[0])}</span>
          <span>y={formatCoord(picked[1])}</span>
          <span>z={formatCoord(picked[2])}</span>
        </>
      )}
      <span className="fig-ax3-angles" ref={angleRef} hidden={Boolean(picked)} />
    </div>
  );
  return (
    <div className={`fig-ax3-foot pb-tile-foot${menu ? " open" : ""}`}>
      {lined && readout}
      <div className="pb-plot2d-bar">
        {short ? <PlotCaption bar={bar} /> : <PlotBar {...bar} />}
        {!lined && gap && createPortal(readout, gap)}
        {menu === "more" && (
          <PlotPopover {...hangs} label="More">
            <FoldedView level={level} view={bar.view} />
            <FoldedTools level={level} bar={bar} />
            <PlotRow label="Grid">
              <span data-tip="Grid" data-tip-keys="G">
                <Switch label="Grid" checked={grid} onChange={onGrid} />
              </span>
            </PlotRow>
            <p className="pb-plot-note">
              {`Drag: orbit. ${wheel === "ctrl" ? `${describe("Ctrl")} and the wheel` : "Wheel"}: zoom. Right drag: pan. Click: pick a point. A face of the cube: that view. Double click: fit.`}
            </p>
          </PlotPopover>
        )}
      </div>
    </div>
  );
}

export function Axis3Cell({
  ax,
  typeset,
  background,
  globalResetKey,
  wheel,
  tile,
}: {
  ax: SceneAxis3D;
  typeset?: Typeset;
  background: string;
  globalResetKey: number;
  wheel: "zoom" | "ctrl";
  /** On a small card: the foot lies over the stage, as a 2D axis's bar does. */
  tile?: boolean;
}) {
  const cellRef = useRef<HTMLDivElement>(null);
  const short = useShort(cellRef);
  // a small card's title is one line, whole in its tooltip
  const tips = useCallback(
    (el: HTMLDivElement | null) => {
      cellRef.current = el;
      return tile ? tipsRef(el) : undefined;
    },
    [tile],
  );
  const stageRef = useRef<HTMLDivElement>(null);
  const still = useStill(stageRef);
  const {
    homeCam,
    projection,
    grid,
    localReset,
    picked3d,
    clearPick,
    angleRef,
    handleCameraChange,
    handlePlotPick,
    toggleProj,
    toggleGrid,
    reset3d,
  } = useAxis3View(ax, stageRef, still, globalResetKey);

  const bgColor = ax.backgroundcolor !== "transparent" ? ax.backgroundcolor : background;
  const stageBg = bgColor !== "transparent" ? bgColor : "#ffffff";
  // the axis's ink and grid are its paper's (--paper-ink, --paper-grid under .pb-paper-*), as Plot2D's
  const [paper, setPaper] = useState<{ ink: string; grid: string } | null>(null);
  useLayoutEffect(() => {
    if (!stageRef.current) return;
    const css = getComputedStyle(stageRef.current);
    setPaper({
      ink: css.getPropertyValue("--paper-ink").trim(),
      grid: opaque(css.getPropertyValue("--paper-grid").trim(), stageBg),
    });
  }, [stageBg]);
  const sceneData = useMemo(() => paper && axis3ToSceneData(ax, grid, paper), [ax, grid, paper]);
  const viewSpec = useMemo(
    () => ({
      mode: "3d" as const,
      camera: { fov: homeCam.fov, eye: homeCam.eye, target: homeCam.target },
    }),
    [homeCam],
  );

  // the plot's keys, as the bar says them; the 3D view has the focus once it is pressed
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest("input, textarea, select")) return;
    if (e.key === "a" || e.key === "A" || e.key === "Home") reset3d();
    else if (e.key === "g" || e.key === "G") toggleGrid();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys of the focused 3D view come up to here
    <div className={`fig-ax3-cell${tile ? " pb-tile" : ""}`} ref={tips} onKeyDown={onKeyDown}>
      {ax.title ? (
        <div className="fig-ax3-title" data-tip={tile ? ax.title : undefined}>
          <TexText text={ax.title} interpreter={interpreterOf(typeset, ax.title)} />
        </div>
      ) : null}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a double click fits, as on a 2D figure; Fit is the key */}
      <div
        ref={stageRef}
        className={`fig-ax3-stage ${paperClass(stageBg)}`}
        onDoubleClick={(e) => {
          if (!(e.target as Element).closest(".view-cube")) reset3d();
        }}
      >
        {still && sceneData && (
          <div className="scene-wrap">
            <SceneView
              key={`${ax.index}:${globalResetKey}:${localReset}`}
              entities={{}}
              view={viewSpec}
              grid={grid}
              wheel={wheel}
              projection={projection}
              // the data's z is up, so the cube names the scene's axes as the figure has them (scene.ts)
              up="z"
              cube="compact"
              floorGrid={false}
              axes={false}
              background={stageBg}
              labels={sceneData.labels}
              plots={sceneData.layers}
              pickedPoint={picked3d?.scene ?? null}
              onCameraChange={handleCameraChange}
              onPlotPick={handlePlotPick}
            />
          </div>
        )}
      </div>
      <Axis3Foot
        short={short}
        projection={projection}
        grid={grid}
        picked={picked3d?.data ?? null}
        wheel={wheel}
        angleRef={angleRef}
        onProjection={toggleProj}
        onGrid={toggleGrid}
        onReset={reset3d}
        onClearPick={clearPick}
      />
    </div>
  );
}

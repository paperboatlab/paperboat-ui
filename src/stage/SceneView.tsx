import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { Entity, View } from "./types.ts";
import { NARROW, type UpAxis, viewCube } from "./viewCube.ts";
import { viewAxes } from "./viewAxes.ts";
import { useThemeVersion } from "../theme/theme.tsx"; // the scene reads CSS tokens only when it is built
import { usePanelShown } from "../layout/panelShown.ts";
import type { MeshFiles } from "./mesh/meshFiles.ts";
import { applyEntity, createObject, dispose, lookOf, sceneLights, type Token } from "./scene/entities.ts";
import { fileMeshes, fromFile } from "./scene/fileMeshes.ts";
import { viewKey } from "./scene/keys.ts";
import { fitLabels, textSprite } from "./scene/labels.ts";
import { cameraReporter, type KeptCamera, keepCamera, type Rig, restoreCamera, sceneRig } from "./scene/camera.ts";
import { menuOnClick } from "./scene/menuClick.ts";
import { pageTouch } from "./scene/pageTouch.ts";
import { entityAt, listenForClicks, pickDotMesh, pickDotScale, plotPointAt } from "./scene/picking.ts";
import { pixelRatio } from "./scene/pixels.ts";
import { buildPlotObject, disposePlotObject, makeDiscTexture } from "./scene/plotLayers.ts";
import type { SceneCameraState, SceneLabel, SceneMesh, ScenePlotLayer, ScenePlotPick, World } from "./scene/types.ts";

export type { SceneCameraState, SceneLabel, SceneMesh, ScenePlotLayer, ScenePlotPick } from "./scene/types.ts";

/**
 * Renders the station's scene entities. Knows shapes, not domains. The camera is fixed
 * at mount from `view`, so the parent remounts this component when the view changes; a
 * rebuild in place (a theme switch, a new background) keeps the camera where the user left it.
 *
 * Its parts are in `scene/`: `types.ts` (the types its props take and give), `entities.ts` (an entity as a three.js
 * object), `fileMeshes.ts` (the mesh files entities name), `plotLayers.ts` and `labels.ts` (plot layers and text
 * labels), `camera.ts` (the camera and its controls, what they report, and how they are kept across a rebuild),
 * `picking.ts` (what a click picks, and the pick dot), `pixels.ts` (how fine the picture is), `menuClick.ts` (a right
 * click, which asks for a menu, and a right drag, which doesn't) and `pageTouch.ts` (a finger over a view in a page
 * that scrolls). This file builds the scene and fills it, in one effect a part, and holds what the parts
 * share.
 *
 * Without WebGL (no GPU, a VM, remote desktop, a blocklisted driver), and while its context is lost, it says so in
 * place of the picture, on the scene's own `background`: the rest of the page goes on, and an app needs no guard of its
 * own round it.
 */
export function SceneView({
  entities,
  meshes,
  onMeshes,
  view,
  grid,
  projection = "persp",
  orientation = "cube",
  axes = false,
  up = "y",
  cube: cubeMode = "normal",
  floorGrid: showFloorGrid = true,
  wheel = "zoom",
  keys = true,
  background,
  labels,
  plots,
  pickedPoint,
  onCameraChange,
  onPlotPick,
  onPick,
  selected,
}: {
  entities: Record<string, Entity>;
  /** Where the files of its meshes come from (an entity of shape "mesh" with a `src`): the app's `meshFiles`. */
  meshes?: MeshFiles;
  /** How each of those files stands, told when that or the entities that name it change. */
  onMeshes?: (meshes: SceneMesh[]) => void;
  view: View;
  grid: boolean;
  projection?: "persp" | "iso";
  /** Which 3D corner orientation widget to show (exclusive; default "cube"). */
  orientation?: "cube" | "axes";
  /** Additive triad override for 3D charts. */
  axes?: boolean;
  /** The axis that the cube and the triad name as the one pointing up. The scene's y always does: an app whose own z is
   *  up places its x, y, z at the scene's x, z, −y, and says "z" here. */
  up?: UpAxis;
  /** Compact mode shrinks & dims the CAD view cube until hovered (used by 3D plots, and by every narrow view). */
  cube?: "normal" | "compact";
  /** Show the Station floor GridHelper in 3D mode (defaults to true). */
  floorGrid?: boolean;
  /** What the wheel does over the view: it zooms, or only with Ctrl (⌘ on a Mac), in a page that scrolls. With "ctrl"
   *  a finger's swipe up or down scrolls the page too; one across turns the view, and two fingers zoom it. */
  wheel?: "zoom" | "ctrl";
  /** While the view has the focus the arrow keys turn it, and + and - zoom. False: the page has these keys for itself,
   *  as a run that is steered with the arrows. */
  keys?: boolean;
  /** Override the theme's scene background, e.g. white paper for a chart. */
  background?: string;
  labels?: readonly SceneLabel[];
  plots?: readonly ScenePlotLayer[];
  pickedPoint?: readonly [number, number, number] | null;
  onCameraChange?: (cam: SceneCameraState) => void;
  onPlotPick?: (pick: ScenePlotPick | null) => void;
  /** A click (not a drag) on an entity: its id; on nothing, null. */
  onPick?: (id: string | null) => void;
  /** Entities drawn with the selection's outline (a box round each, in the accent), following them as they move. */
  selected?: readonly string[];
}) {
  const host = useRef<HTMLDivElement>(null);
  const shownRef = useRef(true);
  shownRef.current = usePanelShown();
  const themeVersion = useThemeVersion(host);
  const world = useRef<World | null>(null);
  const labelGroup = useRef<THREE.Group | null>(null);
  const plotGroup = useRef<THREE.Group | null>(null);
  const pickDotRef = useRef<THREE.Mesh | null>(null);
  const pointTexture = useRef<THREE.CanvasTexture | null>(null);
  const onCameraChangeRef = useRef(onCameraChange);
  onCameraChangeRef.current = onCameraChange;
  const onPlotPickRef = useRef(onPlotPick);
  onPlotPickRef.current = onPlotPick;
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const onMeshesRef = useRef(onMeshes);
  onMeshesRef.current = onMeshes;
  const told = useRef("[]"); // the mesh files as the app last heard of them
  const wheelRef = useRef(wheel);
  wheelRef.current = wheel;
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const outlines = useRef(new Map<string, THREE.BoxHelper>());
  // The floor grid (3D only) shows or hides without rebuilding the view.
  const floorGrid = useRef<THREE.GridHelper | null>(null);
  const showGrid = useRef(grid);
  const rig = useRef<Rig | null>(null);
  // WebGL could not start, or its context is lost: the notice stands where the picture would be.
  const [off, setOff] = useState(false);
  // The camera as the last build left it (orbit, pan, zoom), for the next build of this mount.
  const kept = useRef<KeptCamera | null>(null);
  // What the scene is built from: each build makes a new, empty scene, so the effects that fill it run again after it.
  const build = JSON.stringify([themeVersion, background, showFloorGrid, orientation, axes, up, cubeMode]);
  useEffect(() => {
    showGrid.current = grid;
    if (floorGrid.current) floorGrid.current.visible = grid;
  }, [grid]);

  useEffect(() => {
    rig.current?.switchProjection?.(projection);
  }, [projection]);

  useEffect(() => {
    const el = host.current!;
    // preserveDrawingBuffer keeps the frame readable for PNG/SVG/PDF/EPS export.
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      setOff(true); // no scene: the effects that fill it find no world, and do nothing
      return;
    }
    setOff(false);
    // three.js asks the browser to give a lost context back, and draws again when it does.
    const lost = () => setOff(true);
    const restored = () => setOff(false);
    renderer.domElement.addEventListener("webglcontextlost", lost);
    renderer.domElement.addEventListener("webglcontextrestored", restored);
    el.appendChild(renderer.domElement);
    // Kept from the orbit controls, which would hold the page: then it scrolls.
    const scrolls = (e: WheelEvent) => {
      if (wheelRef.current === "ctrl" && !e.ctrlKey && !e.metaKey) e.stopImmediatePropagation();
    };
    renderer.domElement.addEventListener("wheel", scrolls, { capture: true, passive: true });
    const scene = new THREE.Scene();
    // The theme's colours (tokens.css), as they are where the view stands: a reader on somebody's website has a theme
    // and the page round it has none. The view is rebuilt when the theme changes.
    const css = getComputedStyle(el);
    const token: Token = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    scene.background = new THREE.Color(background ?? token("--scene-bg", "#e3e3df"));
    scene.add(...sceneLights());
    pointTexture.current = makeDiscTexture();
    if (view.mode === "3d" && showFloorGrid) {
      const gridColor = token("--scene-grid", "#a9a9a3");
      const floor = new THREE.GridHelper(10, 10, gridColor, gridColor);
      floor.visible = showGrid.current;
      floor.position.y = view.floor ?? 0;
      floorGrid.current = floor;
      scene.add(floor);
    }

    const r = sceneRig(view, projection, renderer.domElement, el);
    rig.current = r;
    const { controls } = r;
    const stopTouch = wheelRef.current === "ctrl" ? pageTouch(renderer.domElement, r) : null;
    const onKey = (e: KeyboardEvent) => keysRef.current && viewKey(e, r);
    el.addEventListener("keydown", onKey);
    // a page that keeps the browser from moving the focus (a note, to its caret) still gives it to the view pressed; the
    // ring is for who came by the keyboard
    const onPress = () => el.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    renderer.domElement.addEventListener("pointerdown", onPress);
    const files = fileMeshes({
      token,
      flat: view.mode === "2d",
      mark: (view.mode === "2d" ? view.height : r.camera.position.distanceTo(controls.target)) / 15,
      tell: (list) => {
        const now = JSON.stringify(list);
        if (now === told.current) return;
        told.current = now;
        onMeshesRef.current?.(list);
      },
    });
    world.current = { scene, objects: new Map(), files, token };
    const emitCamera = cameraReporter(r, () => onCameraChangeRef.current);
    controls.addEventListener("change", emitCamera);

    // 3D only: the view cube or the orientation triad (hidden in 2D views).
    let cube: ReturnType<typeof viewCube> | null = null;
    const fitCube = () => {
      const compact = cubeMode === "compact" || el.clientWidth < NARROW;
      if (view.mode !== "3d" || orientation !== "cube" || cube?.compact === compact) return;
      cube?.dispose();
      const ground = scene.background as THREE.Color;
      cube = viewCube(el, renderer, () => r.camera, controls, token, { compact, up, home: cube?.home, ground });
    };
    fitCube();
    const triad =
      view.mode === "3d" && (orientation === "axes" || axes) ? viewAxes(el, renderer, () => r.camera, token, up) : null;
    renderer.autoClear = false;
    // After the cube has taken the opening view as its Home: back where the user left it.
    if (kept.current) restoreCamera(r, kept.current);

    const pickDot = pickDotMesh(pickedPoint);
    scene.add(pickDot);
    pickDotRef.current = pickDot;
    const stopClicks = listenForClicks(
      renderer.domElement,
      () => r.camera,
      (ray) => {
        if (onPickRef.current && world.current) {
          const roots = [...world.current.objects.values()].map((o) => o.obj);
          onPickRef.current(entityAt(ray, roots));
        }
        if (!plotGroup.current || (!onPlotPickRef.current && pickedPoint === undefined)) return;
        const hit = plotPointAt(ray, plotGroup.current);
        if (hit) pickDot.position.copy(hit.point);
        pickDot.visible = hit !== null;
        onPlotPickRef.current?.(hit ? { point: [hit.point.x, hit.point.y, hit.point.z], layerId: hit.layerId } : null);
      },
    );
    const stopMenus = menuOnClick(renderer.domElement);

    const draw = () => {
      if (!shownRef.current) return; // its panel content is off: nothing is drawn
      controls.update();
      for (const box of outlines.current.values()) box.update();
      if (pickDot.visible) pickDot.scale.setScalar(pickDotScale(r.camera, controls.target));
      if (labelGroup.current) fitLabels(labelGroup.current, r.camera, el.clientWidth, el.clientHeight);
      renderer.clear();
      renderer.render(scene, r.camera);
      cube?.draw(el.clientWidth, el.clientHeight);
      triad?.draw(el.clientWidth, el.clientHeight);
    };
    // A canvas is empty once its size is set, a new one too: drawn at once, or the view blinks for a frame.
    let sized = "";
    const size = () => {
      const ratio = pixelRatio(el),
        now = `${el.clientWidth} ${el.clientHeight} ${ratio}`;
      if (now === sized) return; // told twice of one change
      sized = now;
      renderer.setPixelRatio(ratio);
      renderer.setSize(el.clientWidth, el.clientHeight);
      r.fit(el.clientWidth / Math.max(el.clientHeight, 1));
      r.camera.updateProjectionMatrix();
      fitCube();
      draw();
    };
    // Its size in CSS pixels, and in the screen's: a new interface scale or screen may change only one of the two.
    const resize = new ResizeObserver(size),
      onScreen = new ResizeObserver(size);
    resize.observe(el);
    try {
      onScreen.observe(el, { box: "device-pixel-content-box" });
    } catch {} // Safari has no such box
    renderer.setAnimationLoop(draw);

    return () => {
      kept.current = keepCamera(r);
      rig.current = null;
      el.removeEventListener("keydown", onKey);
      renderer.domElement.removeEventListener("pointerdown", onPress);
      controls.removeEventListener("change", emitCamera);
      stopClicks();
      stopMenus();
      stopTouch?.();
      renderer.setAnimationLoop(null);
      resize.disconnect();
      onScreen.disconnect();
      cube?.dispose();
      triad?.dispose();
      controls.dispose();
      pickDot.geometry.dispose();
      (pickDot.material as THREE.Material).dispose();
      pickDotRef.current = null;
      if (plotGroup.current) {
        for (const child of [...plotGroup.current.children]) disposePlotObject(child);
        plotGroup.current = null;
      }
      pointTexture.current?.dispose();
      pointTexture.current = null;
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      renderer.domElement.removeEventListener("webglcontextrestored", restored);
      files.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
      world.current = null;
      labelGroup.current = null;
      floorGrid.current = null;
    };
  }, [themeVersion, background, showFloorGrid, orientation, axes, up, cubeMode]); // eslint-disable-line react-hooks/exhaustive-deps -- view is read once per build

  useEffect(() => {
    const w = world.current;
    if (!w) return;
    const storeOf = (e: Entity) => (fromFile(e) ? meshes : null);
    for (const [id, { obj, look, store }] of w.objects) {
      const e = entities[id];
      if (!e || lookOf(e) !== look || storeOf(e) !== store) {
        w.scene.remove(obj);
        if (store === null) dispose(obj);
        else w.files.drop(obj);
        w.objects.delete(id);
      }
    }
    for (const e of Object.values(entities)) {
      let entry = w.objects.get(e.id);
      if (!entry) {
        const obj = fromFile(e) ? w.files.create(e, meshes) : createObject(e, w.token, view.mode === "2d");
        entry = { obj, look: lookOf(e), store: storeOf(e) };
        entry.obj.userData.entityId = e.id;
        w.objects.set(e.id, entry);
        w.scene.add(entry.obj);
      }
      applyEntity(entry.obj, e);
    }
    w.files.settle();
  }, [entities, meshes, build]);

  // The selection's outlines: a box round each selected entity, in the accent; the frame loop keeps them on it.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    const ink = new THREE.Color(w.token("--accent", "#c2410c"));
    const want = new Set((selected ?? []).filter((id) => w.objects.has(id)));
    for (const [id, box] of outlines.current) {
      if (want.has(id) && box.object === w.objects.get(id)?.obj) continue;
      w.scene.remove(box);
      box.dispose();
      outlines.current.delete(id);
    }
    for (const id of want) {
      if (outlines.current.has(id)) continue;
      const box = new THREE.BoxHelper(w.objects.get(id)!.obj, ink);
      w.scene.add(box);
      outlines.current.set(id, box);
    }
  }, [selected, entities, meshes, build]);

  useEffect(() => {
    const scene = world.current?.scene;
    if (!scene) return;
    let group = plotGroup.current;
    if (!group) {
      group = new THREE.Group();
      plotGroup.current = group;
      scene.add(group);
    }
    for (const child of [...group.children]) {
      group.remove(child);
      disposePlotObject(child);
    }
    for (const layer of plots ?? []) {
      const obj = buildPlotObject(layer, pointTexture.current);
      obj.userData.plotId = layer.id;
      obj.userData.pickable = layer.pickable !== false;
      group.add(obj);
    }
  }, [plots, build]);

  useEffect(() => {
    const dot = pickDotRef.current;
    if (!dot) return;
    if (pickedPoint) {
      dot.position.set(pickedPoint[0], pickedPoint[1], pickedPoint[2]);
      dot.visible = true;
    } else if (pickedPoint === null) {
      dot.visible = false;
    }
  }, [pickedPoint]);

  useEffect(() => {
    const scene = world.current?.scene;
    if (!scene) return;
    let group = labelGroup.current;
    if (!group) {
      group = new THREE.Group();
      labelGroup.current = group;
      scene.add(group);
    }
    for (const child of [...group.children]) {
      const sprite = child as THREE.Sprite;
      (sprite.material as THREE.SpriteMaterial).map?.dispose();
      (sprite.material as THREE.Material).dispose();
      group.remove(sprite);
    }
    for (const label of labels ?? []) group.add(textSprite(label));
  }, [labels, build]);

  return (
    <div
      className="scene"
      ref={host}
      role="application"
      aria-label={view.mode === "3d" ? "3D view" : "2D view"}
      aria-description={keys ? `${view.mode === "3d" ? "The arrow keys turn it, " : ""}+ and - zoom` : undefined}
      tabIndex={off ? undefined : 0}
    >
      {off && (
        <p className="empty-state scene-off" role="status" style={{ background }}>
          <span>
            <b>3D view unavailable</b>
            <br />
            Turn on hardware acceleration or update the graphics driver.
          </span>
        </p>
      )}
    </div>
  );
}

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Entity, View } from "./types.ts";
import { viewCube } from "./viewCube.ts";
import { viewAxes } from "./viewAxes.ts";
import { useThemeVersion } from "../theme.tsx"; // the scene reads CSS tokens only when it is built
import { applyEntity, createObject, dispose, lookOf } from "./scene/entities.ts";
import { textSprite } from "./scene/labels.ts";
import { buildPlotObject, disposePlotObject, makeDiscTexture } from "./scene/plotLayers.ts";
import type { SceneCameraState, SceneLabel, ScenePlotLayer, ScenePlotPick, World } from "./scene/types.ts";

export type { SceneCameraState, SceneLabel, ScenePlotLayer, ScenePlotPick } from "./scene/types.ts";

/**
 * Renders the station's scene entities. Knows shapes, not domains. The camera is fixed
 * at mount from `view`, so the parent remounts this component when the view changes; a
 * rebuild in place (a theme switch, a new background) keeps the camera where the user left it.
 */
export function SceneView({
  entities,
  view,
  grid,
  projection = "persp",
  orientation = "cube",
  axes = false,
  cube: cubeMode = "normal",
  floorGrid: showFloorGrid = true,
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
  view: View;
  grid: boolean;
  projection?: "persp" | "iso";
  /** Which 3D corner orientation widget to show (exclusive; default "cube"). */
  orientation?: "cube" | "axes";
  /** Additive triad override for 3D charts. */
  axes?: boolean;
  /** Compact mode shrinks & dims the CAD view cube until hovered (used by 3D plots). */
  cube?: "normal" | "compact";
  /** Show the Station floor GridHelper in 3D mode (defaults to true). */
  floorGrid?: boolean;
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
  const themeVersion = useThemeVersion();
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
  const outlines = useRef(new Map<string, THREE.BoxHelper>());
  // The floor grid (3D only) shows or hides without rebuilding the view.
  const floorGrid = useRef<THREE.GridHelper | null>(null);
  const showGrid = useRef(grid);
  const switchProjection = useRef<((proj: "persp" | "iso") => void) | null>(null);
  // The camera as the last build left it (orbit, pan, zoom), for the next build of this mount.
  const kept = useRef<{ eye: THREE.Vector3; target: THREE.Vector3; zoom: number } | null>(null);
  useEffect(() => {
    showGrid.current = grid;
    if (floorGrid.current) floorGrid.current.visible = grid;
  }, [grid]);

  useEffect(() => {
    switchProjection.current?.(projection);
  }, [projection]);

  useEffect(() => {
    const el = host.current!;
    // preserveDrawingBuffer keeps the frame readable for PNG/SVG/PDF/EPS export.
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    // The theme's colours (tokens.css); the view is rebuilt when the theme changes.
    const css = getComputedStyle(document.documentElement);
    const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    scene.background = new THREE.Color(background ?? token("--scene-bg", "#e3e3df"));
    // Light is white in both themes: it is physics, not theme.
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
    keyLight.position.set(3, 5, 4);
    scene.add(new THREE.AmbientLight(0xffffff, 1.25), keyLight);
    pointTexture.current = makeDiscTexture();

    let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
    let fit: (aspect: number) => void;
    if (view.mode === "2d") {
      const [cx, cy] = view.center;
      const ortho = new THREE.OrthographicCamera();
      ortho.position.set(cx, cy, 10);
      fit = (aspect) => {
        const h = view.height / 2;
        Object.assign(ortho, { left: -h * aspect, right: h * aspect, top: h, bottom: -h, near: 0.1, far: 100 });
      };
      camera = ortho;
    } else {
      const gridColor = token("--scene-grid", "#a9a9a3");
      if (showFloorGrid) {
        const floor = new THREE.GridHelper(10, 10, gridColor, gridColor);
        floor.visible = showGrid.current;
        floor.position.y = view.floor ?? 0;
        floorGrid.current = floor;
        scene.add(floor);
      } else {
        floorGrid.current = null;
      }
      // The station may say where the camera opens (and so where Home returns): view.camera.
      const cam = view.camera;
      const fov = cam?.fov ?? 50;
      const eyePos = cam?.eye ?? [2, 4, 8];
      const targetPos = cam?.target ?? [0, 0, 0];
      const initialDist = new THREE.Vector3(...eyePos).distanceTo(new THREE.Vector3(...targetPos));
      const initialH = Math.max(0.1, initialDist * Math.tan((fov * Math.PI) / 360));

      const persp = new THREE.PerspectiveCamera(fov, 1, 0.05, 1000);
      persp.position.set(...eyePos);

      const ortho = new THREE.OrthographicCamera(-initialH, initialH, initialH, -initialH, 0.05, 1000);
      ortho.position.set(...eyePos);

      camera = projection === "iso" ? ortho : persp;

      fit = (aspect) => {
        persp.aspect = aspect;
        persp.updateProjectionMatrix();
        const curDist = controls ? camera.position.distanceTo(controls.target) : initialDist;
        const curH = Math.max(0.1, curDist * Math.tan((fov * Math.PI) / 360));
        ortho.left = -curH * aspect;
        ortho.right = curH * aspect;
        ortho.top = curH;
        ortho.bottom = -curH;
        ortho.updateProjectionMatrix();
      };
    }
    const controls = new OrbitControls(camera, renderer.domElement);
    if (view.mode === "2d") {
      controls.target.set(view.center[0], view.center[1], 0);
      controls.enableRotate = false;
    } else if (view.camera?.target) {
      controls.target.set(...view.camera.target);
    }
    controls.update(); // look at the target before the view cube takes it as home
    world.current = { scene, objects: new Map() };

    let lastCam: SceneCameraState = {
      eye: [camera.position.x, camera.position.y, camera.position.z],
      target: [controls.target.x, controls.target.y, controls.target.z],
    };
    const emitCamera = () => {
      const cb = onCameraChangeRef.current;
      if (!cb) return;
      const e = camera.position;
      const t = controls.target;
      const same =
        Math.abs(e.x - lastCam.eye[0]) < 1e-5 &&
        Math.abs(e.y - lastCam.eye[1]) < 1e-5 &&
        Math.abs(e.z - lastCam.eye[2]) < 1e-5 &&
        Math.abs(t.x - lastCam.target[0]) < 1e-5 &&
        Math.abs(t.y - lastCam.target[1]) < 1e-5 &&
        Math.abs(t.z - lastCam.target[2]) < 1e-5;
      if (same) return;
      lastCam = { eye: [e.x, e.y, e.z], target: [t.x, t.y, t.z] };
      cb(lastCam);
    };
    controls.addEventListener("change", emitCamera);

    if (view.mode === "3d") {
      switchProjection.current = (proj) => {
        const aspect = el.clientWidth / Math.max(el.clientHeight, 1);
        const fov = view.camera?.fov ?? 50;
        const curDist = camera.position.distanceTo(controls.target);
        const curH = Math.max(0.1, curDist * Math.tan((fov * Math.PI) / 360));
        if (proj === "iso" && camera instanceof THREE.PerspectiveCamera) {
          const ortho = new THREE.OrthographicCamera(-curH * aspect, curH * aspect, curH, -curH, 0.05, 1000);
          ortho.position.copy(camera.position);
          ortho.quaternion.copy(camera.quaternion);
          ortho.zoom = 1;
          ortho.updateProjectionMatrix();
          camera = ortho;
          controls.object = ortho;
          controls.update();
        } else if (proj === "persp" && camera instanceof THREE.OrthographicCamera) {
          const persp = new THREE.PerspectiveCamera(fov, aspect, 0.05, 1000);
          const offset = camera.position.clone().sub(controls.target).divideScalar(Math.max(camera.zoom, 1e-4));
          persp.position.copy(controls.target).add(offset);
          persp.quaternion.copy(camera.quaternion);
          persp.updateProjectionMatrix();
          camera = persp;
          controls.object = persp;
          controls.update();
        }
      };
    }

    // 3D only: the view cube or the orientation triad (hidden in 2D views).
    const cube =
      view.mode === "3d" && orientation === "cube"
        ? viewCube(el, renderer, () => camera, controls, token, { compact: cubeMode === "compact" })
        : null;
    const triad =
      view.mode === "3d" && (orientation === "axes" || axes) ? viewAxes(el, renderer, () => camera, token) : null;
    renderer.autoClear = false;
    // After the cube has taken the opening view as its Home: back where the user left it.
    if (kept.current) {
      camera.position.copy(kept.current.eye);
      controls.target.copy(kept.current.target);
      camera.zoom = kept.current.zoom;
      camera.updateProjectionMatrix();
      controls.update();
    }

    const pickDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xff6a2b, depthTest: false }),
    );
    pickDot.renderOrder = 25;
    pickDot.visible = Boolean(pickedPoint);
    if (pickedPoint) pickDot.position.set(pickedPoint[0], pickedPoint[1], pickedPoint[2]);
    scene.add(pickDot);
    pickDotRef.current = pickDot;

    const raycaster = new THREE.Raycaster();
    raycaster.params.Line.threshold = 0.06;
    raycaster.params.Points.threshold = 0.06;
    const ndc = new THREE.Vector2();
    let clickDown: { x: number; y: number } | null = null;
    const onCanvasPointerDown = (e: PointerEvent) => {
      clickDown = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
    };
    const onCanvasPointerCancel = () => {
      clickDown = null;
    };
    const onCanvasPointerUp = (e: PointerEvent) => {
      const start = clickDown;
      clickDown = null;
      if (e.button !== 0 || !start) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      if (onPickRef.current && world.current) {
        // The nearest entity under the click (an overlay or a mesh's wire edges count as their entity).
        const roots = [...world.current.objects.values()].map((o) => o.obj);
        const hit = raycaster.intersectObjects(roots, true)[0];
        let root: THREE.Object3D | null = hit?.object ?? null;
        while (root && root.userData.entityId === undefined) root = root.parent;
        onPickRef.current(root ? String(root.userData.entityId) : null);
      }
      if (!plotGroup.current || (!onPlotPickRef.current && pickedPoint === undefined)) return;
      const targets = plotGroup.current.children.filter((c) => c.userData.pickable !== false);
      const hits = raycaster
        .intersectObjects(targets, true)
        .filter((h) => !(h.object instanceof THREE.LineSegments && h.object.parent instanceof THREE.Mesh));
      const hit = hits[0];
      if (!hit) {
        pickDot.visible = false;
        onPlotPickRef.current?.(null);
        return;
      }
      let root: THREE.Object3D | null = hit.object;
      while (root && root.parent !== plotGroup.current) root = root.parent;
      const layerId = String(root?.userData.plotId ?? "");
      pickDot.position.copy(hit.point);
      pickDot.visible = true;
      onPlotPickRef.current?.({ point: [hit.point.x, hit.point.y, hit.point.z], layerId });
    };
    renderer.domElement.addEventListener("pointerdown", onCanvasPointerDown);
    renderer.domElement.addEventListener("pointerup", onCanvasPointerUp);
    renderer.domElement.addEventListener("pointercancel", onCanvasPointerCancel);

    const resize = new ResizeObserver(() => {
      renderer.setSize(el.clientWidth, el.clientHeight);
      fit(el.clientWidth / Math.max(el.clientHeight, 1));
      camera.updateProjectionMatrix();
    });
    resize.observe(el);
    renderer.setAnimationLoop(() => {
      controls.update();
      for (const box of outlines.current.values()) box.update();
      if (pickDot.visible) {
        const s =
          camera instanceof THREE.OrthographicCamera
            ? Math.max(0.35, Math.min(2.5, 1 / Math.max(camera.zoom, 0.2)))
            : Math.max(0.35, Math.min(2.5, camera.position.distanceTo(controls.target) / 3.8));
        pickDot.scale.setScalar(s);
      }
      renderer.clear();
      renderer.render(scene, camera);
      cube?.draw(el.clientWidth, el.clientHeight);
      triad?.draw(el.clientWidth, el.clientHeight);
    });

    return () => {
      kept.current = { eye: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom };
      switchProjection.current = null;
      controls.removeEventListener("change", emitCamera);
      renderer.domElement.removeEventListener("pointerdown", onCanvasPointerDown);
      renderer.domElement.removeEventListener("pointerup", onCanvasPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onCanvasPointerCancel);
      renderer.setAnimationLoop(null);
      resize.disconnect();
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
      renderer.dispose();
      el.removeChild(renderer.domElement);
      world.current = null;
      labelGroup.current = null;
      floorGrid.current = null;
    };
  }, [themeVersion, background, showFloorGrid, orientation, axes, cubeMode]); // eslint-disable-line react-hooks/exhaustive-deps -- view is read once per build

  // The effects below list the build's dependencies too: each build makes a new, empty scene to put their objects in.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    for (const [id, { obj, look }] of w.objects) {
      const e = entities[id];
      if (!e || lookOf(e) !== look) {
        w.scene.remove(obj);
        dispose(obj);
        w.objects.delete(id);
      }
    }
    for (const e of Object.values(entities)) {
      let entry = w.objects.get(e.id);
      if (!entry) {
        entry = { obj: createObject(e, view.mode === "2d"), look: lookOf(e) };
        entry.obj.userData.entityId = e.id;
        w.objects.set(e.id, entry);
        w.scene.add(entry.obj);
      }
      applyEntity(entry.obj, e);
    }
  }, [entities, themeVersion, background, showFloorGrid, orientation, axes, cubeMode]);

  // The selection's outlines: a box round each selected entity, in the accent; the frame loop keeps them on it.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    const ink = new THREE.Color(
      getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c2410c",
    );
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
  }, [selected, entities, themeVersion, background, showFloorGrid, orientation, axes, cubeMode]);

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
  }, [plots, themeVersion, background, showFloorGrid, orientation, axes, cubeMode]);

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
  }, [labels, themeVersion, background, showFloorGrid, orientation, axes, cubeMode]);

  return <div className="scene" ref={host} />;
}

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { fileName, type MeshFile } from "./mesh/types.ts";
import type { HeldMesh, MeshFiles } from "./mesh/meshFiles.ts";
import { drawStill, inTurn } from "./mesh/still.ts";
import { type SceneCameraState, SceneView } from "./SceneView.tsx";
import type { Entity, Vec3 } from "./types.ts";
import type { UpAxis } from "./viewCube.ts";
import { formatNumber } from "../values/format.ts";

/** Which side a mesh is seen from first, and through which lens. */
const FROM = [1.9, 2.5, 3.6] as const;
const FOV = 36;
/** For a file with no colour of its own: a light metal, in both themes. */
const PLAIN = "#aeb4bd";
/** The width of the picture for paper over its height: near that of a column of text at `--mesh-view-height`. */
const SHEET = 2.12;

/**
 * One mesh file to look at, in a page that scrolls (a note, a reader): in the frame and the numbers its file has, with
 * its size and triangles under it. A drag turns it; the wheel scrolls the page and zooms only with Ctrl (⌘ on a Mac). As
 * wide as its place, its height `--mesh-view-height`.
 *
 * The file is read when the view first comes near the screen, and drawn only while it is there: a browser gives a page
 * some 16 WebGL views. One that can't be read says so in the picture's place.
 *
 * On paper it is a still picture, as the person last turned it. So that a print has it without the view ever being on the
 * screen, each file of the page is read once for it, one after another, while the page is idle; an app that doesn't want
 * a large one read for that alone mounts its view when it comes near the screen.
 */
export function MeshView(props: {
  /** The file, by the name `meshes` takes. */
  src: string;
  /** Another store reads the file again and keeps the camera where the person left it: for a file that changed. */
  meshes: MeshFiles;
  /** Which of the file's axes points up, on the screen and on paper (default y, as in every glTF). A part from a CAD
   *  program or a 3D scanner mostly has z up, and no STL or PLY says so. */
  up?: UpAxis;
}) {
  return <OneMesh key={props.src} {...props} />;
}

function OneMesh({ src, meshes, up = "y" }: { src: string; meshes: MeshFiles; up?: UpAxis }) {
  const frame = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [seen, setSeen] = useState(false);
  const [{ file, error }, setNow] = useState<HeldMesh["now"]>({});
  const [caption, setCaption] = useState("\u00a0");
  // where the person turned it to; null: as it opens, and it opens anew each time it comes back to the screen
  const [turned, setTurned] = useState<(SceneCameraState & { aspect: number }) | null>(null);
  const [still, setStill] = useState<string | null>(null);
  if (near && !seen) setSeen(true);

  useEffect(() => {
    const seenNow = (all: IntersectionObserverEntry[]) => {
      setNear(all.at(-1)!.isIntersecting);
      if (all.at(-1)!.isIntersecting) setTurned(null);
    };
    const watch = new IntersectionObserver(seenNow, { rootMargin: "300px" });
    watch.observe(frame.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!seen) return;
    const held = meshes.hold(src);
    let live = true;
    const tell = () => {
      if (!live || !(held.now.file || held.now.error)) return;
      setNow({ ...held.now });
      if (held.now.file) setCaption(facts(held.now.file));
    };
    tell();
    void held.ready.then(tell);
    return () => {
      live = false;
      held.release();
    };
  }, [seen, meshes, src]);

  useEffect(() => {
    let live = true;
    inTurn(async () => {
      if (!live) return;
      const held = meshes.hold(src);
      try {
        await held.ready;
        const { file, error } = held.now;
        if (!live) return;
        if (!file) {
          setNow({ error });
          setStill(null);
          return;
        }
        setCaption(facts(file));
        const { mesh, camera } = fitted(src, file, up, SHEET);
        const picture = await drawStill(meshes, mesh, { ...camera, ...turned }, turned?.aspect ?? SHEET);
        if (live) setStill(picture && URL.createObjectURL(picture));
      } finally {
        held.release();
      }
    });
    return () => {
      live = false;
    };
  }, [meshes, src, up, turned]);
  useEffect(() => () => void (still && URL.revokeObjectURL(still)), [still]);

  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);
  const onTurn = (camera: SceneCameraState) => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const { clientWidth, clientHeight } = frame.current!;
      setTurned({ ...camera, aspect: clientWidth / Math.max(clientHeight, 1) });
    }, 200);
  };

  const scene = useMemo(() => {
    if (!file || !near) return null;
    const { clientWidth, clientHeight } = frame.current!;
    const { mesh, camera } = fitted(src, file, up, clientWidth / Math.max(clientHeight, 1));
    return { entities: { [src]: mesh }, view: { mode: "3d" as const, camera } };
  }, [src, file, up, near]);

  return (
    <figure className="mesh-view" aria-label={fileName(src)}>
      <div ref={frame} className={error && "failed"}>
        {scene && <SceneView meshes={meshes} {...scene} up={up} grid={false} wheel="ctrl" onCameraChange={onTurn} />}
        {still && <img className="mesh-view-paper" src={still} alt="" />}
        {error && (
          <p className="empty-state" role="status">
            {error.message}
          </p>
        )}
        {seen && !file && !error && (
          <p className="empty-state mesh-view-wait" role="status">
            Reading {fileName(src)}
          </p>
        )}
      </div>
      {!error && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** The mesh in the middle of a scene of its own size, stood up with its `up` axis on the scene's y, and the camera as
 *  near as has all of its box in the frame. */
function fitted(src: string, { parts, bounds }: MeshFile, up: UpAxis, aspect: number) {
  const box = new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max));
  const rot: Vec3 = [up === "z" ? -Math.PI / 2 : 0, 0, 0];
  box.applyMatrix4(new THREE.Matrix4().makeRotationX(rot[0]));
  const scale = 2 / (box.getSize(new THREE.Vector3()).length() || 2);
  const middle = box.getCenter(new THREE.Vector3());
  const from = new THREE.Vector3(...FROM).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(from).normalize();
  const over = from.clone().cross(right);
  const half = Math.tan((FOV * Math.PI) / 360) * 0.8; // the rest is the margin round it
  let away = 0;
  for (let i = 0; i < 8; i++) {
    const [x, y, z] = [i & 1, i & 2, i & 4].map((far) => (far ? box.max : box.min));
    const corner = new THREE.Vector3(x!.x, y!.y, z!.z).sub(middle).multiplyScalar(scale);
    const wide = Math.abs(corner.dot(right)) / aspect;
    away = Math.max(away, corner.dot(from) + Math.max(wide, Math.abs(corner.dot(over))) / half);
  }
  const coloured = parts.some((p) => p.color || p.colors || p.texture);
  const mesh = {
    id: src,
    shape: "mesh" as const,
    src,
    pos: middle.multiplyScalar(-scale).toArray(),
    rot,
    scale: [scale, scale, scale],
    ...(coloured ? {} : { color: PLAIN }),
  } satisfies Entity;
  return { mesh, camera: { eye: from.multiplyScalar(away).toArray(), target: [0, 0, 0] as Vec3, fov: FOV } };
}

/** "120 × 24 × 6 · 5 184 triangles", in the file's own numbers, and what it is drawn without. */
function facts({ parts, bounds: { min, max }, missing }: MeshFile): string {
  const size = max.map((v, i) => formatNumber(v - min[i]!)).join(" × ");
  const triangles = parts.reduce((n, p) => n + p.triangles.length / 3, 0);
  const count = triangles.toLocaleString("en").replaceAll(",", "\u00a0");
  const without = missing.length ? ` · without ${missing.map(fileName).join(", ")}` : "";
  return `${size} · ${count} ${triangles === 1 ? "triangle" : "triangles"}${without}`;
}

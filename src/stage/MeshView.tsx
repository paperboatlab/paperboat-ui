import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { fileName, type MeshFile } from "./mesh/types.ts";
import type { HeldMesh, MeshFiles } from "./mesh/meshFiles.ts";
import { SceneView } from "./SceneView.tsx";
import type { Entity, View } from "./types.ts";
import { formatNumber } from "../values/format.ts";

/** Which side a mesh is seen from first, and through which lens. */
const FROM = [1.9, 2.5, 3.6] as const;
const FOV = 36;
/** For a file with no colour of its own: a light metal, in both themes. */
const PLAIN = "#aeb4bd";

/**
 * One mesh file to look at, in a page that scrolls (a note, a reader): in the frame and the numbers its file has, with
 * its size and triangles under it. A drag turns it; the wheel scrolls the page and zooms only with Ctrl (⌘ on a Mac). As
 * wide as its place, its height `--mesh-view-height`.
 *
 * The file is read when the view first comes near the screen, and drawn only while it is there: a browser gives a page
 * some 16 WebGL views. One that can't be read says so in the picture's place.
 */
export function MeshView(props: {
  /** The file, by the name `meshes` takes. */
  src: string;
  /** Another store reads the file again and keeps the camera where the person left it: for a file that changed. */
  meshes: MeshFiles;
}) {
  return <OneMesh key={props.src} {...props} />;
}

function OneMesh({ src, meshes }: { src: string; meshes: MeshFiles }) {
  const frame = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [seen, setSeen] = useState(false);
  const [{ file, error }, setNow] = useState<HeldMesh["now"]>({});
  if (near && !seen) setSeen(true);

  useEffect(() => {
    const watch = new IntersectionObserver((all) => setNear(all.at(-1)!.isIntersecting), { rootMargin: "300px" });
    watch.observe(frame.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!seen) return;
    const held = meshes.hold(src);
    let live = true;
    const tell = () => live && (held.now.file || held.now.error) && setNow({ ...held.now });
    tell();
    void held.ready.then(tell);
    return () => {
      live = false;
      held.release();
    };
  }, [seen, meshes, src]);

  const scene = useMemo(() => {
    if (!file || !near) return null;
    const { clientWidth, clientHeight } = frame.current!;
    return fitted(src, file, clientWidth / Math.max(clientHeight, 1));
  }, [src, file, near]);

  return (
    <figure className="mesh-view" aria-label={fileName(src)}>
      <div ref={frame} className={error && "failed"}>
        {scene && <SceneView meshes={meshes} entities={scene.entities} view={scene.view} grid={false} wheel="ctrl" />}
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
      {!error && <figcaption>{file ? facts(file) : "\u00a0"}</figcaption>}
    </figure>
  );
}

/** The mesh in the middle of a scene of its own size, and the camera as near as has all of its box in the frame. */
function fitted(src: string, { parts, bounds }: MeshFile, aspect: number) {
  const box = new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max));
  const scale = 2 / (box.getSize(new THREE.Vector3()).length() || 2);
  const middle = box.getCenter(new THREE.Vector3());
  const from = new THREE.Vector3(...FROM).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(from).normalize();
  const up = from.clone().cross(right);
  const half = Math.tan((FOV * Math.PI) / 360) * 0.8; // the rest is the margin round it
  let away = 0;
  for (let i = 0; i < 8; i++) {
    const [x, y, z] = [i & 1, i & 2, i & 4].map((far) => (far ? box.max : box.min));
    const corner = new THREE.Vector3(x!.x, y!.y, z!.z).sub(middle).multiplyScalar(scale);
    const wide = Math.abs(corner.dot(right)) / aspect;
    away = Math.max(away, corner.dot(from) + Math.max(wide, Math.abs(corner.dot(up))) / half);
  }
  const coloured = parts.some((p) => p.color || p.colors || p.texture);
  const mesh: Entity = {
    id: src,
    shape: "mesh",
    src,
    pos: middle.multiplyScalar(-scale).toArray(),
    scale: [scale, scale, scale],
    ...(coloured ? {} : { color: PLAIN }),
  };
  const eye = from.multiplyScalar(away).toArray();
  const view: View = { mode: "3d", camera: { eye, target: [0, 0, 0], fov: FOV } };
  return { entities: { [src]: mesh }, view };
}

/** "120 × 24 × 6 · 5 184 triangles", in the file's own numbers, and what it is drawn without. */
function facts({ parts, bounds: { min, max }, missing }: MeshFile): string {
  const size = max.map((v, i) => formatNumber(v - min[i]!)).join(" × ");
  const triangles = parts.reduce((n, p) => n + p.triangles.length / 3, 0);
  const count = triangles.toLocaleString("en").replaceAll(",", "\u00a0");
  const without = missing.length ? ` · without ${missing.map(fileName).join(", ")}` : "";
  return `${size} · ${count} ${triangles === 1 ? "triangle" : "triangles"}${without}`;
}

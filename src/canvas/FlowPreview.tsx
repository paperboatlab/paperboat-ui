// A flow drawn read-only, without React Flow (paperboat-ui#163): a flow file's graph, or one part of it, as plates
// with their ports, the wires between them, frames round their groups and stubs to the rest of the flow
// (flowPreviewModel.ts). Opened fitted to its box; drag to pan, the keys under it to zoom. For a flow shown inside a
// document, where it is read, not edited. SubsystemPlate is a subsystem or story from outside: its name and its
// ports by name. `@paperboatlab/ui/flowpreview` brings it without React Flow in the bundle.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FlowFileGraph, FlowFileGroup } from "../flowfile.ts";
import { Key } from "../controls/Key.tsx";
import {
  GROUP_KIND,
  plateScale,
  portFromMiddle,
  previewLayout,
  previewWirePath,
  type PreviewPlate,
} from "./flowPreviewModel.ts";

const CAPTION = 14;

export type FlowPreviewProps = {
  graph: FlowFileGraph;
  /** One group, subsystem or story of the flow: only its blocks, with stubs for the wires to the rest. */
  scope?: FlowFileGroup;
  /** The tallest it opens, in px (it scrolls past that). */
  maxHeight?: number;
  /** What shows when there is no block to draw. */
  empty?: ReactNode;
};

/** The flow (or its part) at a zoom: fitted to the box's width and `maxHeight` when it opens. Blocks never shrink
 *  past what their names need (they are placed at the flow's scale, drawn at their own); drag to pan, keys to zoom. */
export function FlowPreview({ graph, scope, maxHeight = 360, empty = null }: FlowPreviewProps) {
  const box = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(640),
    [zoom, setZoom] = useState(1);
  const drag = useRef<{ x: number; y: number; l: number; t: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setWidth(el.clientWidth || 640));
    o.observe(el);
    setWidth(el.clientWidth || 640);
    return () => o.disconnect();
  }, []);
  const l = useMemo(() => previewLayout(graph, scope), [graph, scope]);
  if (!l.plates.length) return <>{empty}</>;
  // room on screen, whatever the zoom: a stub's name beside its port, a frame's title and a caption under a block
  const side = l.stubs.length ? 48 + 7.4 * Math.max(...l.stubs.map((x) => x.other.length)) : 24,
    over = 34,
    under = 30;
  const x0 = Math.min(...l.plates.map((p) => p.x)),
    y0 = Math.min(...l.plates.map((p) => p.y));
  const fw = Math.max(...l.plates.map((p) => p.x + p.w)) - x0,
    fh = Math.max(...l.plates.map((p) => p.y + p.h)) - y0;
  const fit = Math.min(1, (width - 2 * side) / fw, (maxHeight - over - under) / fh),
    k = fit * zoom,
    kp = plateScale(l.plates, k, CAPTION);
  const X = (x: number) => (x - x0) * k + side,
    Y = (y: number) => (y - y0) * k + over;
  const by = new Map(l.plates.map((p) => [p.id, p]));
  const mid = (p: PreviewPlate) => [X(p.x + p.w / 2), Y(p.y + p.h / 2)] as const;
  const port = (id: string, name: string, out: boolean): [number, number] => {
    const p = by.get(id)!,
      ports = out ? p.outs : p.ins,
      [cx, cy] = mid(p);
    return [cx + ((out ? 1 : -1) * (p.w * kp)) / 2, cy + portFromMiddle(ports.indexOf(name), ports.length) * kp];
  };
  const sheetW = Math.max(width - 2, Math.ceil(fw * k + 2 * side)),
    sheetH = Math.ceil(fh * k + over + under + ((kp - k) * Math.max(...l.plates.map((p) => p.h))) / 2);
  const frames = l.frames.map((f) => {
    const bs = f.plates.map((id) => {
      const p = by.get(id)!,
        [cx, cy] = mid(p);
      return [cx - (p.w * kp) / 2, cy - (p.h * kp) / 2, cx + (p.w * kp) / 2, cy + (p.h * kp) / 2 + 16];
    });
    const left = Math.min(...bs.map((b) => b[0])) - 10,
      top = Math.min(...bs.map((b) => b[1])) - 20;
    return {
      ...f,
      left,
      top,
      w: Math.max(...bs.map((b) => b[2])) + 10 - left,
      h: Math.max(...bs.map((b) => b[3])) + 4 - top,
    };
  });
  return (
    <div className="fp-wrap">
      <div
        ref={box}
        className="fp-canvas"
        style={{ height: Math.min(sheetH, maxHeight) }}
        onPointerDown={(e) => {
          const el = box.current!;
          drag.current = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop };
          el.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current,
            el = box.current!;
          if (d) {
            el.scrollLeft = d.l - (e.clientX - d.x);
            el.scrollTop = d.t - (e.clientY - d.y);
          }
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <div className="fp-sheet" style={{ width: sheetW, height: sheetH }}>
          {frames.map((f) => (
            <div key={f.id} className="fp-frame" style={{ left: f.left, top: f.top, width: f.w, height: f.h }}>
              <span>{f.label}</span>
            </div>
          ))}
          <svg className="fp-wires" width={sheetW} height={sheetH} aria-hidden="true">
            {l.wires.map((w, i) => {
              const [ax, ay] = port(w.from[0], w.from[1], true),
                [bx, by] = port(w.to[0], w.to[1], false);
              return (
                <g key={i} className={w.step ? "fp-step" : undefined}>
                  <path d={previewWirePath(ax, ay, bx, by, 30 * kp)} />
                  {w.step && <path className="fp-arrow" d={`M${bx - 6} ${by - 4}L${bx} ${by}L${bx - 6} ${by + 4}z`} />}
                </g>
              );
            })}
            {l.stubs.map((s, i) => {
              const [x, y] = port(s.at[0], s.at[1], s.out);
              return <path key={i} className="fp-stub-wire" d={s.out ? `M${x} ${y}h36` : `M${x - 36} ${y}H${x}`} />;
            })}
          </svg>
          {l.plates.map((p) => {
            const [cx, cy] = mid(p),
              w = p.w * kp,
              h = p.h * kp;
            return (
              <div
                key={p.id}
                className={`fp-block${p.group ? " fp-group" : ""}`}
                role="group"
                style={{ left: cx - w / 2, top: cy - h / 2, width: w, fontSize: Math.max(5.5, 12 * kp) }}
                aria-label={`${p.label}: ${p.type}`}
                title={`${p.label}: ${p.type}`}
              >
                <div className="fp-plate" style={{ height: h }}>
                  {p.ins.map((x, i) => (
                    <i
                      key={`i${x}`}
                      className="fp-port fp-in"
                      style={{ top: h / 2 + portFromMiddle(i, p.ins.length) * kp }}
                      title={x}
                    />
                  ))}
                  {p.outs.map((x, i) => (
                    <i
                      key={`o${x}`}
                      className="fp-port fp-out"
                      style={{ top: h / 2 + portFromMiddle(i, p.outs.length) * kp }}
                      title={x}
                    />
                  ))}
                  <b>
                    {p.group
                      ? GROUP_KIND[p.group]
                      : p.type
                          .split("_")
                          .flatMap((s, i, all) => [...(i ? [<br key={i} />] : []), i < all.length - 1 ? `${s}_` : s])}
                  </b>
                </div>
                <span className="fp-cap">{p.label}</span>
              </div>
            );
          })}
          {/* a name 4px past its stub on the left, 12px on the right */}
          {l.stubs.map((s, i) => {
            const [x, y] = port(s.at[0], s.at[1], s.out);
            return (
              <span
                key={i}
                className={`fp-stub ${s.out ? "fp-out" : "fp-in"}`}
                style={s.out ? { left: x + 48, top: y } : { right: sheetW - x + 40, top: y }}
              >
                {s.other}
              </span>
            );
          })}
        </div>
      </div>
      <div className="fp-tools">
        <Key
          size="sm"
          kind="quiet"
          round
          icon="zoom-out"
          label="Zoom out"
          onClick={() => setZoom((z) => Math.max(0.25, z / 1.25))}
        />
        <Key
          size="sm"
          kind="quiet"
          round
          icon="zoom-in"
          label="Zoom in"
          onClick={() => setZoom((z) => Math.min(8, z * 1.25))}
        />
        <Key
          size="sm"
          kind="quiet"
          round
          icon="screen-full"
          label="Fit"
          onClick={() => {
            setZoom(1);
            box.current?.scrollTo(0, 0);
          }}
        />
        <span className="fp-zoom">{Math.round(k * 100)}%</span>
      </div>
    </div>
  );
}

/** A subsystem or story from outside, as a flow shows its block: its name, what it is, its ports by name. */
export function SubsystemPlate({
  label,
  kind,
  ins,
  outs,
}: {
  label: string;
  kind: "subsystem" | "story";
  ins: string[];
  outs: string[];
}) {
  return (
    <div className="fp-subsystem" role="group" aria-label={`${label}: ${GROUP_KIND[kind]}`}>
      <ul className="fp-subsystem-ports fp-in">
        {ins.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <div className="fp-subsystem-plate">
        <b>{label}</b>
        <small>{GROUP_KIND[kind]}</small>
      </div>
      <ul className="fp-subsystem-ports fp-out">
        {outs.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
}

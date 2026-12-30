// A flow drawn read-only, without React Flow (paperboat-ui#163): a flow file's graph, or one part of it, as plates
// with their ports, the wires between them, frames round their groups and stubs to the rest of the flow
// (flowPreviewModel.ts). Opened fitted to its box; drag to pan, the keys under it to zoom. For a flow shown inside a
// document, where it is read, not edited. SubsystemPlate is a subsystem or story from outside: its name and its
// ports by name. `@paperboatlab/ui/flowpreview` brings it without React Flow in the bundle.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FlowFileGraph, FlowFileGroup } from "../flowfile.ts";
import { Key } from "../controls/Key.tsx";
import { pageZoom } from "../theme/scale.ts";
import { GROUP_KIND, previewDrawing, previewLayout, type PreviewPorts } from "./flowPreviewModel.ts";

export type FlowPreviewProps = {
  graph: FlowFileGraph;
  /** One group, subsystem or story of the flow: only its blocks, with stubs for the wires to the rest. */
  scope?: FlowFileGroup;
  /** The tallest it opens, in px (it scrolls past that). */
  maxHeight?: number;
  /** What shows when there is no block to draw. */
  empty?: ReactNode;
  /** Each block's own ports, from a block catalogue: drawn even with no wire on them. */
  ports?: PreviewPorts;
};

/** The flow (or its part) at a zoom: fitted to the box's width and `maxHeight` when it opens. Blocks never shrink
 *  past what their names need (they are placed at the flow's scale, drawn at their own); drag to pan, keys to zoom. */
export function FlowPreview({ graph, scope, maxHeight = 360, empty = null, ports }: FlowPreviewProps) {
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
  const l = useMemo(() => previewLayout(graph, scope, ports), [graph, scope, ports]);
  const d = useMemo(() => previewDrawing(l, width, maxHeight, zoom), [l, width, maxHeight, zoom]);
  if (!d) return <>{empty}</>;
  const { w: sheetW, h: sheetH, k } = d;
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
          const g = drag.current,
            el = box.current!;
          if (g) {
            // the pointer's move is in the screen's pixels, the scroll in the box's own: a page's zoom scales those
            const z = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || pageZoom();
            el.scrollLeft = g.l - (e.clientX - g.x) / z;
            el.scrollTop = g.t - (e.clientY - g.y) / z;
          }
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <div className="fp-sheet" style={{ width: sheetW, height: sheetH }}>
          {d.frames.map((f) => (
            <div key={f.id} className="fp-frame" style={{ left: f.left, top: f.top, width: f.w, height: f.h }}>
              <span>{f.label}</span>
            </div>
          ))}
          <svg className="fp-wires" width={sheetW} height={sheetH} aria-hidden="true">
            {d.wires.map((w, i) => (
              <g key={i} className={w.step ? "fp-step" : undefined}>
                <path d={w.d} />
                {w.arrow && <path className="fp-arrow" d={w.arrow} />}
              </g>
            ))}
            {d.stubs.map((s, i) => (
              <path key={i} className="fp-stub-wire" d={s.d} />
            ))}
          </svg>
          {d.plates.map(({ plate: p, left, top, w, h, font, ins, outs }) => (
            <div
              key={p.id}
              className={`fp-block${p.group ? " fp-group" : ""}`}
              role="group"
              style={{ left, top, width: w, fontSize: font }}
              aria-label={`${p.label}: ${p.type}`}
              title={`${p.label}: ${p.type}`}
            >
              <div className="fp-plate" style={{ height: h }}>
                {p.ins.map((x, i) => (
                  <i key={`i${x}`} className="fp-port fp-in" style={{ top: ins[i] }} title={x} />
                ))}
                {p.outs.map((x, i) => (
                  <i key={`o${x}`} className="fp-port fp-out" style={{ top: outs[i] }} title={x} />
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
          ))}
          {/* a name 4px past its stub on the left, 12px on the right */}
          {d.stubs.map((s, i) => (
            <span
              key={i}
              className={`fp-stub ${s.out ? "fp-out" : "fp-in"}`}
              style={s.out ? { left: s.x + 48, top: s.y } : { right: sheetW - s.x + 40, top: s.y }}
            >
              {s.other}
            </span>
          ))}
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

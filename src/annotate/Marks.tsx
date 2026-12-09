// The annotation marks as React (ui-example.html §15), for the docs' editor and pages: SVG parts to put in an
// `<svg className="pb-marks theme-dark" data-app="julix">` over the screenshot, in its pixels. The geometry is
// marksModel.ts's, the paint annotate.css's. `scale` defaults to the Large interface scale (MARK_SCALE).
import { useId, type CSSProperties, type ReactNode } from "react";
import {
  arrowPath,
  boxRect,
  calloutBox,
  focusPath,
  markerBox,
  MARK_SCALE,
  n2,
  redactRect,
  type CalloutSide,
  type MarkerKind,
  type Point,
  type Rect,
  type RoundBox,
} from "./marksModel.ts";

type Scaled = { scale?: number };
/** A scale other than annotate.css's, set on the mark so the CSS-drawn parts (callout, well) agree. */
const scaleStyle = (scale?: number) =>
  scale === undefined || scale === MARK_SCALE ? undefined : ({ "--mark-scale": scale } as CSSProperties);
const Box = ({ b, className, strokeWidth }: { b: RoundBox; className?: string; strokeWidth?: number }) => (
  <rect
    className={className}
    x={n2(b.x)}
    y={n2(b.y)}
    width={n2(b.width)}
    height={n2(b.height)}
    rx={n2(b.radius)}
    strokeWidth={strokeWidth === undefined ? undefined : n2(strokeWidth)}
  />
);

/** A number (round) or letter (squared) marker centred on `at`; `tint` for a second voice (`.key.primary`). */
export function Marker({
  at,
  label,
  kind = "number",
  tint,
  scale,
}: { at: Point; label: string; kind?: MarkerKind; tint?: boolean } & Scaled) {
  const g = markerBox(at, label, { kind, scale }),
    t = g.tintLine;
  return (
    <g className={`mark-marker mark-${kind}${tint ? " mark-tinted" : ""}`} style={scaleStyle(scale)}>
      <Box b={g.ring} className="mark-casing" />
      <Box b={g.key} className="mark-key" />
      {tint && (
        <Box
          b={{
            x: g.key.x + t / 2,
            y: g.key.y + t / 2,
            width: g.key.width - t,
            height: g.key.height - t,
            radius: g.key.radius - t / 2,
          }}
          className="mark-tint-line"
          strokeWidth={t}
        />
      )}
      <text
        className="mark-label"
        x={n2(at[0])}
        y={n2(at[1])}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={n2(g.fontSize)}
      >
        {label}
      </text>
    </g>
  );
}

/** An arrow: a step wire through `points`, its head on the last one (`head={false}`: a plain line). */
export function MarkArrow({ points, head = true, scale }: { points: readonly Point[]; head?: boolean } & Scaled) {
  const a = arrowPath(points, { head, scale });
  return (
    <g className="mark-arrow" style={scaleStyle(scale)}>
      <path className="mark-wire-casing" d={a.d} strokeWidth={n2(a.casing)} />
      {a.head && <polygon className="mark-head-casing" points={a.head} strokeWidth={n2(a.headCasing)} />}
      <path className="mark-wire" d={a.d} strokeWidth={n2(a.line)} />
      {a.head && <polygon className="mark-head" points={a.head} />}
    </g>
  );
}

/** A box round a control, or with `area` round a region (softer, rounder). `rect` is the part's own box. */
export function MarkBox({ rect, area, scale }: { rect: Rect; area?: boolean } & Scaled) {
  const b = boxRect(rect, { area, scale });
  return (
    <g className={`mark-box${area ? " mark-area" : ""}`} style={scaleStyle(scale)}>
      <Box b={b} className="mark-box-casing" strokeWidth={b.casing} />
      <Box b={b} className="mark-outline" strokeWidth={b.line} />
    </g>
  );
}

/** Focus: the dialog scrim over the screenshot (`size`) but `regions`, each ringed unless `ring={false}`. */
export function MarkFocus({
  size,
  regions,
  ring = true,
  scale,
}: { size: [number, number]; regions: readonly Rect[]; ring?: boolean } & Scaled) {
  const f = focusPath(size, regions, { scale });
  return (
    <g className="mark-focus" style={scaleStyle(scale)}>
      <path className="mark-dim" d={f.d} fillRule="evenodd" />
      {ring && f.cutouts.map((d, i) => <path key={i} className="mark-outline" d={d} strokeWidth={n2(f.line)} />)}
    </g>
  );
}

/**
 * A callout, the kit's toast: `children` (or `text`), a mono second line `meta`, a marker `n` leading it. Beside `at`
 * on `side`, or its top-left corner on `at`. `size` is the screenshot's: the browser lays the callout out within it.
 */
export function MarkCallout({
  size,
  at,
  side,
  text,
  children,
  meta,
  n,
  kind,
  tint,
  maxWidth = 480,
  scale,
}: {
  size: [number, number];
  at: Point;
  side?: CalloutSide;
  text?: string;
  children?: ReactNode;
  meta?: ReactNode;
  n?: string;
  kind?: MarkerKind;
  tint?: boolean;
  maxWidth?: number;
} & Scaled) {
  const c = calloutBox(at, side, { scale });
  return (
    <foreignObject className="mark-text" x={0} y={0} width={size[0]} height={size[1]} style={scaleStyle(scale)}>
      <div style={{ position: "relative", width: size[0], height: size[1] }}>
        <div className="mark-callout" style={{ left: c.left, top: c.top, transform: c.transform, maxWidth }}>
          {n !== undefined && (
            <span className={`mark${kind === "letter" ? " letter" : ""}${tint ? " tint" : ""}`}>{n}</span>
          )}
          <span>
            {children ?? text}
            {meta !== undefined && <span className="mark-callout-meta">{meta}</span>}
          </span>
        </div>
      </div>
    </foreignObject>
  );
}

/**
 * Redaction over `rect`: an empty well, or with `glass` (the screenshot's `<image>` as `#id`) what is under it
 * blurred behind frosted glass. Without the image glass can't blur, so the mark is a well: it always hides.
 */
export function MarkRedact({ rect, glass, scale }: { rect: Rect; glass?: string } & Scaled) {
  const b = redactRect(rect, { scale }),
    id = `mark-clip${useId().replace(/:/g, "")}`;
  if (!glass)
    return (
      <foreignObject
        className="mark-redact"
        x={n2(b.x)}
        y={n2(b.y)}
        width={n2(b.width)}
        height={n2(b.height)}
        style={scaleStyle(scale)}
      >
        <div className="mark-well" />
      </foreignObject>
    );
  return (
    <g className="mark-redact" style={scaleStyle(scale)}>
      <clipPath id={id}>
        <Box b={b} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <use className="mark-blur" href={glass} />
        <Box b={b} className="mark-glass" />
      </g>
    </g>
  );
}

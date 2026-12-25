// The annotation marks' geometry (ui-example.html §15): pure functions, from a point or a box in the screenshot's
// pixels to SVG. The paint is annotate.css's (`--mark-*` on a `.pb-marks` scope: the screenshot's app and theme);
// the lengths here are the same tokens' values, times the scale (the Large interface scale over a screenshot).
// Marks.tsx draws these as React; `marksSvg` writes a whole marked screenshot as one SVG string (the docs' tool).
import { roundedPolyline, stepArrow, type Point } from "../canvas/wireRouting.ts";
import { colorTone } from "../controls/colorModel.ts";
import { isPenColor } from "./pen.ts";
import type { PenSize } from "./scene.ts";

export type { Point };
/** x, y, width, height in the screenshot's pixels. */
export type Rect = [number, number, number, number];
export type MarkerKind = "number" | "letter";
export type CalloutSide = "right" | "left" | "above" | "below";

/** Over a screenshot the marks are drawn at the Large interface scale (scale.ts SCALES), annotate.css's --mark-scale. */
export const MARK_SCALE = 1.25;

/** annotate.css's lengths at scale 1, in px (test/annotate.test.ts holds them to the CSS). */
export const MARK_METRICS = {
  size: 24,
  pad: 9,
  fontSize: 13,
  ring: 2,
  line: 2,
  casing: 5,
  headLength: 9,
  headHalf: 4,
  bend: 8,
  offset: 3,
  letterRadius: 8,
  boxRadius: 8,
  areaRadius: 12,
  cutoutRadius: 12,
  redactRadius: 4,
  penSmall: 2,
  penMedium: 4,
  penLarge: 8,
  penEdge: 1.4,
} as const;
export type MarkMetrics = { -readonly [K in keyof typeof MARK_METRICS]: number };

/** The metrics at `scale`. */
export function markMetrics(scale = MARK_SCALE): MarkMetrics {
  const m = {} as MarkMetrics;
  for (const k of Object.keys(MARK_METRICS) as (keyof MarkMetrics)[]) m[k] = MARK_METRICS[k] * scale;
  return m;
}

/** A number for an attribute: at most two decimals, no trailing zeros. */
export const n2 = (x: number) => String(Math.round(x * 100) / 100);
const esc = (s: unknown) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const grow = ([x, y, w, h]: Rect, o: number): Rect => [x - o, y - o, w + 2 * o, h + 2 * o];

/** A rounded rectangle as a path (for cutouts, which a `<rect>` cannot make). */
export function roundedRect([x, y, w, h]: Rect, r: number): string {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  return (
    `M${n2(x + r)} ${n2(y)}H${n2(x + w - r)}A${n2(r)} ${n2(r)} 0 0 1 ${n2(x + w)} ${n2(y + r)}V${n2(y + h - r)}` +
    `A${n2(r)} ${n2(r)} 0 0 1 ${n2(x + w - r)} ${n2(y + h)}H${n2(x + r)}A${n2(r)} ${n2(r)} 0 0 1 ${n2(x)} ${n2(y + h - r)}` +
    `V${n2(y + r)}A${n2(r)} ${n2(r)} 0 0 1 ${n2(x + r)} ${n2(y)}Z`
  );
}

export type RoundBox = { x: number; y: number; width: number; height: number; radius: number };
const box = ([x, y, width, height]: Rect, radius: number): RoundBox => ({ x, y, width, height, radius });

export type MarkerGeometry = { key: RoundBox; ring: RoundBox; fontSize: number; tintLine: number };

/**
 * A marker centred on `at`: the kit's small round key (a number) or the same key squared to --radius-md (a letter).
 * Two characters or more widen it to a pill, as a key widens to its label (tabular digits are about 0.62 em).
 */
export function markerBox(
  at: Point,
  label: string,
  { kind = "number", scale = MARK_SCALE }: { kind?: MarkerKind; scale?: number } = {},
): MarkerGeometry {
  const m = markMetrics(scale),
    h = m.size;
  const w = label.length > 1 ? Math.max(h, 0.62 * m.fontSize * label.length + 2 * m.pad) : h;
  const r = kind === "number" ? h / 2 : m.letterRadius;
  const k: Rect = [at[0] - w / 2, at[1] - h / 2, w, h];
  return { key: box(k, r), ring: box(grow(k, m.ring), r + m.ring), fontSize: m.fontSize, tintLine: scale };
}

export type ArrowGeometry = { d: string; head: string | null; casing: number; line: number; headCasing: number };

/** A bent arrow (`smooth`, three points) goes through its middle one: the control of the curve that does. */
const bend = ([a, m, b]: readonly Point[]): Point => [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2];
const bent = (points: readonly Point[], smooth?: boolean) => !!smooth && points.length === 3;

/** An arrow's line as points to hit: a bent one's along its curve, any other's as they are. */
export function arrowLine(points: readonly Point[], smooth?: boolean): readonly Point[] {
  if (!bent(points, smooth)) return points;
  const [a, c, b] = [points[0], bend(points), points[2]];
  return Array.from({ length: 13 }, (_, i) => {
    const t = i / 12,
      at = (k: 0 | 1) => (1 - t) ** 2 * a[k] + 2 * (1 - t) * t * c[k] + t ** 2 * b[k];
    return [at(0), at(1)] as Point;
  });
}

/**
 * An arrow: a step wire through `points` (bends rounded by roundedPolyline; `smooth`: a curve, the one through the middle
 * of three points, or the pen's through many, for a path drawn by hand), its head stepArrow's. The line stops at the
 * head's base, so the head's tip stays sharp.
 */
export function arrowPath(
  points: readonly Point[],
  { head = true, smooth = false, scale = MARK_SCALE }: { head?: boolean; smooth?: boolean; scale?: number } = {},
): ArrowGeometry {
  const m = markMetrics(scale),
    curved = bent(points, smooth),
    through = curved ? [points[0], bend(points), points[2]] : points,
    line = through.map((p) => [p[0], p[1]] as Point);
  let tri: string | null = null;
  if (head && points.length >= 2) {
    tri = stepArrow(through, m.headLength, m.headHalf);
    const [a, b] = [through[through.length - 2], through[through.length - 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const back = m.headLength - 0.5;
    line[line.length - 1] = [b[0] - ux * back, b[1] - uy * back];
  }
  const at = (i: number) => `${n2(line[i][0])} ${n2(line[i][1])}`;
  return {
    d: curved ? `M${at(0)}Q${at(1)} ${at(2)}` : smooth ? curve(line) : roundedPolyline(line, m.bend),
    head: tri,
    casing: m.casing,
    line: m.line,
    headCasing: m.casing - m.line,
  };
}

/** A curve through points: straight to the first midpoint, then a curve through each next midpoint with the point as its
 *  control, and straight on to the last. One point is a dot (a round cap on no length). The pen's line and a freehand arrow's. */
function curve(points: readonly Point[]): string {
  const f = (p: Point) => `${n2(p[0])} ${n2(p[1])}`;
  if (!points.length) return "";
  if (points.length < 2) return `M${f(points[0])}L${f(points[0])}`;
  let d = `M${f(points[0])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1];
    d += `Q${f(a)} ${f([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])}`;
  }
  return `${d}L${f(points[points.length - 1])}`;
}

/** The pen's width for a size, at `scale`. */
export function penWidth(size: PenSize = "medium", scale = MARK_SCALE): number {
  const m = markMetrics(scale);
  return size === "small" ? m.penSmall : size === "large" ? m.penLarge : m.penMedium;
}

export type BoxGeometry = RoundBox & { line: number; casing: number };

/** A box round a control (the full accent, --radius-md) or an area (--accent-select, --radius-lg), --select-offset out. */
export function boxRect(
  rect: Rect,
  { area = false, scale = MARK_SCALE }: { area?: boolean; scale?: number } = {},
): BoxGeometry {
  const m = markMetrics(scale);
  return { ...box(grow(rect, m.offset), area ? m.areaRadius : m.boxRadius), line: m.line, casing: m.line + 2 * m.ring };
}

/** Focus: the scrim over the whole `size` but the regions, each cut out --select-offset round it with --radius-lg. */
export function focusPath(
  size: [number, number],
  regions: readonly Rect[],
  { scale = MARK_SCALE }: { scale?: number } = {},
): { d: string; cutouts: string[]; line: number } {
  const m = markMetrics(scale),
    [W, H] = size;
  const cutouts = regions.map((g) => roundedRect(grow(g, m.offset), m.cutoutRadius));
  return { d: `M-2 -2H${n2(W + 2)}V${n2(H + 2)}H-2Z` + cutouts.join(""), cutouts, line: m.line };
}

/**
 * Where a callout sits: beside `at` on `side`, half a marker away, centred on it; with no side its top-left corner
 * is `at`. CSS for an absolutely placed box (the callout is laid out by the browser: no text is measured here).
 */
export function calloutBox(
  at: Point,
  side?: CalloutSide,
  { scale = MARK_SCALE }: { scale?: number } = {},
): { left: number; top: number; transform: string } {
  const gap = n2(markMetrics(scale).size / 2);
  const transform =
    side === "right"
      ? `translate(${gap}px, -50%)`
      : side === "left"
        ? `translate(calc(-100% - ${gap}px), -50%)`
        : side === "above"
          ? `translate(-50%, calc(-100% - ${gap}px))`
          : side === "below"
            ? `translate(-50%, ${gap}px)`
            : "none";
  return { left: at[0], top: at[1], transform };
}

/** Redaction: the rect exactly, its corners --radius-sm. */
export function redactRect(rect: Rect, { scale = MARK_SCALE }: { scale?: number } = {}): RoundBox {
  return box(rect, markMetrics(scale).redactRadius);
}

// ---- as SVG text ----

type Scaled = { scale?: number };
/** A scale other than annotate.css's, set on the mark so the CSS-drawn parts (callout, well) agree. */
const scaleStyle = (scale?: number) =>
  scale === undefined || scale === MARK_SCALE ? "" : ` style="--mark-scale:${scale}"`;
const rect = (b: RoundBox, cls: string, extra = "") =>
  `<rect${cls ? ` class="${cls}"` : ""} x="${n2(b.x)}" y="${n2(b.y)}" width="${n2(b.width)}" height="${n2(b.height)}" rx="${n2(b.radius)}"${extra}/>`;

export function markerSvg(at: Point, label: string, o: { kind?: MarkerKind; tint?: boolean } & Scaled = {}): string {
  const g = markerBox(at, label, o),
    t = g.tintLine;
  const line = o.tint
    ? rect(
        {
          x: g.key.x + t / 2,
          y: g.key.y + t / 2,
          width: g.key.width - t,
          height: g.key.height - t,
          radius: g.key.radius - t / 2,
        },
        "mark-tint-line",
        ` stroke-width="${n2(t)}"`,
      )
    : "";
  return (
    `<g class="mark-marker mark-${o.kind ?? "number"}${o.tint ? " mark-tinted" : ""}"${scaleStyle(o.scale)}>` +
    rect(g.ring, "mark-casing") +
    rect(g.key, "mark-key") +
    line +
    `<text class="mark-label" x="${n2(at[0])}" y="${n2(at[1])}" text-anchor="middle" ` +
    `dominant-baseline="central" font-size="${n2(g.fontSize)}">${esc(label)}</text></g>`
  );
}

export function arrowSvg(points: readonly Point[], o: { head?: boolean; smooth?: boolean } & Scaled = {}): string {
  const a = arrowPath(points, o);
  return (
    `<g class="mark-arrow"${scaleStyle(o.scale)}><path class="mark-wire-casing" d="${a.d}" stroke-width="${n2(a.casing)}"/>` +
    (a.head ? `<polygon class="mark-head-casing" points="${a.head}" stroke-width="${n2(a.headCasing)}"/>` : "") +
    `<path class="mark-wire" d="${a.d}" stroke-width="${n2(a.line)}"/>` +
    (a.head ? `<polygon class="mark-head" points="${a.head}"/>` : "") +
    "</g>"
  );
}

/**
 * A pen stroke: the line in its colour (`#rrggbb` as picked, written on the path itself, so it is the same in both themes;
 * none is the app's accent) and, with `edge`, a thin edge round it in the screenshot's own background (annotate.css's
 * --mark-casing, as a marker's ring is), so a stroke of any colour reads on any part of a window. A picture has no
 * window behind it: `edge: false`. `data-tone` says a stroke is pale or dark, for a thin shadow on a stroke that would
 * otherwise vanish into the paper.
 */
export function penSvg(
  points: readonly Point[],
  o: { color?: string; size?: PenSize; edge?: boolean } & Scaled = {},
): string {
  const d = curve(points),
    w = penWidth(o.size, o.scale),
    hex = isPenColor(o.color) ? o.color : undefined;
  const edge =
    o.edge === false
      ? ""
      : `<path class="mark-pen-edge" d="${d}" stroke-width="${n2(w + 2 * markMetrics(o.scale).penEdge)}"/>`;
  return (
    `<g class="mark-pen-stroke">${edge}<path class="mark-pen"` +
    `${hex ? ` data-tone="${colorTone(hex)}" style="stroke:${hex}"` : ""} d="${d}" stroke-width="${n2(w)}"/></g>`
  );
}

/** A small copy of a stroke for a list: its path in a square view of its own (the stroke's longer side, at least 40 px, and
 *  a margin), and a line width in screen px for it (`vector-effect: non-scaling-stroke`), thinner as the size is. */
export function penThumb(
  points: readonly Point[],
  size: PenSize = "medium",
): { viewBox: string; d: string; width: number } {
  const xs = points.length ? points.map((p) => p[0]) : [0],
    ys = points.length ? points.map((p) => p[1]) : [0];
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
  const s = Math.max(w, h, 40),
    pad = s * 0.16;
  return {
    viewBox: [x0 + w / 2 - s / 2 - pad, y0 + h / 2 - s / 2 - pad, s + 2 * pad, s + 2 * pad].map(n2).join(" "),
    d: curve(points),
    width: { small: 1.5, medium: 2.25, large: 3.5 }[size],
  };
}

/** What a selected stroke has over it in the editor, which is not part of the image (never in a copy or a saved picture):
 *  a thin line in the accent round it, a gap of the panel's colour inside that, then the stroke again. In screen pixels:
 *  `px` is the image's pixels in one screen pixel. */
export const SELECT = { gap: 3, line: 1.5 } as const;
export function penSelectSvg(
  points: readonly Point[],
  o: { color?: string; size?: PenSize; edge?: boolean } & Scaled & { px: number },
): string {
  const d = curve(points),
    w = penWidth(o.size, o.scale) + (o.edge === false ? 0 : 2 * markMetrics(o.scale).penEdge);
  const gap = SELECT.gap * o.px,
    line = SELECT.line * o.px;
  return (
    `<g class="mark-select"><path class="mark-select-line" d="${d}" stroke-width="${n2(w + 2 * (gap + line))}"/>` +
    `<path class="mark-select-gap" d="${d}" stroke-width="${n2(w + 2 * gap)}"/>${penSvg(points, o)}</g>`
  );
}

export function boxSvg(r: Rect, o: { area?: boolean } & Scaled = {}): string {
  const b = boxRect(r, o);
  return (
    `<g class="mark-box${o.area ? " mark-area" : ""}"${scaleStyle(o.scale)}>` +
    rect(b, "mark-box-casing", ` stroke-width="${n2(b.casing)}"`) +
    rect(b, "mark-outline", ` stroke-width="${n2(b.line)}"`) +
    "</g>"
  );
}

export function focusSvg(
  size: [number, number],
  regions: readonly Rect[],
  o: { ring?: boolean } & Scaled = {},
): string {
  const f = focusPath(size, regions, o);
  return (
    `<g class="mark-focus"${scaleStyle(o.scale)}><path class="mark-dim" d="${f.d}" fill-rule="evenodd"/>` +
    (o.ring === false
      ? ""
      : f.cutouts.map((d) => `<path class="mark-outline" d="${d}" stroke-width="${n2(f.line)}"/>`).join("")) +
    "</g>"
  );
}

/** A callout, the kit's toast: `text`, a mono second line `meta`, a marker `n` leading it. `size` is the screenshot's. */
export function calloutSvg(
  size: [number, number],
  at: Point,
  text: string,
  o: {
    side?: CalloutSide;
    meta?: string;
    n?: string;
    kind?: MarkerKind;
    tint?: boolean;
    maxWidth?: number;
    /** The callout's width, when it was resized: its words wrap in it. */
    width?: number;
  } & Scaled = {},
): string {
  const c = calloutBox(at, o.side, o);
  const mk =
    o.n === undefined
      ? ""
      : `<span class="mark${o.kind === "letter" ? " letter" : ""}${o.tint ? " tint" : ""}">${esc(o.n)}</span>`;
  const meta = o.meta === undefined ? "" : `<span class="mark-callout-meta">${esc(o.meta)}</span>`;
  const wide = o.width ? `width:${n2(o.width)}px` : `max-width:${o.maxWidth ?? 480}px`;
  return (
    `<foreignObject class="mark-text" x="0" y="0" width="${size[0]}" height="${size[1]}"${scaleStyle(o.scale)}>` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${size[0]}px;height:${size[1]}px">` +
    `<div class="mark-callout" style="left:${n2(c.left)}px;top:${n2(c.top)}px;transform:${c.transform};${wide}">` +
    `${mk}<span>${esc(text)}${meta}</span></div></div></foreignObject>`
  );
}

/**
 * Redaction: an empty well, or with `glass` (the screenshot's `<image>`, as `#id`) the part under it blurred behind
 * --surface-float. Glass needs the image: without one the mark is a well, which hides what it covers.
 */
export function redactSvg(r: Rect, o: { glass?: string; id?: string } & Scaled = {}): string {
  const b = redactRect(r, o);
  if (!o.glass)
    return (
      `<foreignObject class="mark-redact" x="${n2(b.x)}" y="${n2(b.y)}" width="${n2(b.width)}" height="${n2(b.height)}"${scaleStyle(o.scale)}>` +
      `<div xmlns="http://www.w3.org/1999/xhtml" class="mark-well"></div></foreignObject>`
    );
  const id = o.id ?? `mark-clip-${Math.round(b.x)}-${Math.round(b.y)}`;
  return (
    `<g class="mark-redact"${scaleStyle(o.scale)}><clipPath id="${esc(id)}">${rect(b, "")}</clipPath>` +
    `<g clip-path="url(#${esc(id)})"><use class="mark-blur" href="${esc(o.glass)}"/>` +
    rect(b, "mark-glass") +
    "</g></g>"
  );
}

/** One mark, as data (what the docs' tool reads from a scene). */
export type Mark =
  | { kind: "number" | "letter"; at: Point; n: string; tint?: boolean }
  | { kind: "arrow"; points: Point[]; head?: boolean; smooth?: boolean }
  | { kind: "pen"; points: Point[]; color?: string; size?: PenSize }
  | { kind: "box"; rect: Rect; area?: boolean }
  | { kind: "focus"; regions: Rect[]; ring?: boolean }
  | {
      kind: "text";
      at: Point;
      text: string;
      side?: CalloutSide;
      meta?: string;
      n?: string;
      tint?: boolean;
      width?: number;
    }
  | { kind: "redact"; rect: Rect; glass?: boolean };

/**
 * A marked screenshot as one SVG: the image (`image`, a URL or data URI) with every mark over it, in `app`'s accent
 * and `theme`. Needs tokens.css and annotate.css where it is shown (inline in a page, or the tool's render). `id`
 * names its image and clips: give each SVG on one page its own. `edge: false` leaves the thin edge off the pen's strokes:
 * it is for a screenshot, where a stroke is over a window; a picture has none.
 */
export function marksSvg(
  size: [number, number],
  marks: readonly Mark[],
  {
    app,
    theme,
    image,
    scale,
    id = "mark-shot",
    edge,
  }: { app?: string; theme?: "light" | "dark"; image?: string; id?: string; edge?: boolean } & Scaled = {},
): string {
  const [W, H] = size,
    img = id;
  // one dimming for every focus mark: a second one would dim what the first keeps lit
  const lit = marks.flatMap((m) => (m.kind === "focus" ? m.regions : [])),
    first = marks.findIndex((m) => m.kind === "focus");
  const one = (m: Mark, i: number): string => {
    switch (m.kind) {
      case "number":
      case "letter":
        return markerSvg(m.at, m.n, { kind: m.kind, tint: m.tint, scale });
      case "arrow":
        return arrowSvg(m.points, { head: m.head, smooth: m.smooth, scale });
      case "pen":
        return penSvg(m.points, { color: m.color, size: m.size, edge, scale });
      case "box":
        return boxSvg(m.rect, { area: m.area, scale });
      case "focus":
        return i === first ? focusSvg(size, lit, { ring: m.ring, scale }) : "";
      case "text": {
        const { side, meta, n, tint, width } = m;
        return calloutSvg(size, m.at, m.text, { side, meta, n, tint, width, scale });
      }
      case "redact":
        return redactSvg(m.rect, { glass: m.glass && image ? `#${img}` : undefined, id: `${img}-clip-${i}`, scale });
    }
  };
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="pb-marks${theme ? ` theme-${theme}` : ""}"${app ? ` data-app="${esc(app)}"` : ""} ` +
    `width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"${scaleStyle(scale)}>` +
    (image
      ? `<defs><image id="${img}" href="${esc(image)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none"/></defs><use href="#${img}"/>`
      : "") +
    marks.map(one).join("") +
    "</svg>"
  );
}

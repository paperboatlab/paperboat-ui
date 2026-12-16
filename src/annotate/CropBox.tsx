// The box with handles over the image: the crop tool's (drag inside to move it, a side or a corner to resize it, free or
// held to a ratio) and, with `name`, a selected mark's (the handles resize it; a press inside goes to the image, which
// moves the mark). The arrow keys nudge either. The geometry is media/crop.ts's, in fractions of the picture; the box
// speaks pixels. A whole-picture crop lets a press through, so a drag there draws a new one.
import { drag, pixels, type Rect as Fraction } from "../media/crop.ts";
import type { Rect } from "./anchor.ts";

export type Ratio = "free" | "original" | "1:1" | "4:3" | "16:9";
export const RATIOS: { value: Ratio; label: string }[] = [
  { value: "free", label: "Free" },
  { value: "original", label: "Original" },
  { value: "1:1", label: "1:1" },
  { value: "4:3", label: "4:3" },
  { value: "16:9", label: "16:9" },
];
const HANDLES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** A ratio as width / height in pixels (the picture's own for "original"), null for free. */
export const ratioOf = (r: Ratio, size: readonly [number, number]): number | null =>
  r === "free" ? null : r === "original" ? size[0] / size[1] : (([a, b]) => a / b)(r.split(":").map(Number));

const frac = (r: Rect, [W, H]: readonly [number, number]): Fraction => ({
  x: r[0] / W,
  y: r[1] / H,
  w: r[2] / W,
  h: r[3] / H,
});
const box = (f: Fraction, [W, H]: readonly [number, number]): Rect => {
  const p = pixels(f, W, H);
  return [p.x, p.y, p.w, p.h];
};

export function CropBox({
  rect,
  size,
  scale,
  ratio,
  name,
  onChange,
}: {
  /** The box in the picture's pixels. */
  rect: Rect;
  size: [number, number];
  /** Screen pixels per picture pixel. */
  scale: number;
  ratio: number | null;
  /** A mark's box, by its name in words for a screen reader. Left out: the crop's. */
  name?: string;
  /** The crop as it moves (`done` false) and when it is let go or nudged (`done` true). */
  onChange: (r: Rect, done: boolean) => void;
}) {
  const whole = rect[0] <= 0 && rect[1] <= 0 && rect[2] >= size[0] && rect[3] >= size[1];
  const start = (edge: string) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const from = frac(rect, size),
      x0 = e.clientX,
      y0 = e.clientY;
    const to = (m: { clientX: number; clientY: number }) =>
      box(
        drag(
          from,
          edge,
          (m.clientX - x0) / (size[0] * scale),
          (m.clientY - y0) / (size[1] * scale),
          ratio,
          size[0],
          size[1],
          name ? 0.005 : undefined, // a mark can be much smaller than a crop
        ),
        size,
      );
    const move = (m: PointerEvent) => onChange(to(m), false);
    const up = (m: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      onChange(to(m), true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const nudge = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.05 : 0.01,
      d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    onChange(box(drag(frac(rect, size), "", d[0], d[1], null, size[0], size[1], name ? 0 : undefined), size), true);
  };
  return (
    <div
      className={`shot-crop${name ? " mark-box" : whole ? " whole" : ""}`}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the crop is moved with the arrow keys
      tabIndex={0}
      role="group"
      aria-label={name ?? "Crop: drag to move, the handles to resize, arrows to nudge"}
      style={{ left: rect[0] * scale, top: rect[1] * scale, width: rect[2] * scale, height: rect[3] * scale }}
      onPointerDown={whole || name ? undefined : start("")}
      onKeyDown={nudge}
    >
      {!name && <i className="grid" />}
      {HANDLES.map((h) => (
        <i key={h} className={`h ${h}`} onPointerDown={start(h)} />
      ))}
    </div>
  );
}

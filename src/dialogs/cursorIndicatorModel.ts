// Pure geometry and badge resolution for CursorIndicator: normalizes a caret rect or point, places the
// floating chip below (or flipped above) the caret, and clamps it inside the viewport and any optional bounds.
import type { FloatSide } from "./Popover.tsx";

export type CursorRect = { top: number; bottom: number; left: number; right: number };
export type CursorPoint = { x: number; y: number };
export type CursorAnchor = CursorRect | CursorPoint;
export type CursorGlyphStyle = "bold" | "italic" | "bold-italic" | "strike" | "mono";
export type CursorTone = "accent" | "neutral" | "muted" | "danger";
export type CursorAlign = "start" | "center" | "end";

export type CursorBadge = {
  id?: string;
  label: string;
  style?: CursorGlyphStyle;
  tone?: CursorTone;
  active?: boolean;
  ariaLabel?: string;
};

export type CursorPlacement = {
  /** Preferred side relative to the caret. Default "below". */
  side?: FloatSide;
  /** Horizontal alignment relative to the caret. Default "center". */
  align?: CursorAlign;
  /** Gap between the caret and the chip, in screen px. Default 5. */
  gap?: number;
  /** Minimum clearance from viewport / bounds edges, in screen px. Default 8. */
  margin?: number;
  /** Optional bounding rect (e.g. an editor scrollport) in screen px to clamp within. */
  bounds?: CursorRect;
};

export type CursorPlace = {
  side: FloatSide;
  top: number;
  left: number;
};

export const CURSOR_GAP = 5;
export const CURSOR_MARGIN = 8;

/** Turns a point `{ x, y }` or rect `{ top, bottom, left, right }` into a normalized rect. */
export function normalizeCursorAnchor(anchor: CursorAnchor): CursorRect {
  if ("x" in anchor) {
    return { top: anchor.y, bottom: anchor.y, left: anchor.x, right: anchor.x };
  }
  return {
    top: Math.min(anchor.top, anchor.bottom),
    bottom: Math.max(anchor.top, anchor.bottom),
    left: Math.min(anchor.left, anchor.right),
    right: Math.max(anchor.left, anchor.right),
  };
}

/** Resolves shorthand `label` + `glyphStyle` or an explicit `badges` list into display badges. */
export function resolveCursorBadges(
  label?: string,
  glyphStyle?: CursorGlyphStyle,
  badges?: readonly CursorBadge[],
): readonly CursorBadge[] {
  if (badges && badges.length > 0) return badges;
  if (label) return [{ id: label, label, style: glyphStyle }];
  return [];
}

/**
 * Places the indicator beside `anchor` in screen px: defaults to `CURSOR_GAP` px below, flips above when
 * clipped near the bottom edge (and above has more room), and clamps inside the viewport and `bounds`.
 */
export function placeCursor(
  anchor: CursorAnchor,
  box: { width: number; height: number },
  view: { width: number; height: number },
  { side = "below", align = "center", gap = CURSOR_GAP, margin = CURSOR_MARGIN, bounds }: CursorPlacement = {},
): CursorPlace {
  const rect = normalizeCursorAnchor(anchor);
  const boundLeft = bounds ? Math.max(0, bounds.left) : 0;
  const boundRight = bounds ? Math.min(view.width, bounds.right) : view.width;
  const boundTop = bounds ? Math.max(0, bounds.top) : 0;
  const boundBottom = bounds ? Math.min(view.height, bounds.bottom) : view.height;

  const minLeft = boundLeft + margin;
  const maxLeft = Math.max(minLeft, boundRight - margin - box.width);
  const minTop = boundTop + margin;
  const maxTop = Math.max(minTop, boundBottom - margin - box.height);

  const belowRoom = boundBottom - margin - (rect.bottom + gap);
  const aboveRoom = rect.top - gap - (boundTop + margin);
  const fits = (s: FloatSide) => box.height <= (s === "below" ? belowRoom : aboveRoom);
  const other: FloatSide = side === "below" ? "above" : "below";
  const chosen: FloatSide =
    !fits(side) && (side === "below" ? aboveRoom > belowRoom : belowRoom > aboveRoom) ? other : side;

  const rawTop = chosen === "below" ? rect.bottom + gap : rect.top - gap - box.height;
  const rawLeft =
    align === "center"
      ? (rect.left + rect.right - box.width) / 2
      : align === "start"
        ? rect.left
        : rect.right - box.width;

  return {
    side: chosen,
    top: Math.max(minTop, Math.min(rawTop, maxTop)),
    left: Math.max(minLeft, Math.min(rawLeft, maxLeft)),
  };
}

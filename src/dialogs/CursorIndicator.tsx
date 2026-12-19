// A compact floating mode indicator anchored beside the text caret: inline formatting (B, I, BI, S) or modal
// editor states (N, I, V, R, SEL). Floats out to the page (portal, fixed, pointer-events: none, --z-overlay)
// so editor panes never clip it and popovers, menus, and dialogs always stack above it.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { pageZoom } from "../theme/scale.ts";
import {
  placeCursor,
  resolveCursorBadges,
  type CursorAnchor,
  type CursorBadge,
  type CursorGlyphStyle,
  type CursorPlacement,
  type CursorTone,
} from "./cursorIndicatorModel.ts";

export type CursorIndicatorProps = {
  /** Caret rect or point in screen/viewport px; null hides the indicator. */
  anchor: CursorAnchor | null;
  /** Shorthand single badge label (used when `badges` is omitted or empty). */
  label?: string;
  /** Typographic style for the shorthand `label` badge. */
  glyphStyle?: CursorGlyphStyle;
  /** Explicit list of one or more badges (takes precedence over `label`). */
  badges?: readonly CursorBadge[];
  /** Visual tone of the chip. Default "accent". */
  tone?: CursorTone;
  /** Optional short secondary hint shown beside the badge(s). Omitted by default. */
  hint?: string;
  /** Whether the indicator is shown. Default true when `anchor` and at least one badge are present. */
  visible?: boolean;
  /** Placement options: preferred side ("below"), align ("center"), gap (5 px), margin (8 px), bounds. */
  placement?: CursorPlacement;
  /** Portal target: true (default) portals into document.body; false renders inline; HTMLElement portals into it. */
  portal?: boolean | HTMLElement;
  /** Optional text announced to screen readers via a visually-hidden aria-live="polite" region on mode change. */
  announce?: string;
  className?: string;
};

type PlacedStyle = {
  side: "below" | "above";
  style: CSSProperties;
};

export function CursorIndicator({
  anchor,
  label,
  glyphStyle,
  badges,
  tone = "accent",
  hint,
  visible = true,
  placement,
  portal = true,
  announce,
  className = "",
}: CursorIndicatorProps) {
  const chipRef = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<PlacedStyle | null>(null);
  const [resizeTick, setResizeTick] = useState(0);

  const items = resolveCursorBadges(label, glyphStyle, badges);
  const shown = visible && anchor !== null && items.length > 0;

  const anchorKey =
    anchor === null
      ? ""
      : "x" in anchor
        ? `p:${anchor.x},${anchor.y}`
        : `r:${anchor.top},${anchor.bottom},${anchor.left},${anchor.right}`;
  const bounds = placement?.bounds;
  const boundsKey = bounds ? `${bounds.top},${bounds.bottom},${bounds.left},${bounds.right}` : "";
  const badgeKey = items.map((b) => `${b.id ?? b.label}:${b.label}:${b.style ?? ""}:${b.active ?? ""}`).join("|");

  useLayoutEffect(() => {
    if (!shown || !anchor) {
      setPlaced(null);
      return;
    }
    const el = chipRef.current;
    if (!el) return;
    const zoom = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || pageZoom();
    const box = el.getBoundingClientRect();
    const pos = placeCursor(
      anchor,
      { width: box.width, height: box.height },
      { width: innerWidth, height: innerHeight },
      placement,
    );
    setPlaced({
      side: pos.side,
      style: {
        top: pos.top / zoom,
        left: pos.left / zoom,
      },
    });
  }, [
    shown,
    anchorKey,
    boundsKey,
    badgeKey,
    hint,
    resizeTick,
    placement?.side,
    placement?.align,
    placement?.gap,
    placement?.margin,
  ]); // eslint-disable-line react-hooks/exhaustive-deps -- scalar keys track anchor/bounds/badges cleanly

  useEffect(() => {
    if (!shown) return;
    const onResize = () => setResizeTick((n) => n + 1);
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, [shown]);

  const chip = shown ? (
    <div
      ref={chipRef}
      className={`pb-cursor-indicator ${tone}${className ? ` ${className}` : ""}`}
      data-side={placed?.side ?? placement?.side ?? "below"}
      style={placed ? placed.style : { visibility: "hidden", top: 0, left: 0 }}
      aria-hidden="true"
    >
      {items.map((item, i) => {
        const classes = [
          "pb-cursor-badge",
          item.style,
          item.tone ? `tone-${item.tone}` : undefined,
          item.active === false ? "inactive" : undefined,
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <span key={item.id ?? `${item.label}-${i}`} className={classes}>
            {item.label}
          </span>
        );
      })}
      {hint ? <span className="pb-cursor-hint">{hint}</span> : null}
    </div>
  ) : null;

  const liveRegion =
    announce !== undefined ? (
      <span className="pb-cursor-live" aria-live="polite" aria-atomic="true">
        {announce}
      </span>
    ) : null;

  if (!chip && !liveRegion) return null;

  const content = (
    <>
      {chip}
      {liveRegion}
    </>
  );

  if (portal === false || typeof document === "undefined") return content;
  const target = portal === true ? document.body : portal;
  return createPortal(content, target);
}

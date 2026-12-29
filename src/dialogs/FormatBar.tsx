// A compact floating formatting toolbar anchored above a text selection rect: bold, italic, strike, code,
// wikilink, math, or any declarative set of toggles and separators. Reuses `useFloat`/`placeFloat` so it
// flips below when clipped near the top, stays inside the window at interface scale, and preserves editor
// selection on click (`preventDefault` on mousedown).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFloat, type FloatAlign, type FloatSide } from "./Popover.tsx";
import type { CursorGlyphStyle, CursorRect } from "./cursorIndicatorModel.ts";
import { composing } from "../controls/composing.ts";

export type FormatBarRect = CursorRect;
export type FormatBarStyle = CursorGlyphStyle;

export type FormatBarItem = {
  id: string;
  label: string;
  title?: string;
  style?: FormatBarStyle;
  active?: boolean;
  disabled?: boolean;
  onSelect: () => void;
};

export type FormatBarSeparator = "-" | { type: "separator"; id?: string };
export type FormatBarEntry = FormatBarItem | FormatBarSeparator;

export type FormatBarProps = {
  /** Selection bounding rect in screen/viewport px; null hides the bar. */
  anchor: FormatBarRect | null;
  /** Declarative buttons and optional separators ("-" or `{ type: "separator" }`). */
  items: readonly FormatBarEntry[];
  /** Whether the bar is shown. Default true when `anchor` and at least one item are present. */
  visible?: boolean;
  /** Accessible name for the toolbar (`role="toolbar"`). Default "Formatting". */
  label?: string;
  /** Preferred side relative to the selection rect. Default "above" (flips below when clipped). */
  side?: FloatSide;
  /** Horizontal alignment relative to the selection rect. Default "center". */
  align?: FloatAlign;
  /** Gap between the selection rect and the bar, in screen px. Default 8. */
  gap?: number;
  /** Optional close handler invoked on Escape or viewport scroll/wheel/resize. */
  onClose?: () => void;
  /** Portal target: true (default) portals into document.body; false renders inline; HTMLElement portals into it. */
  portal?: boolean | HTMLElement;
  className?: string;
};

function isSeparator(entry: FormatBarEntry): entry is FormatBarSeparator {
  return entry === "-" || ("type" in entry && entry.type === "separator");
}

function rectToDomRect(r: FormatBarRect): DOMRect {
  const top = Math.min(r.top, r.bottom);
  const bottom = Math.max(r.top, r.bottom);
  const left = Math.min(r.left, r.right);
  const right = Math.max(r.left, r.right);
  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
    top,
    bottom,
    left,
    right,
    toJSON: () => ({}),
  };
}

export function FormatBar({
  anchor,
  items,
  visible = true,
  label = "Formatting",
  side = "above",
  align = "center",
  gap = 8,
  onClose,
  portal = true,
  className = "",
}: FormatBarProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const [resizeTick, setResizeTick] = useState(0);

  const hasButtons = items.some((entry) => !isSeparator(entry));
  const open = visible && anchor !== null && hasButtons;

  const anchorKey = anchor ? `${anchor.top},${anchor.bottom},${anchor.left},${anchor.right}` : "";
  const virtualAnchor = useMemo(() => {
    if (!anchor || typeof document === "undefined") return null;
    const el = document.createElement("div");
    const domRect = rectToDomRect(anchor);
    el.getBoundingClientRect = () => domRect;
    return el;
  }, [anchorKey]); // eslint-disable-line react-hooks/exhaustive-deps -- scalar key tracks rect coords

  useLayoutEffect(() => {
    anchorRef.current = virtualAnchor;
  }, [virtualAnchor]);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const style = useFloat(anchorRef, boxRef, {
    open,
    side,
    align,
    gap,
    again: `${anchorKey}:${items.length}:${resizeTick}`,
    onLeave: () => closeRef.current?.(),
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !composing(e)) closeRef.current?.();
    };
    const onResize = () => {
      if (!closeRef.current) setResizeTick((n) => n + 1);
    };
    document.addEventListener("keydown", onKeyDown);
    addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      removeEventListener("resize", onResize);
    };
  }, [open]);

  if (!open) return null;

  const bar = (
    <div
      ref={boxRef}
      className={`pb-format-bar${className ? ` ${className}` : ""}`}
      role="toolbar"
      aria-label={label}
      style={style}
      onMouseDown={(e) => e.preventDefault()}
    >
      {items.map((entry, i) => {
        if (isSeparator(entry)) {
          const key = entry === "-" ? `sep-${i}` : (entry.id ?? `sep-${i}`);
          return <span key={key} className="pb-format-sep" role="separator" aria-orientation="vertical" />;
        }
        const classes = ["pb-format-btn", entry.style].filter(Boolean).join(" ");
        return (
          <button
            key={entry.id}
            type="button"
            className={classes}
            title={entry.title}
            aria-label={entry.title ?? entry.label}
            aria-pressed={entry.active ? "true" : "false"}
            disabled={entry.disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!entry.disabled) entry.onSelect();
            }}
          >
            {entry.label}
          </button>
        );
      })}
    </div>
  );

  if (portal === false || typeof document === "undefined") return bar;
  const target = portal === true ? document.body : portal;
  return createPortal(bar, target);
}

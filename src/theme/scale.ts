// The interface scale (Settings › General, REBRAND "Settings"): one setting for every Paperboat app, kept
// beside the theme in $PAPERBOAT_HOME/settings.json (`scale`). The app passes the setting in (useScale) and
// saves the choice itself, as it does the theme.
import { useEffect } from "react";

export type Scale = 0.75 | 1 | 1.25;
export const SCALES: readonly Scale[] = [0.75, 1, 1.25];
export const isScale = (v: unknown): v is Scale => SCALES.includes(v as Scale);

type Zooms = { setZoom?(factor: number): void };
const zooms = (): Zooms | undefined =>
  typeof window === "undefined" ? undefined : (window as { paperboatWindow?: Zooms }).paperboatWindow;

/**
 * Shows the page at `scale`. A Paperboat window zooms itself (`paperboatWindow.setZoom`): the page's layout
 * sees a real smaller or larger viewport. A browser tab takes CSS `zoom` on <html>, and `--page-zoom` for the
 * styles that size by the viewport (`calc(100vh / var(--page-zoom, 1))`).
 */
export function applyScale(scale: Scale, root: { style: CSSStyleDeclaration } = document.documentElement, w = zooms()) {
  const css = w?.setZoom ? 1 : scale;
  w?.setZoom?.(scale);
  root.style.zoom = css === 1 ? "" : String(css);
  if (css === 1) root.style.removeProperty("--page-zoom");
  else root.style.setProperty("--page-zoom", String(css));
}

/**
 * The CSS zoom on the page (a browser tab not at Default), else 1. A point from an event or a rect is in the
 * screen's pixels: divide it by this before it becomes a `left` or `top` inside the page, or take `placeIn`.
 */
export const pageZoom = () => (typeof document === "undefined" ? 1 : Number(document.documentElement.style.zoom) || 1);

type ScreenRect = { left: number; top: number; right: number; bottom: number };
type ScreenPoint = { x: number; y: number };
/** A rectangle's place in the page's own pixels. */
export type Placed = ScreenRect & { width: number; height: number };

/**
 * Where a rectangle or a point of the screen (a `getBoundingClientRect`, an event's `clientX` and `clientY`) is inside
 * `host`, from its left and top edge, in the page's own pixels: what a `left`, a `top` or a `width` in it takes. At an
 * interface scale in a browser tab those are not the screen's. A host that scrolls: add its `scrollLeft` and
 * `scrollTop` for what stands on its content. What is drawn on a React Flow canvas, or handed to `Search`, stays in the
 * screen's pixels.
 */
export function placeIn(host: Element, at: ScreenRect): Placed;
export function placeIn(host: Element, at: ScreenPoint): ScreenPoint;
export function placeIn(host: Element, at: ScreenRect | ScreenPoint): Placed | ScreenPoint {
  const from = host.getBoundingClientRect(),
    zoom = (host as Element & { currentCSSZoom?: number }).currentCSSZoom || pageZoom(),
    x = (n: number) => (n - from.left) / zoom,
    y = (n: number) => (n - from.top) / zoom;
  if (!("left" in at)) return { x: x(at.x), y: y(at.y) };
  const [left, top, right, bottom] = [x(at.left), y(at.top), x(at.right), y(at.bottom)];
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/** Applies the scale at start and on every change. */
export function useScale(scale: Scale) {
  useEffect(() => {
    applyScale(scale);
  }, [scale]);
}

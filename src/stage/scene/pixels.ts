// How many bitmap pixels SceneView draws for each CSS pixel of the view.
import { pageZoom } from "../../theme/scale.ts";

/** The most pixels one picture has: a large view on a dense screen is drawn with fewer than it covers. */
export const MAX_PIXELS = 4_000_000;

/**
 * The screen's own pixels for one CSS pixel of the view, through the page's zoom (a tab's interface scale), so the
 * picture is sharp. Held to MAX_PIXELS, but that never takes a view below one pixel for each of its CSS pixels.
 */
export function pixelRatio(el: HTMLElement): number {
  const zoom = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || pageZoom();
  const screen = (window.devicePixelRatio || 1) * zoom;
  const most = Math.sqrt(MAX_PIXELS / Math.max(el.clientWidth * el.clientHeight, 1));
  return Math.min(screen, Math.max(most, Math.min(screen, 1)));
}

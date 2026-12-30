// A plot on a zoomed page (a browser tab's interface scale, a Board's page). uPlot knows nothing of CSS zoom: it takes
// the pointer in the screen's pixels as its own, and draws its canvas at the screen's ratio alone. Both are put right
// here.
import type uPlot from "uplot";
import { pageZoom } from "../../theme/scale.ts";

/** How much larger than its own pixels the plot's area is on the screen: the page's zoom, and that of a canvas it
 *  stands on. A place from the pointer is divided by it. */
export function scaleOf(over: HTMLElement): number {
  const own = Number.parseFloat(over.style.width) || over.offsetWidth;
  return over.getBoundingClientRect().width / own || 1;
}

/** A mouse event as uPlot would have it with no zoom: at the same place in the plot, counted in the plot's pixels. */
export function unzoomed(over: HTMLElement, e: MouseEvent): MouseEvent {
  const k = scaleOf(over);
  if (k === 1) return e;
  const r = over.getBoundingClientRect();
  return new MouseEvent(e.type, {
    clientX: r.left + (e.clientX - r.left) / k,
    clientY: r.top + (e.clientY - r.top) / k,
    movementX: e.movementX,
    movementY: e.movementY,
    button: e.button,
    buttons: e.buttons,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
    shiftKey: e.shiftKey,
    altKey: e.altKey,
  });
}

/** A plot's canvas with the zoomed page's pixels, so its lines and names are sharp: uPlot's own size, times the zoom,
 *  and everything it draws scaled with it. */
export function sharpCanvas(): uPlot.Plugin {
  let drawn = 1;
  let watch: ResizeObserver | undefined;
  const zoomOf = (el: HTMLElement) => (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || pageZoom();
  return {
    hooks: {
      // uPlot has just set the canvas to its own size, which clears what the canvas was told before
      setSize: (u) => {
        const canvas = u.ctx.canvas;
        drawn = zoomOf(canvas);
        if (drawn === 1) return;
        canvas.width = Math.round(canvas.width * drawn);
        canvas.height = Math.round(canvas.height * drawn);
        u.ctx.setTransform(drawn, 0, 0, drawn, 0, 0);
      },
      // a new zoom may leave the plot's own size as it was: told of by the canvas's size in the screen's pixels
      ready: (u) => {
        watch = new ResizeObserver(() => {
          if (zoomOf(u.ctx.canvas) !== drawn) u.setSize({ width: u.width, height: u.height });
        });
        try {
          watch.observe(u.ctx.canvas, { box: "device-pixel-content-box" });
        } catch {
          watch.observe(u.ctx.canvas); // Safari has no such box
        }
      },
      destroy: () => watch?.disconnect(),
    },
  };
}

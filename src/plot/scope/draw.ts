// What the Scope draws on its canvas besides the traces: each lane's grid, ticks and unit (lanes have no axis of
// their own), and over the traces the cursors, the trigger's level and point, and the newest point of an xy trail.
import type uPlot from "uplot";
import { laneTicks } from "../../scope/interact.ts";
import { drawXCursors } from "../core/interact.ts";
import { tick } from "./traces.ts";
import type { ScopeChannel, ScopeMode, Trigger } from "./types.ts";

/** Each lane's grid lines and tick labels, and its unit at its top left. `bands` are the lanes' data ranges. */
export function drawLanes(
  u: uPlot,
  units: readonly string[],
  bands: readonly [number, number][],
  dim: string,
  grid: { stroke: string } | null,
  font: string,
) {
  const { ctx } = u;
  const { left, width } = u.bbox;
  const r = devicePixelRatio || 1;
  ctx.save();
  ctx.font = font.replace(/^(\d+)px/, (_, n) => `${Number(n) * r}px`);
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  units.forEach((unit, k) => {
    const band = bands[k];
    if (!band) return;
    const scale = k ? `y${k + 1}` : "y";
    for (const v of laneTicks(band[0], band[1])) {
      const y = Math.round(u.valToPos(v, scale, true)) + 0.5;
      if (grid) {
        ctx.strokeStyle = grid.stroke;
        ctx.lineWidth = r;
        ctx.setLineDash([2 * r, 4 * r]);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(left + width, y);
        ctx.stroke();
      }
      ctx.fillStyle = dim;
      ctx.fillText(tick(v), left - 6 * r, y);
    }
    if (unit) {
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(unit, left + 4 * r, u.valToPos(band[1], scale, true) + 2 * r);
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
    }
  });
  ctx.restore();
}

/** What the draw hook reads at the time it draws (a drag moves the trigger level before the setting changes). */
export type ScopeDraws = {
  cursors: [number, number] | null;
  triggered: number | null;
  trigger?: Trigger;
  mode: ScopeMode;
};

/** Cursors, the trigger level and its point, and each xy trail's newest point, over the traces. */
export function decorate(
  u: uPlot,
  ink: string,
  d: ScopeDraws,
  channels: readonly ScopeChannel[],
  scaleOf: (unit: string | undefined) => string,
) {
  const { ctx } = u;
  const { left, top, width, height } = u.bbox;
  const r = devicePixelRatio || 1;
  const screen = getComputedStyle(u.root).getPropertyValue("--surface-screen").trim() || "#050505";
  ctx.save();
  ctx.font = `${10 * r}px monospace`;
  if (d.mode === "time" && d.cursors) {
    drawXCursors(ctx, u, d.cursors, { labels: ["1", "2"], ink, screenBg: screen, r });
  }
  if (d.mode === "time" && d.trigger) {
    const signal = getComputedStyle(u.root).getPropertyValue("--trace-1").trim() || "#ff6a30";
    const src = channels.find((c) => c.id === d.trigger!.source);
    const y = u.valToPos(d.trigger.level, scaleOf(src?.unit), true);
    if (y >= top && y <= top + height) {
      ctx.strokeStyle = signal;
      ctx.setLineDash([4 * r, 4 * r]);
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(left + width, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
      ctx.fillStyle = signal;
      ctx.beginPath();
      ctx.moveTo(left + width - 14 * r, y);
      ctx.lineTo(left + width - 8 * r, y - 6 * r);
      ctx.lineTo(left + width, y - 6 * r);
      ctx.lineTo(left + width, y + 6 * r);
      ctx.lineTo(left + width - 8 * r, y + 6 * r);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = screen;
      ctx.fillText("T", left + width - 8 * r, y + 4 * r);
    }
    if (d.triggered !== null) {
      const x = u.valToPos(d.triggered, "x", true);
      ctx.fillStyle = signal;
      ctx.beginPath();
      ctx.moveTo(x - 5 * r, top);
      ctx.lineTo(x + 5 * r, top);
      ctx.lineTo(x, top + 7 * r);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (d.mode === "xy") {
    // The newest point of each trail is a dot.
    u.series.forEach((s, i) => {
      if (!i) return;
      const [xs, ys] = u.data[i] as unknown as [number[], number[]];
      if (!xs?.length) return;
      ctx.fillStyle = String(s.stroke instanceof Function ? s.stroke(u, i) : s.stroke);
      ctx.beginPath();
      ctx.arc(
        u.valToPos(xs[xs.length - 1], "x", true),
        u.valToPos(ys[ys.length - 1], s.scale ?? "y", true),
        3.5 * r,
        0,
        2 * Math.PI,
      );
      ctx.fill();
    });
  }
  ctx.restore();
}

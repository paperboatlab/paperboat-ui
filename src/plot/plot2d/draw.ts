// What Plot2D draws over uPlot's own plot, in its draw hook: the box's spines, the hover's crosshair and the dot on
// the point it snapped to, and a pinned point with its x, y (and z) label.
import type uPlot from "uplot";
import { token } from "../../theme/drawTokens.ts";
import { drawCrosshair, formatCoord, readCoord } from "../core/interact.ts";
import type { HoverReadout, PlotAxes } from "./types.ts";

/** The colours the figure draws in, from its paper. */
export type PlotInks = { frame: string; cursor: string; bg: string; dark: boolean };

/** The box: top and right unless turned off (right only with no second y axis), bottom and left when asked. */
export function drawFrame(u: uPlot, axes: PlotAxes | undefined, hasY2: boolean, ink: PlotInks, dpr: number) {
  const { left, top, width, height } = u.bbox;
  const { ctx } = u;
  ctx.save();
  ctx.strokeStyle = ink.frame;
  ctx.lineWidth = Math.max(1, dpr * 0.85);
  ctx.beginPath();
  if (axes?.topspine !== false) {
    ctx.moveTo(left, top + 0.5);
    ctx.lineTo(left + width, top + 0.5);
  }
  if (axes?.rightspine !== false && !hasY2) {
    ctx.moveTo(left + width - 0.5, top);
    ctx.lineTo(left + width - 0.5, top + height);
  }
  if (axes?.bottomspine === true) {
    ctx.moveTo(left, top + height - 0.5);
    ctx.lineTo(left + width, top + height - 0.5);
  }
  if (axes?.leftspine === true) {
    ctx.moveTo(left + 0.5, top);
    ctx.lineTo(left + 0.5, top + height);
  }
  ctx.stroke();
  ctx.restore();
}

/** The hover's crosshair, and a dot on the curve point it snapped to. */
export function drawHover(u: uPlot, hv: HoverReadout, ink: PlotInks, dpr: number) {
  const cx = hv.snapX ?? hv.dataX;
  const cy = hv.snapY ?? hv.dataY;
  drawCrosshair(u.ctx, u, cx, cy, {
    color: ink.dark ? "rgba(255,255,255,0.35)" : "rgba(38,38,38,0.35)",
    r: dpr,
  });
  if (hv.snapX !== undefined && hv.snapY !== undefined) {
    const px = u.valToPos(hv.snapX, "x", true);
    const py = u.valToPos(hv.snapY, "y", true);
    if (Number.isFinite(px) && Number.isFinite(py)) {
      const { ctx } = u;
      ctx.save();
      ctx.beginPath();
      ctx.arc(px, py, 4.5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = ink.cursor;
      ctx.fill();
      ctx.strokeStyle = ink.bg;
      ctx.lineWidth = 1.5 * dpr;
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** A pinned point: its crosshair, its dot, and a label with its coordinates that stays inside the plot. */
export function drawPin(u: uPlot, pin: HoverReadout, ink: PlotInks, dpr: number) {
  const pinX = pin.snapX ?? pin.dataX;
  const pinY = pin.snapY ?? pin.dataY;
  drawCrosshair(u.ctx, u, pinX, pinY, { color: "rgba(255, 106, 43, 0.45)", r: dpr });
  const px = u.valToPos(pinX, "x", true);
  const py = u.valToPos(pinY, "y", true);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return;
  const { ctx } = u;
  ctx.save();
  ctx.beginPath();
  ctx.arc(px, py, 5 * dpr, 0, Math.PI * 2);
  ctx.fillStyle = ink.cursor;
  ctx.fill();
  ctx.strokeStyle = ink.bg;
  ctx.lineWidth = 1.75 * dpr;
  ctx.stroke();

  const xStr = readCoord(pinX, pin.spans?.x);
  const yStr = readCoord(pinY, pin.spans?.y);
  const labelText = pin.z !== undefined ? `x=${xStr}  y=${yStr}  z=${formatCoord(pin.z)}` : `x=${xStr}  y=${yStr}`;
  ctx.font = `500 ${10 * dpr}px ${token("--font-mono", "ui-monospace, monospace")}`;
  const padX = 5 * dpr;
  const boxH = 16 * dpr;
  const boxW = ctx.measureText(labelText).width + padX * 2;
  const pLeft = u.bbox.left;
  const pTop = u.bbox.top;
  const pRight = pLeft + u.bbox.width;
  const pBottom = pTop + u.bbox.height;
  let bx = px + 8 * dpr;
  if (bx + boxW > pRight - 4 * dpr) bx = px - boxW - 8 * dpr;
  bx = Math.max(pLeft + 4 * dpr, Math.min(pRight - boxW - 4 * dpr, bx));
  let by = py - boxH - 6 * dpr;
  if (by < pTop + 4 * dpr) by = py + 8 * dpr;
  by = Math.max(pTop + 4 * dpr, Math.min(pBottom - boxH - 4 * dpr, by));
  ctx.fillStyle = ink.dark ? "rgba(24, 24, 27, 0.9)" : "rgba(255, 255, 255, 0.92)";
  ctx.strokeStyle = ink.cursor;
  ctx.lineWidth = Math.max(1, dpr);
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(bx, by, boxW, boxH, 3 * dpr);
  else ctx.rect(bx, by, boxW, boxH);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink.dark ? "#f4f4f5" : "#18181b";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(labelText, bx + padX, by + boxH / 2);
  ctx.restore();
}

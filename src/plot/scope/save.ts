// What the Scope saves: a CSV of the window or the whole run and a PNG of the screen, each a download named for the
// scope, and the cursors' values as text for the clipboard.
import type uPlot from "uplot";
import { formatCoord as fmt } from "../core/interact.ts";
import { toCsv, valueAt } from "../../scope/math.ts";
import type { Shown } from "./data.ts";
import { colourOf } from "./traces.ts";
import type { ScopeMode } from "./types.ts";

export const download = (name: string, href: string) => {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
};

/** The shown channels as CSV: in time, the window on screen unless `all`; in xy and fft, every sample. */
export function saveCsv(name: string, u: uPlot | null, mode: ScopeMode, shown: readonly Shown[], all: boolean) {
  const [a, b] =
    all || !u || mode !== "time" ? [-Infinity, Infinity] : [u.scales.x.min ?? -Infinity, u.scales.x.max ?? Infinity];
  const text = toCsv(
    shown.map(({ c }) => ({ label: c.label, unit: c.unit, t: c.buf.times, v: c.buf.values })),
    a,
    b,
  );
  download(`${name}.csv`, URL.createObjectURL(new Blob([text], { type: "text/csv" })));
}

/** The screen as a PNG, with the legend written along its top: `entry` is a channel's label, value and unit. */
export function savePng(name: string, u: uPlot, shown: readonly Shown[], entry: (s: Shown) => string) {
  const canvas = document.createElement("canvas");
  canvas.width = u.ctx.canvas.width;
  canvas.height = u.ctx.canvas.height;
  const g = canvas.getContext("2d")!;
  const css = getComputedStyle(u.root);
  g.fillStyle = css.getPropertyValue("--surface-screen").trim() || "#050505";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(u.ctx.canvas, 0, 0);
  g.font = `${11 * (devicePixelRatio || 1)}px monospace`;
  let x = 8;
  shown.forEach((s) => {
    g.fillStyle = colourOf(s.k, u.root);
    const text = entry(s);
    g.fillText(text, x, 14 * (devicePixelRatio || 1));
    x += g.measureText(text).width + 16;
  });
  download(`${name}.png`, canvas.toDataURL("image/png"));
}

/** The cursors' times, Δt and 1/Δt, and each shown channel's change between them, a line each. */
export function cursorLines([t1, t2]: [number, number], shown: readonly Shown[]): string {
  const lines = [`t1 ${fmt(t1)} s`, `t2 ${fmt(t2)} s`, `Δt ${fmt(t2 - t1)} s`, `1/Δt ${fmt(1 / (t2 - t1))} Hz`];
  for (const { c } of shown) {
    const a = valueAt(c.buf.times, c.buf.values, t1),
      b = valueAt(c.buf.times, c.buf.values, t2);
    lines.push(`Δ${c.label} ${a === null || b === null ? "–" : fmt(b - a)}${c.unit ? ` ${c.unit}` : ""}`);
  }
  return lines.join("\n");
}

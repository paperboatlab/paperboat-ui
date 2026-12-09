// A Plot2D axis's numbers: the range uPlot gets for a linear or a log scale, the ticks of a log scale, the tick
// labels, and how wide the y axis's gutter is for them.
import type uPlot from "uplot";

export const isLog = (scale?: string) => scale === "log";

export function autoRange(_u: uPlot, min: number, max: number): [number, number] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    return [min - d, max + d];
  }
  return [min, max];
}

export function logRange(_u: uPlot, min: number, max: number): [number, number] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0) return [1e-6, 1];
  if (min === max) return [min / 10, max * 10];
  return [min / 1.1, max * 1.1];
}

export const formatLogTick = (value: number) => {
  const exponent = Math.round(Math.log10(Math.abs(value)));
  return exponent === 0 ? "1" : `10^${exponent}`;
};

export function logTicks(min: number, max: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0 || min === max) return [];
  const out: number[] = [];
  for (let e = Math.ceil(Math.log10(min)); e <= Math.floor(Math.log10(max)); e++) out.push(10 ** e);
  return out;
}

export const fmtTick = (value: number) => {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs !== 0 && (abs >= 1e5 || abs < 1e-3)) {
    const exp = Math.floor(Math.log10(abs));
    const mantissa = value / 10 ** exp;
    return `${Number(mantissa.toFixed(2))}e${exp >= 0 ? "+" : ""}${exp}`;
  }
  return String(Number(value.toPrecision(6)));
};

export function tickGutterWidth(
  ticks?: readonly number[],
  labels?: readonly string[],
  lim?: readonly [number, number],
  fallback = 38,
): number {
  const samples = labels?.length
    ? labels
    : ticks?.length
      ? ticks.map(fmtTick)
      : lim
        ? [fmtTick(lim[0]), fmtTick(lim[1])]
        : [];
  if (!samples.length) return fallback;
  const maxLen = samples.reduce((m, s) => Math.max(m, s.length), 1);
  return Math.max(28, Math.min(48, Math.ceil(maxLen * 5.5) + 15));
}

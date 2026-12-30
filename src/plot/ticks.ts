// Axis ticks the way MATLAB chooses them: 1, 2 or 5 times a power of ten, about `count` of them; and their labels,
// which neighbours never share: an axis whose labels would repeat (large values, a narrow range) writes the digits that
// tell its ticks apart.
import { tickDigits } from "../scope/interact.ts";

export function niceTicks(min: number, max: number, count = 6): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) return [min];
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const raw = (hi - lo) / Math.max(1, count - 1);
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const step = (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
  const first = Math.ceil(lo / step) * step;
  const out: number[] = [];
  const keep = tickDigits(lo, hi, step);
  for (let v = first; v <= hi + step * 1e-9; v += step) {
    out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(keep)));
  }
  return out;
}

/** A compact MATLAB-like tick label, with `more` digits than usual. */
export function tickText(value: number, more = 0): string {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs !== 0 && (abs >= 1e5 || abs < 1e-3)) {
    const exp = Math.floor(Math.log10(abs));
    return `${Number((value / 10 ** exp).toPrecision(4 + more))}e${exp >= 0 ? "+" : ""}${exp}`;
  }
  return String(Number(value.toPrecision(6 + more)));
}

const local = new Map<number, Intl.NumberFormat>();
/** A label as uPlot's own axes write it (the user's locale, three decimals), with `more` decimals. */
export function localTick(value: number, more = 0): string {
  if (!Number.isFinite(value)) return "";
  let f = local.get(more);
  if (!f)
    local.set(more, (f = new Intl.NumberFormat(globalThis.navigator?.language, { maximumFractionDigits: 3 + more })));
  return f.format(value);
}

/** How a tick is written, with `more` digits than usual. */
export type TickFormat = (value: number, more: number) => string;

/** An axis's labels, one a tick, as `format` writes them, unless a tick would read as its neighbour does (or as the one
 * a step past the last would); then every tick gets the digits that tell them apart, and that say each tick itself, not
 * a rounding of it. A lone tick is said itself too. A tick that is null (a log axis's unlabelled ones) has none. */
export function tickLabels(ticks: readonly (number | null)[], format: TickFormat): string[] {
  const write = (more: number) => ticks.map((v) => (v === null ? "" : format(v, more)));
  const known = ticks.filter((v): v is number => v !== null && Number.isFinite(v));
  const n = known.length;
  const near = n > 1 ? [2 * known[0] - known[1], ...known, 2 * known[n - 1] - known[n - 2]] : known;
  const alike = (more: number) =>
    near.some((v, i) => i > 0 && v !== near[i - 1] && format(v, more) === format(near[i - 1], more));
  const said = (more: number) => known.every((v) => format(v, more) === format(v, more + 4));
  let apart = -1;
  for (let more = 0; more <= 14; more++) {
    if (apart < 0 && alike(more)) continue;
    // labels that differ as they are stay as they are
    if (more === 0 && n > 1) return write(0);
    if (apart < 0) apart = more;
    if (said(more)) return write(more);
    // a tick no few digits say (a third): as many as tell it apart
    if (more - apart >= 4) break;
  }
  return write(Math.max(0, apart));
}

/** The room (CSS px) one label of these needs along an axis when they carry more digits than usual; 0 when they don't. */
function longer(ticks: readonly number[], format: TickFormat): number {
  const labels = tickLabels(ticks, format);
  if (labels.every((s, i) => s === format(ticks[i], 0))) return 0;
  return Math.max(...labels.map((s) => s.length)) * 6.6 + 10;
}

/** niceTicks along an axis `width` px long: fewer than `count` where longer labels would run into each other. */
export function spacedTicks(min: number, max: number, count: number, width: number, format: TickFormat): number[] {
  let ticks = niceTicks(min, max, count);
  for (let n = count - 1; n >= 3 && ticks.length * longer(ticks, format) > width; n--) ticks = niceTicks(min, max, n);
  return ticks;
}

/** uPlot's least px between ticks along an axis `length` px long: `least`, more where longer labels need it. */
export function tickSpace(min: number, max: number, length: number, least: number, format: TickFormat): number {
  const need = longer(niceTicks(min, max, Math.floor(length / least) + 1), format);
  return Math.max(least, Math.min(need, length / 2));
}

/** At most `most` of an axis's ticks, none on another: every k-th, through 0 where the axis has it, k the least that
 *  leaves so few, `apart` px from each other (`at`: where a value stands along the axis, in px). */
export function fewTicks(ticks: readonly number[], at: (value: number) => number, most = 3, apart = 14): number[] {
  const zero = Math.max(0, ticks.indexOf(0));
  for (let k = 1; k <= ticks.length; k++) {
    const picked = ticks.filter((_, i) => i % k === zero % k);
    if (picked.length <= most && !picked.some((v, i) => i > 0 && Math.abs(at(v) - at(picked[i - 1])) < apart))
      return picked;
  }
  return ticks.slice(zero, zero + 1);
}

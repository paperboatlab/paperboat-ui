// The numbers behind the Board's controls and dials (InstrumentFaces.tsx: Slider, Knob, Gauge, Level): where a value
// stands on a range, the values a control can send, how they are written and which ticks a scale has.
import { formatNumber, minus, readNumber } from "../values/format.ts";
import { spacedTicks, type TickFormat, tickLabels, tickText } from "./ticks.ts";

/** A control's range: it can run down as well as up, and `step` absent or 0 is any value. */
export type DialRange = { from: number; to: number; step?: number };

/** A value as a face writes it, as a Display does: readNumber's digits (9.6 is never "10") with a true minus. */
export const dialText = (v: number) => (Number.isFinite(v) ? minus(readNumber(v)) : formatNumber(v));

/** `v` inside the range. */
export const inRange = (v: number, from: number, to: number) =>
  Math.min(Math.max(from, to), Math.max(Math.min(from, to), v));

/** Where `v` stands from `from` (0) to `to` (1), kept on the scale. */
export const fraction = (v: number, from: number, to: number) =>
  to === from ? 0 : Math.min(1, Math.max(0, (v - from) / (to - from)));

/** Where a scale's bar starts: at zero when the range goes over it, else at `from`. */
export const barStart = (from: number, to: number) => (from * to < 0 ? 0 : from);

/** The finest a control with no step of its own moves: the decimal place that tells a hundredth of its range apart. */
function grain(from: number, to: number) {
  const places = Math.ceil(-Math.log10(Math.abs(to - from) / 100) - 1e-9);
  return Number.isFinite(places) ? 10 ** -Math.min(15, Math.max(0, places)) : 1;
}

/** `v` as a control sends it: inside the range and on its step, counted from `from` (any: on a short decimal). */
export function onGrid(v: number, { from, to, step }: DialRange): number {
  const lo = Math.min(from, to),
    hi = Math.max(from, to);
  const stepped = step !== undefined && step > 0;
  if (!stepped && (v <= lo || v >= hi)) return inRange(v, lo, hi);
  const size = stepped ? step : grain(from, to),
    base = stepped ? from : 0;
  let k = Math.round((v - base) / size);
  // a range that is no whole number of steps ends on its last step, not past it
  if (stepped) k = inRange(k, Math.ceil((lo - base) / size - 1e-9), Math.floor((hi - base) / size + 1e-9));
  return inRange(Number((base + k * size).toPrecision(12)), lo, hi);
}

/** The value `n` arrows on towards `to` (a Page key is ten): a step each, or any's about a hundredth of the range. */
export function nudged(v: number, n: number, range: DialRange): number {
  const { from, to, step } = range;
  let size = step ?? 0;
  if (!(size > 0)) {
    const g = grain(from, to);
    size = g * Math.max(1, Math.round(Math.abs(to - from) / 100 / g));
  }
  return onGrid(v + (to < from ? -n : n) * size, range);
}

/** A scale's ticks: where each stands from `from` (0) to `to` (1), the long ones with their label. */
export type DialScale = { major: { at: number; label: string }[]; minor: number[] };

const format: TickFormat = (v, more) => minus(tickText(v, more));

/** About `count` ticks as the kit's plots have them (1, 2 or 5 × 10ⁿ), fewer where their labels would not fit along
 *  `width` px, no label rounded to another number; and the short ticks between them. */
export function dialScale(from: number, to: number, count: number, width: number): DialScale {
  const lo = Math.min(from, to),
    hi = Math.max(from, to);
  const ticks = spacedTicks(lo, hi, count, width, format);
  const labels = tickLabels(ticks, format);
  const major = ticks.map((v, i) => ({ at: fraction(v, from, to), label: labels[i] }));
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : hi - lo;
  const minor: number[] = [];
  if (step > 0 && Number.isFinite(step)) {
    // a fifth of a step of 1 or 5, a quarter of a step of 2
    const small = step / (Math.round(step / 10 ** Math.floor(Math.log10(step))) === 2 ? 4 : 5);
    for (let k = Math.ceil(lo / small - 1e-9); k * small <= hi + small * 1e-9; k++)
      minor.push(fraction(k * small, from, to));
  }
  return { major, minor };
}

/** A label's letter (the mono at 12 px), and the room two labels keep between them. */
const LETTER = 7.2,
  ROOM = 12;
/** How far an end's label stands out past its end of the scale at most (instrumentFaces.css keeps it on the card). */
const OVERHANG = 18;

/** A straight scale's ticks, a Slider's and a Level's: both ends named, always, and the round ticks between them where
 *  there is room. One too close to an end gives way. */
export function endedScale(from: number, to: number, count: number, width: number): DialScale {
  const { major, minor } = dialScale(from, to, count, width);
  const ends = [
    { at: 0, label: dialText(from) },
    { at: 1, label: dialText(to) },
  ];
  // how far into the scale each end's label reaches: half of it, or more where it was kept on the card
  const [first, last] = ends.map(({ label }) => label.length * LETTER).map((w) => Math.max(w / 2, w - OVERHANG));
  const between = major.filter(({ at, label }) => {
    const half = (label.length * LETTER) / 2;
    return at * width - half - first >= ROOM && (1 - at) * width - half - last >= ROOM;
  });
  return {
    major: [ends[0], ...between, ends[1]],
    // a short tick right beside an end would draw it thick
    minor: minor.filter((t) => t * width >= 4 && (1 - t) * width >= 4),
  };
}

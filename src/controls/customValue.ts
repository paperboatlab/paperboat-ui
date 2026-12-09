// A Select's own value (`custom`): a number typed in its popup, kept between limits, stepped by ↑ ↓ (Shift: further).

export type CustomValue = {
  /** The menu item that opens the field ("Custom…"). */
  label?: string;
  min: number;
  max: number;
  /** ↑ ↓; Shift steps `bigStep` (10 steps unless given). */
  step: number;
  bigStep?: number;
  /** After the number, in the well and the menu ("×"). */
  unit?: string;
};

const clamp = (v: number, c: CustomValue) => Math.min(c.max, Math.max(c.min, v));
/** Kept to the step's decimals and one more: 0.1 steps give 7.25, never 7.250000001. */
const round = (v: number, c: CustomValue) => {
  const d = Math.min(10, (String(c.step).split(".")[1]?.length ?? 0) + 1);
  return Number(v.toFixed(d));
};

/** What was typed ("7.5", "7.5x", "7,5 ×"), between the limits; undefined when it is no number. */
export function parseCustom(text: string, c: CustomValue): number | undefined {
  const t = text
    .trim()
    .replace(",", ".")
    .replace(/\s*[x×]$/i, "")
    .replace(c.unit ?? "\0", "")
    .trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return undefined;
  return round(clamp(Number(t), c), c);
}

/** One step up (1) or down (-1) from `v`, further with Shift, kept between the limits. */
export function stepCustom(v: number, direction: 1 | -1, big: boolean, c: CustomValue): number {
  return round(clamp(v + direction * (big ? (c.bigStep ?? c.step * 10) : c.step), c), c);
}

/** The value as the well shows it: 7.5×. */
export const customText = (v: number, c: CustomValue) => `${v}${c.unit ?? ""}`;

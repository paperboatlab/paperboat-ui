// Display units (Results format, "Units"): a signal written in one unit shown in another (rad/s as rpm), by the
// signal's `display_unit`, a view's `display_units`, or the user's choice in the legend. Only conversions that are a
// scale and an offset, each to and from an SI or Modelica unit; a unit with no conversion shows as written.

/** `shown = written × scale + offset`. */
export type Conversion = { scale: number; offset: number };

const TURN = 2 * Math.PI;

/** Each unit's other spellings, as `[unit, scale, offset]` from it. */
const TABLE: Record<string, [string, number, number][]> = {
  "rad/s": [
    ["rpm", 60 / TURN, 0],
    ["deg/s", 360 / TURN, 0],
    ["Hz", 1 / TURN, 0],
  ],
  rad: [["deg", 360 / TURN, 0]],
  "m/s": [["km/h", 3.6, 0]],
  m: [
    ["mm", 1000, 0],
    ["km", 0.001, 0],
  ],
  s: [
    ["ms", 1000, 0],
    ["min", 1 / 60, 0],
    ["h", 1 / 3600, 0],
  ],
  K: [["degC", 1, -273.15]],
  Pa: [
    ["kPa", 0.001, 0],
    ["bar", 1e-5, 0],
  ],
  W: [["kW", 0.001, 0]],
  J: [
    ["kJ", 0.001, 0],
    ["Wh", 1 / 3600, 0],
  ],
  A: [["mA", 1000, 0]],
  V: [
    ["mV", 1000, 0],
    ["kV", 0.001, 0],
  ],
  N: [["kN", 0.001, 0]],
  "N.m": [["kN.m", 0.001, 0]],
  kg: [["g", 1000, 0]],
  "1": [["%", 100, 0]],
};

/** The units Paperboat knows by name: those the table converts from or to (a CSV header's unit, `csvHeader`). */
export const KNOWN_UNITS: ReadonlySet<string> = new Set(
  Object.entries(TABLE).flatMap(([unit, row]) => [unit, ...row.map(([other]) => other)]),
);

const SAME: Conversion = { scale: 1, offset: 0 };

/** The conversion from `unit` to `to`; the identity for the same unit, null when there is none. */
export function conversion(unit: string, to: string | undefined): Conversion | null {
  if (!to || to === unit) return SAME;
  const row = TABLE[unit]?.find(([u]) => u === to);
  return row ? { scale: row[1], offset: row[2] } : null;
}

/** The units a signal in `unit` can be shown in: its own first. */
export const displayChoices = (unit: string): string[] => [unit, ...(TABLE[unit]?.map(([u]) => u) ?? [])];

/** The unit a signal is shown in: the asked one when it converts, else its own. */
export const shownUnit = (unit: string, asked: string | undefined) =>
  conversion(unit, asked) ? (asked ?? unit) : unit;

/** A value in the shown unit. */
export const convert = (x: number, c: Conversion) => x * c.scale + c.offset;

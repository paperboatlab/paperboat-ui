// What the Scope writes on its screen: the legend along the top (a channel's line, label, value and unit, a button
// that hides and shows it; in xy, the x channel first), and with the cursors on, their times and each channel's change.
import type { Shown } from "./data.ts";
import { formatCoord as fmt, readCoord } from "../core/interact.ts";
import { valueAt } from "../../scope/math.ts";
import { dashOf, lastOf } from "./traces.ts";
import type { ScopeChannel, ScopeMode } from "./types.ts";

/** Channel k's line, as its trace is drawn. */
function TraceLine({ k, width }: { k: number; width: number }) {
  return (
    <svg width={width} height="6" aria-hidden>
      <line
        x1="0"
        y1="3"
        x2={width}
        y2="3"
        style={{ stroke: `var(--trace-${(k % 8) + 1})` }}
        strokeWidth="1.6"
        strokeDasharray={dashOf(k).join(" ") || undefined}
      />
    </svg>
  );
}

export type ScopeLegendProps = {
  mode: ScopeMode;
  channels: readonly ScopeChannel[];
  shown: readonly Shown[];
  hidden: ReadonlySet<string>;
  /** The legend's value for a channel: the newest, the value at cursor 2, or its FFT peak. */
  value: (c: ScopeChannel) => string;
  unit: (c: ScopeChannel) => string | undefined;
  /** The hidden list with a channel hidden or shown again. */
  onHidden: (hidden: string[]) => void;
};

export function ScopeLegend({ mode, channels, shown, hidden, value, unit, onHidden }: ScopeLegendProps) {
  return (
    <div className="scope-legend" role="list">
      {(mode === "xy" ? shown.slice(0, 1) : []).map(({ c }) => (
        <span key={`x-${c.id}`} className="scope-entry" role="listitem">
          x {c.label} <b>{fmt(lastOf(c.buf))}</b>
          {c.unit && <i>{c.unit}</i>}
        </span>
      ))}
      {channels.map((c, k) =>
        mode === "xy" && shown[0]?.c === c ? null : (
          <button
            key={c.id}
            className={`scope-entry${hidden.has(c.id) ? " off" : ""}`}
            role="listitem"
            title={hidden.has(c.id) ? `Show ${c.label}` : `Hide ${c.label}`}
            onClick={() => onHidden(hidden.has(c.id) ? [...hidden].filter((h) => h !== c.id) : [...hidden, c.id])}
          >
            <TraceLine k={k} width={16} />
            {mode === "xy" && "y "}
            {c.label} <b>{value(c)}</b>
            {unit(c) && <i>{unit(c)}</i>}
          </button>
        ),
      )}
    </div>
  );
}

/** The cursors' times, Δt and 1/Δt, and each shown channel's change from cursor 1 to 2. */
export function ScopeCursorReadout({
  cursors,
  shown,
  span,
}: {
  cursors: [number, number];
  shown: readonly Shown[];
  /** The time the screen shows, end to end: the cursors' digits. */
  span?: number;
}) {
  return (
    <div className="scope-readout">
      <span>1 {readCoord(cursors[0], span)} s</span>
      <span>2 {readCoord(cursors[1], span)} s</span>
      <span>Δt {fmt(cursors[1] - cursors[0])} s</span>
      <span>1/Δt {fmt(1 / (cursors[1] - cursors[0]))} Hz</span>
      {shown.map(({ c, k }) => {
        const a = valueAt(c.buf.times, c.buf.values, cursors[0]),
          b = valueAt(c.buf.times, c.buf.values, cursors[1]);
        return (
          <span key={c.id}>
            <TraceLine k={k} width={12} /> Δ{c.label}{" "}
            {a === null || b === null ? "–" : `${b - a >= 0 ? "+" : ""}${fmt(b - a)}`}
            {c.unit ? ` ${c.unit}` : ""}
          </span>
        );
      })}
    </div>
  );
}

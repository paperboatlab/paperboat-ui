// What the Scope writes on its screen: with the cursors on, their times and each channel's change; on a small tile the
// names along the top, one line (NamesLine.tsx): a channel's line, name, value and unit, text only, its keys in More.
import { useRef } from "react";
import { NamesLine } from "../NamesLine.tsx";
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
};

/** The room a value has from the start, in digits' widths: "-0.250". */
const ROOM = 6;

export function ScopeLegend({ mode, channels, shown, hidden, value, unit }: ScopeLegendProps) {
  // A value keeps the widest room it has taken, so the line stands still and is not measured again for each new one.
  const rooms = useRef(new Map<string, number>());
  const room = (id: string, text: string) => {
    const most = Math.max(rooms.current.get(id) ?? ROOM, text.length);
    rooms.current.set(id, most);
    return most;
  };
  const xy = mode === "xy" ? shown[0]?.c : undefined; // x–y's x: first, and without a line
  const entries = [
    ...(xy
      ? [{ id: `x-${xy.id}`, k: undefined, name: `x ${xy.label}`, value: fmt(lastOf(xy.buf)), unit: xy.unit }]
      : []),
    ...channels.flatMap((c, k) =>
      c === xy ? [] : [{ id: c.id, k, name: `${mode === "xy" ? "y " : ""}${c.label}`, value: value(c), unit: unit(c) }],
    ),
  ].map((e) => ({ ...e, room: room(e.id, e.value) }));
  return (
    <NamesLine
      className="scope-legend"
      role="list"
      names={entries.map((e) => e.name)}
      look={JSON.stringify(entries.map((e) => [e.unit, e.room]))}
    >
      {entries.map((e) => (
        <span key={e.id} className={`scope-entry pb-name${hidden.has(e.id) ? " off" : ""}`} role="listitem">
          {e.k !== undefined && <TraceLine k={e.k} width={12} />}
          <span className="pb-name-text">{e.name}</span>
          <span className="scope-value">
            <b className="pb-name-extra" style={{ minWidth: `${e.room}ch` }}>
              {e.value}
            </b>
            {e.unit && <i className="pb-name-extra">{e.unit}</i>}
          </span>
        </span>
      ))}
    </NamesLine>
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

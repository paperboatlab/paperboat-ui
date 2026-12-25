// The Board's instruments as faces in the kit's Instrument frame (ui-example §14): graph, display, lamp, switch,
// choice, speaker, image. Each takes plain values; the host (Simplicial's toolkits) reads its block's params and the run
// and hands them in, so any app's dashboard draws the same instruments. The Scope is the one to study (scope/).
// Sizes follow the host's cell: an ancestor with `size-large` / `size-xlarge` grows the readouts. Styles: instrumentFaces.css.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Switch } from "../controls/controls.tsx";
import { minus } from "../values/format.ts";
import { Instrument } from "./Instrument.tsx";
import { type Grid, GRID_BY_SIZE, graphValue, isPicture, readout, smallGrid } from "./readout.ts";
import type { ScopeChannel } from "./scope/types.ts";

const W = 300,
  H = 100;

/** Whether a channel's samples are all one place, so no line shows them. */
const isAlone = ({ times, values }: ScopeChannel["buf"]) => {
  for (let i = 1; i < times.length; i++) if (times[i] !== times[0] || values[i] !== values[0]) return false;
  return times.length > 0;
};

export type GraphInstrumentProps = {
  name: string;
  /** What is wired in ("plant.θ"). */
  detail?: string;
  /** One trace per channel; x is the sample's time (or index, or a point's x). */
  channels: readonly ScopeChannel[];
  /** The unit of a single channel without its own. */
  unit?: string;
  idle?: boolean;
};

/** A Graph: the glance. Traces to the screen's edges with no axes, the latest value at the caption's end. */
export function GraphInstrument({ name, detail, channels, unit, idle }: GraphInstrumentProps) {
  let tMin = Infinity,
    tMax = -Infinity,
    vMin = Infinity,
    vMax = -Infinity;
  for (const c of channels)
    for (let i = 0; i < c.buf.times.length; i++) {
      tMin = Math.min(tMin, c.buf.times[i]);
      tMax = Math.max(tMax, c.buf.times[i]);
      vMin = Math.min(vMin, c.buf.values[i]);
      vMax = Math.max(vMax, c.buf.values[i]);
    }
  const span = vMax - vMin || 1,
    width = tMax - tMin || 1;
  // one time, or one value at it, is in the middle of the screen
  const x = (t: number) => (tMax === tMin ? W / 2 : ((t - tMin) / width) * W);
  const y = (v: number) => (tMax === tMin && vMax === vMin ? H / 2 : H - 6 - ((v - vMin) / span) * (H - 12));
  const points = ({ buf }: ScopeChannel) => {
    const alone = isAlone(buf);
    let out = "";
    for (let i = 0; i < buf.times.length; i++) {
      // a dot at the screen's side would be cut in half
      const at = alone ? Math.min(W - 6, Math.max(6, x(buf.times[i]))) : x(buf.times[i]);
      out += `${at.toFixed(1)},${y(buf.values[i]).toFixed(1)} `;
    }
    // a point alone (one sample) has no line: named twice, a line of no length, which its round caps draw as a dot
    return alone ? out + out : out;
  };
  return (
    <Instrument name={name} detail={detail} value={graphValue(channels, idle, unit)} idle={idle} className="graph">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {channels.map((c, i) => (
          <polyline
            key={c.id}
            className={`trace trace-${i % 8}${isAlone(c.buf) ? " lone" : ""}`}
            points={points(c)}
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
    </Instrument>
  );
}

export type DisplayInstrumentProps = {
  name: string;
  detail?: string;
  /** The latest value: a number, a vector, or the host's matrix / point-list text. */
  latest: unknown;
  /** A vector's components with their labels ("x: 1.0000 m, v: 2.0000 m/s"), when it has them. */
  vector?: string;
  unit?: string;
  idle?: boolean;
  /** The host's cell size: a bigger card lists more of a vector and shows more of a matrix's rows. */
  size?: string;
};

/** A matrix's rows, up to `n` each way, with ⋯ and ⋮ where it goes on; at `size` px, else the style's. */
function MatrixRows({ grid, n, label, size }: { grid: Grid; n: number; label: string; size?: number }) {
  const rows = grid.rows.slice(0, n);
  const cutColumns = grid.moreColumns || grid.rows.some((r) => r.length > n);
  const cutRows = grid.moreRows || grid.rows.length > n;
  return (
    <table
      className={size ? "matrix-grid small" : "matrix-grid"}
      style={size ? { fontSize: size } : undefined}
      aria-label={label}
    >
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.slice(0, n).map((v, j) => (
              <td key={j}>{v}</td>
            ))}
            {cutColumns && <td className="more">⋯</td>}
          </tr>
        ))}
        {cutRows && (
          <tr>
            {rows[0].slice(0, n).map((_, j) => (
              <td key={j} className="more">
                ⋮
              </td>
            ))}
            {cutColumns && <td className="more">⋱</td>}
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** A matrix on a card of one row: its rows where the whole of it fits, else its first values on a line. */
function SmallMatrix({ grid, values, label }: { grid: Grid; values: string; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const size = smallGrid(grid, width);
  return (
    <div ref={box} className="matrix-room">
      {size ? (
        <MatrixRows grid={grid} n={GRID_BY_SIZE.large} label={label} size={size} />
      ) : (
        <output className="list">{values}</output>
      )}
    </div>
  );
}

/** A Display: the latest value, large, with its unit, a rounded one in full on hover; a vector or matrix reads out more as its card grows. */
export function DisplayInstrument({ name, detail, latest, vector, unit, idle, size }: DisplayInstrumentProps) {
  const { dims, type, values, exact, grid } = readout(latest, vector, size);
  const n = GRID_BY_SIZE[size ?? ""];
  return (
    <Instrument
      name={name}
      detail={detail ?? "display"}
      value={dims ? `${dims} ${type}` : undefined}
      idle={idle}
      className="display"
    >
      {type === "scalar" || idle ? (
        <span className="rd">
          <output title={exact && minus(exact)}>{minus(values)}</output>
          {unit && <small>{unit}</small>}
        </span>
      ) : grid && n ? (
        <MatrixRows grid={grid} n={n} label={`${name}: ${dims} matrix, top-left corner`} />
      ) : grid ? (
        <SmallMatrix grid={grid} values={values} label={`${name}: ${dims} matrix`} />
      ) : (
        <output className="list">{values}</output>
      )}
    </Instrument>
  );
}

export type ImageInstrumentProps = {
  name: string;
  /** What is wired in; default "image". */
  detail?: string;
  /** The latest frame: an image's data URL (`isPicture`). Anything else shows "no image", never as text. */
  src: unknown;
  idle?: boolean;
  /** Idle, the line in the frame (the Instrument's `hint`). */
  hint?: string;
};

/** An Image: the latest picture, fitted to the screen without cropping (a camera's frame, a mask, a result). */
export function ImageInstrument({ name, detail, src, idle, hint }: ImageInstrumentProps) {
  return (
    <Instrument name={name} detail={detail ?? "image"} idle={idle} hint={hint} className="image">
      {idle ? null : isPicture(src) ? <img src={src} alt={name} draggable={false} /> : <output>no image</output>}
    </Instrument>
  );
}

export type LampInstrumentProps = {
  name: string;
  /** Its condition ("> 10 · latch"). */
  detail?: string;
  on: boolean;
  /** The state in words, never colour alone: on/off, armed/tripped; "–" idle. */
  word: string;
  idle?: boolean;
  /** Lit in the accent, or red for a trip that means danger. */
  tone?: "accent" | "danger";
  title?: string;
};

/** A Lamp: a disc lit in the accent (or red) with its state in words beside it. */
export function LampInstrument({ name, detail, on, word, idle, tone = "accent", title }: LampInstrumentProps) {
  return (
    <Instrument name={name} detail={detail} idle={idle} className={`lamp-instrument${on ? " on" : ""} tone-${tone}`}>
      <span className="lamp">
        <i aria-hidden="true" />
        <output aria-label={`${name}: ${idle ? "no reading yet" : word}`} title={title}>
          {word}
        </output>
      </span>
    </Instrument>
  );
}

export type SwitchInstrumentProps = {
  name: string;
  /** What the host last latched. */
  on: boolean;
  /** Inert (and idle) while false: it flips only during a run. */
  live: boolean;
  /** A hold key instead of the switch: on while held. */
  momentary?: boolean;
  /** A press (true) or release (false); a flip is a press then a release. */
  onInput: (down: boolean) => void;
};

/** A Switch: the kit's switch (or a hold key) the user flips during a run; it shows only what the host latched. */
export function SwitchInstrument({ name, on, live, momentary, onInput }: SwitchInstrumentProps) {
  const held = useRef(false);
  const flip = () => {
    if (live) {
      onInput(true);
      onInput(false);
    }
  };
  const release = () => {
    if (held.current) {
      held.current = false;
      onInput(false);
    }
  };
  return (
    <Instrument
      name={name}
      detail={momentary ? "hold" : "switch"}
      value={on ? "on (1)" : "off (0)"}
      idle={!live}
      className="switch-instrument"
    >
      <span className="switch-face" inert={!live} title={live ? undefined : "Flips during a run"}>
        {momentary ? (
          <button
            type="button"
            className={`hold${on ? " on" : ""}`}
            title="Hold to switch on"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (!live) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              held.current = true;
              onInput(true);
            }}
            onPointerUp={release}
            onPointerCancel={release}
          >
            hold
          </button>
        ) : (
          <>
            <Switch label={`${name}: ${on ? "on" : "off"}`} checked={on} onChange={flip} />
            <b>{on ? "on" : "off"}</b>
          </>
        )}
      </span>
    </Instrument>
  );
}

export type ChoiceInstrumentProps = {
  name: string;
  options: readonly string[];
  /** The option the host last latched. */
  index: number;
  live: boolean;
  onChoose: (index: number) => void;
};

/** A pick-one control: one key per option, the chosen one tinted; inert while not live. */
export function ChoiceInstrument({ name, options, index, live, onChoose }: ChoiceInstrumentProps) {
  return (
    <Instrument
      name={name}
      detail="choice"
      value={options[Math.max(0, Math.min(index, options.length - 1))] ?? "–"}
      idle={!live}
      className="choice-instrument"
    >
      <span className="choice-options" role="radiogroup" aria-label={name} inert={!live}>
        {options.map((o, i) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={i === index}
            onClick={(e) => {
              e.stopPropagation();
              if (live) onChoose(i);
            }}
          >
            {o}
          </button>
        ))}
      </span>
    </Instrument>
  );
}

export type SpeakerInstrumentProps = {
  name: string;
  /** One step's PCM samples, −1…1 before the volume; each new array is queued after the last. */
  samples: unknown;
  live: boolean;
  /** Samples per second; default 44100. */
  rate?: number;
  /** 0…1; default 0.8. */
  volume?: number;
};

/**
 * Plays PCM through Web Audio, queuing each array back to back. Browsers start an AudioContext suspended, so
 * the screen shows a Sound on key until it is pressed.
 */
export function SpeakerInstrument({ name, samples, live, rate = 44100, volume = 0.8 }: SpeakerInstrumentProps) {
  const context = useRef<AudioContext | null>(null);
  const nextTime = useRef(0);
  const [enabled, setEnabled] = useState(false);
  useEffect(
    () => () => {
      void context.current?.close();
      context.current = null;
    },
    [],
  );
  const enable = async () => {
    context.current ??= new AudioContext({ sampleRate: rate });
    await context.current.resume();
    setEnabled(context.current.state === "running");
  };
  useEffect(() => {
    const ctx = context.current;
    if (!ctx || ctx.state !== "running" || !live || !Array.isArray(samples) || samples.length === 0) return;
    const buffer = ctx.createBuffer(1, samples.length, rate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const value = Number(samples[i]);
      channel[i] = Number.isFinite(value) ? Math.max(-1, Math.min(1, value * volume)) : 0;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const now = ctx.currentTime;
    if (nextTime.current < now || nextTime.current > now + 0.5) nextTime.current = now + 0.03;
    source.start(nextTime.current);
    nextTime.current += buffer.duration;
  }, [samples, live, rate, volume]);
  return (
    <Instrument
      name={name}
      detail="speaker"
      value={Array.isArray(samples) ? `${samples.length} samples` : "waiting"}
      idle={!live}
      className="speaker-instrument"
    >
      <span className="speaker-face">
        <button type="button" aria-pressed={enabled} onClick={enable}>
          {enabled ? "Sound on" : "Sound off: press for sound"}
        </button>
        <span className={`speaker-bars${enabled && live ? " on" : ""}`} aria-hidden="true">
          {Array.from({ length: 18 }, (_, i) => (
            <i key={i} style={{ height: `${30 + ((i * 7) % 10) * 7}%` }} />
          ))}
        </span>
      </span>
    </Instrument>
  );
}

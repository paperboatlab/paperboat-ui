// The Board's instruments as faces in the kit's Instrument frame (ui-example §14): graph, display, lamp, switch,
// choice, speaker, image, slider, knob, gauge, level. Each takes plain values; the host (Simplicial's toolkits) reads its block's params and the run
// and hands them in, so any app's dashboard draws the same instruments. The Scope is the one to study (scope/).
// Sizes follow the host's cell: an ancestor with `size-large` / `size-xlarge` grows the readouts. Styles: instrumentFaces.css.
import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Switch } from "../controls/controls.tsx";
import { minus } from "../values/format.ts";
import {
  barStart,
  type DialScale,
  dialScale,
  dialText,
  endedScale,
  fraction,
  inRange,
  nudged,
  onGrid,
} from "./dial.ts";
import { Instrument } from "./Instrument.tsx";
import { runs } from "./gaps.ts";
import { type Grid, GRID_BY_SIZE, graphValue, isPicture, readout, smallGrid } from "./readout.ts";
import type { ScopeChannel } from "./scope/types.ts";

const W = 300,
  H = 100;

/** A channel's runs of samples between its gaps (a NaN or ±Inf), and whether each is all one place, so no line shows
 * it: the only sample, or one between two gaps. */
const stretches = ({ times, values }: ScopeChannel["buf"]) =>
  runs(times.length, (i) => Number.isFinite(times[i]) && Number.isFinite(values[i])).map(([from, to]) => {
    let lone = true;
    for (let i = from + 1; i < to; i++) lone &&= times[i] === times[from] && values[i] === values[from];
    return { from, to, lone };
  });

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
  const drawn = channels.map((c) => stretches(c.buf));
  channels.forEach((c, k) => {
    for (const { from, to } of drawn[k])
      for (let i = from; i < to; i++) {
        tMin = Math.min(tMin, c.buf.times[i]);
        tMax = Math.max(tMax, c.buf.times[i]);
        vMin = Math.min(vMin, c.buf.values[i]);
        vMax = Math.max(vMax, c.buf.values[i]);
      }
  });
  const span = vMax - vMin || 1,
    width = tMax - tMin || 1;
  // one time, or one value at it, is in the middle of the screen
  const x = (t: number) => (tMax === tMin ? W / 2 : ((t - tMin) / width) * W);
  const y = (v: number) => (tMax === tMin && vMax === vMin ? H / 2 : H - 6 - ((v - vMin) / span) * (H - 12));
  const points = ({ buf }: ScopeChannel, { from, to, lone }: { from: number; to: number; lone: boolean }) => {
    let out = "";
    for (let i = from; i < to; i++) {
      // a dot at the screen's side would be cut in half
      const at = lone ? Math.min(W - 6, Math.max(6, x(buf.times[i]))) : x(buf.times[i]);
      out += `${at.toFixed(1)},${y(buf.values[i]).toFixed(1)} `;
    }
    // a point alone has no line: named twice, a line of no length, which its round caps draw as a dot
    return lone ? out + out : out;
  };
  return (
    <Instrument name={name} detail={detail} value={graphValue(channels, idle, unit)} idle={idle} className="graph">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {channels.map((c, i) =>
          drawn[i].map((run) => (
            <polyline
              key={`${c.id}-${run.from}`}
              className={`trace trace-${i % 8}${run.lone ? " lone" : ""}`}
              points={points(c, run)}
              fill="none"
              vectorEffect="non-scaling-stroke"
            />
          )),
        )}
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

/** An element's width in px, kept as it changes. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A matrix on a card of one row: its rows where the whole of it fits, else its first values on a line. */
function SmallMatrix({ grid, values, label }: { grid: Grid; values: string; label: string }) {
  const [box, width] = useWidth();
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

export type SliderInstrumentProps = {
  name: string;
  /** Default "slider" (a Knob's "knob"). */
  detail?: string;
  /** What the host last latched; before a run, the start value. The control shows it, but for what a person has just
   *  set and the host hasn't said yet. */
  value: number;
  from: number;
  to: number;
  /** Between two values it sends, counted from `from`; absent or 0: any. */
  step?: number;
  /** Where a double-click goes: the start value. */
  initial: number;
  unit?: string;
  /** Inert (and idle) while false: it moves only during a run. */
  live: boolean;
  /** Hears it at each move, while it is dragged. */
  onChange: (value: number) => void;
};

export type KnobInstrumentProps = SliderInstrumentProps;

const withUnit = (v: number, unit?: string) => `${dialText(v)}${unit ? ` ${unit}` : ""}`;

/** An arrow moves one, a Page key ten. */
const KEY_MOVES: Record<string, number> = {
  ArrowUp: 1,
  ArrowRight: 1,
  ArrowDown: -1,
  ArrowLeft: -1,
  PageUp: 10,
  PageDown: -10,
};

/** How long (ms) a control let go goes on showing what was set, where the host doesn't say that value: the run holds
 *  another, or someone else has set it since. */
const ANSWER_MS = 2000;

/** What a Slider and a Knob share: a slider to read out, its keys, the wheel once it is picked, a double-click, and a
 *  drag that the Board's card does not take. */
function useControl({ name, value: said, from, to, step, initial, unit, live, onChange }: SliderInstrumentProps) {
  const ref = useRef<HTMLDivElement>(null);
  const range = { from, to, step };
  // A run answers late, with values older than what has been set since. So what a person sets is shown, and stepped
  // from, until the host says it: not while a key or the pointer has the control, and not for ever.
  const [set, setSet] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
  const value = live ? (set ?? said) : said;
  useEffect(() => {
    // after the run nothing is held: the key or the pointer that had it may never say it let go
    if (!live) setHeld(false);
    if (set === null) return;
    const there = Math.abs(said - set) <= (step || Math.abs(to - from) / 1000) / 2;
    if (!live || (!held && there)) return setSet(null);
    if (held) return;
    const late = setTimeout(() => setSet(null), ANSWER_MS);
    return () => clearTimeout(late);
  }, [set, held, said, live, from, to, step]);
  // what a move counts from, at once: two presses before a render count twice
  const now = useRef(value);
  useLayoutEffect(() => {
    now.current = value;
  }, [value]);
  const send = (next: number) => {
    if (!live || next === now.current) return;
    now.current = next;
    setSet(next);
    onChange(next);
  };
  const letGo = () => setHeld(false);
  const move = (n: number) => send(nudged(now.current, n, range));
  const wheel = useRef(move);
  wheel.current = move;
  // by hand, not React's onWheel: that one is passive, and the page would scroll with it
  useEffect(() => {
    const el = ref.current;
    if (!el || !live) return;
    const onWheel = (e: WheelEvent) => {
      if (el.ownerDocument.activeElement !== el || e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      wheel.current(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [live]);
  return {
    value,
    now,
    send,
    range,
    /** Takes a press: false when it is not one to drag with. */
    grab(e: PointerEvent<HTMLDivElement>) {
      if (!live || e.button !== 0) return false;
      e.stopPropagation();
      e.currentTarget.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
      setHeld(true);
      return true;
    },
    attrs: {
      ref,
      className: "dial-control",
      role: "slider",
      tabIndex: 0,
      inert: !live,
      "aria-label": name,
      "aria-valuemin": Math.min(from, to),
      "aria-valuemax": Math.max(from, to),
      "aria-valuenow": inRange(value, from, to),
      "aria-valuetext": withUnit(value, unit),
      onKeyDown(e: KeyboardEvent) {
        const n = KEY_MOVES[e.key];
        if (!live || e.altKey || e.ctrlKey || e.metaKey || (!n && e.key !== "Home" && e.key !== "End")) return;
        e.preventDefault();
        e.stopPropagation();
        setHeld(true);
        if (n) move(n);
        else send(onGrid(e.key === "Home" ? from : to, range));
      },
      onKeyUp: letGo,
      onBlur: letGo,
      onLostPointerCapture: letGo,
      onDoubleClick: () => send(inRange(initial, from, to)),
      onClick: (e: { stopPropagation: () => void }) => e.stopPropagation(),
      // not the drag of the Board's card, nor a selection of text
      onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
    },
  };
}

/** A straight scale's numbers; the two at its ends stay on the card. */
function Labels({ major }: { major: DialScale["major"] }) {
  return major.map(({ at, label }) => (
    <span
      key={at}
      className={`dial-label${at === 0 ? " first" : at === 1 ? " last" : ""}`}
      style={{ left: `${at * 100}%` }}
    >
      {label}
    </span>
  ));
}

/** A Slider: one number on a straight scale, set during a run by a drag, the keys or the wheel. */
export function SliderInstrument(props: SliderInstrumentProps) {
  const { name, detail = "slider", from, to, unit, live } = props;
  const { attrs, grab, send, range, value } = useControl(props);
  const [track, width] = useWidth();
  const scale = endedScale(from, to, width < 150 ? 3 : width < 420 ? 5 : 9, width);
  const at = fraction(value, from, to),
    start = fraction(barStart(from, to), from, to);
  const follow = (e: PointerEvent) => {
    const r = track.current?.getBoundingClientRect();
    if (r?.width) send(onGrid(from + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (to - from), range));
  };
  return (
    <Instrument name={name} detail={detail} value={withUnit(value, unit)} idle={!live} className="slider-instrument">
      <div className="dial-face" title={live ? undefined : "Moves during a run"}>
        <div
          {...attrs}
          onPointerDown={(e) => grab(e) && follow(e)}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && follow(e)}
        >
          <div ref={track} className="dial-track" aria-hidden="true">
            <i
              className="dial-bar"
              style={{ left: `${Math.min(at, start) * 100}%`, width: `${Math.abs(at - start) * 100}%` }}
            />
            {scale.minor.map((t) => (
              <i key={t} className="dial-tick" style={{ left: `${t * 100}%` }} />
            ))}
            <Labels major={scale.major} />
            {scale.major.map((m) => (
              <i key={m.at} className="dial-tick major" style={{ left: `${m.at * 100}%` }} />
            ))}
            <i className="dial-thumb" style={{ left: `${at * 100}%` }} />
          </div>
        </div>
      </div>
    </Instrument>
  );
}

/** A point `r` from the dial's middle, `deg` clockwise from the top. */
const polar = (r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)];
};

/** The arc of radius `r` from `a` to `b` degrees, clockwise. */
const arc = (r: number, a: number, b: number) =>
  `M${polar(r, a).join(" ")}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${polar(r, b).join(" ")}`;

/** A line along the angle `deg`, from radius `a` to `b`. */
function Spoke({ deg, a, b, className }: { deg: number; a: number; b: number; className: string }) {
  const [x1, y1] = polar(a, deg),
    [x2, y2] = polar(b, deg);
  return <line className={className} x1={x1} y1={y1} x2={x2} y2={y2} />;
}

/** A Knob: the Slider as a turning knob, in the smallest card. Dragged up or right it turns up. */
export function KnobInstrument(props: KnobInstrumentProps) {
  const { name, detail = "knob", from, to, unit, live } = props;
  const { attrs, grab, send, range, now, value } = useControl(props);
  // where the pointer was, and the value before it was put on a step
  const drag = useRef({ x: 0, y: 0, raw: 0 });
  const angle = (v: number) => -135 + 270 * fraction(v, from, to);
  const at = angle(value),
    start = angle(barStart(from, to));
  return (
    <Instrument name={name} detail={detail} value={withUnit(value, unit)} idle={!live} className="knob-instrument">
      <div className="dial-face" title={live ? undefined : "Turns during a run"}>
        <div
          {...attrs}
          onPointerDown={(e) => {
            if (grab(e)) drag.current = { x: e.clientX, y: e.clientY, raw: inRange(now.current, from, to) };
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const d = drag.current;
            // 160 px up or across is the whole range
            const raw = inRange(d.raw + ((d.y - e.clientY + e.clientX - d.x) / 160) * (to - from), from, to);
            drag.current = { x: e.clientX, y: e.clientY, raw };
            send(onGrid(raw, range));
          }}
        >
          <svg viewBox="-50 -46 100 92" aria-hidden="true">
            <path className="dial-rail" d={arc(33, -135, 135)} />
            {Math.abs(at - start) > 0.5 && (
              <path className="dial-fill" d={arc(33, Math.min(at, start), Math.max(at, start))} />
            )}
            <circle className="dial-cap" r={24} />
            <Spoke className="dial-pointer" deg={at} a={9} b={20} />
            <text x={-28} y={35} textAnchor="end">
              {dialText(from)}
            </text>
            <text x={28} y={35} textAnchor="start">
              {dialText(to)}
            </text>
          </svg>
        </div>
      </div>
    </Instrument>
  );
}

export type GaugeInstrumentProps = {
  name: string;
  /** What is wired in; default "gauge". */
  detail?: string;
  latest?: number;
  from: number;
  to: number;
  /** From here to `to` the scale is red. */
  redFrom?: number;
  /** `latest` is an angle in degrees, zero at the top, clockwise; `from`, `to` and `redFrom` don't count. */
  fullTurn?: boolean;
  unit?: string;
  idle?: boolean;
};

/** A full turn's long ticks, a quarter apart. */
const QUARTERS = [
  [-90, "−90°"],
  [0, "0°"],
  [90, "90°"],
  [180, "±180°"],
] as const;

/** A full turn's ticks, 15° apart. */
const TURN = Array.from({ length: 24 }, (_, i) => i * 15);

/** What a meter reads out: its range, and the true value in words whether the scale reaches it or not. */
function meter(name: string, from: number, to: number, latest: number | undefined, says: string) {
  return {
    role: "meter",
    "aria-label": name,
    "aria-valuemin": Math.min(from, to),
    "aria-valuemax": Math.max(from, to),
    "aria-valuenow": latest === undefined || Number.isNaN(latest) ? Math.min(from, to) : inRange(latest, from, to),
    "aria-valuetext": latest === undefined ? "no reading yet" : says,
  };
}

/** A Gauge: a needle over an arc of ticks, or over a full turn. The needle stops at the scale's end; the number doesn't. */
export function GaugeInstrument({
  name,
  detail = "gauge",
  latest,
  from,
  to,
  redFrom,
  fullTurn,
  unit,
  idle,
}: GaugeInstrumentProps) {
  const value = idle ? undefined : latest;
  const [lo, hi] = fullTurn ? [-180, 180] : [from, to];
  const r = fullTurn ? 84 : 92;
  const angle = (v: number) => (fullTurn ? v : -120 + 240 * fraction(v, lo, hi));
  const number = value === undefined ? "–" : dialText(value);
  const says = fullTurn && value !== undefined ? `${number}°` : value === undefined ? number : withUnit(value, unit);
  // about as long as the arc the labels stand along, in the drawing's own units
  const scale = fullTurn ? undefined : dialScale(lo, hi, 7, 260);
  return (
    <Instrument
      name={name}
      detail={detail}
      value={says}
      idle={idle}
      className={`gauge-instrument${fullTurn ? " full" : ""}`}
    >
      <div className="dial-face" {...meter(name, lo, hi, value, says)}>
        <svg viewBox={fullTurn ? "-90 -90 180 180" : "-98 -98 196 164"} aria-hidden="true">
          {fullTurn ? <circle className="dial-rail" r={r} /> : <path className="dial-rail" d={arc(r, -120, 120)} />}
          {!fullTurn && redFrom !== undefined && fraction(redFrom, from, to) < 1 && (
            <path className="dial-red" d={arc(r, angle(redFrom), 120)} />
          )}
          {scale
            ? [
                ...scale.minor.map((t) => (
                  <Spoke key={`m${t}`} className="dial-tick" deg={-120 + 240 * t} a={r - 7} b={r - 11} />
                )),
                ...scale.major.map((m) => {
                  const [x, y] = polar(r - 28, -120 + 240 * m.at);
                  return (
                    <g key={m.at}>
                      <Spoke className="dial-tick major" deg={-120 + 240 * m.at} a={r - 7} b={r - 15} />
                      <text className="dial-every" x={x} y={y + 4} textAnchor="middle">
                        {m.label}
                      </text>
                    </g>
                  );
                }),
                // a small card names its ends only
                <text key="from" className="dial-end" x={-80} y={64} textAnchor="middle">
                  {dialText(from)}
                </text>,
                <text key="to" className="dial-end" x={80} y={64} textAnchor="middle">
                  {dialText(to)}
                </text>,
              ]
            : [
                ...TURN.map((deg) => (
                  <Spoke
                    key={deg}
                    className={`dial-tick${deg % 90 ? "" : " major"}`}
                    deg={deg}
                    a={r - 7}
                    b={r - (deg % 90 ? 11 : 15)}
                  />
                )),
                ...QUARTERS.map(([deg, label]) => {
                  const [x, y] = polar(r - 34, deg);
                  return (
                    <text key={label} className="dial-every" x={x} y={y + 4} textAnchor="middle">
                      {label}
                    </text>
                  );
                }),
              ]}
          {value !== undefined && (fullTurn ? Number.isFinite(value) : !Number.isNaN(value)) && (
            <>
              <Spoke className="dial-needle" deg={angle(value)} a={-14} b={r - 10} />
              <circle className="dial-hub" r={6} />
            </>
          )}
        </svg>
        {!fullTurn && (
          <span className="dial-number" aria-hidden="true">
            <b>{number}</b>
            {unit && <small>{unit}</small>}
          </span>
        )}
      </div>
    </Instrument>
  );
}

export type LevelInstrumentProps = {
  name: string;
  /** What is wired in; default "level". */
  detail?: string;
  latest?: number;
  from: number;
  to: number;
  unit?: string;
  idle?: boolean;
};

/** A Level: a bar from zero (or from `from`, where the range doesn't go over zero) to the value. Outside its range it is
 *  in the danger colour: full to the side the value left by, or, where the bar starts at that end, empty in an outlined
 *  track (a full bar would read as full). The number says the true value. */
export function LevelInstrument({ name, detail = "level", latest, from, to, unit, idle }: LevelInstrumentProps) {
  const value = idle ? undefined : latest;
  const says = value === undefined ? "–" : withUnit(value, unit);
  const [track, width] = useWidth();
  const scale = endedScale(from, to, width < 150 ? 3 : width < 420 ? 5 : 9, width);
  const over = value !== undefined && value !== inRange(value, from, to) && !Number.isNaN(value);
  const zero = from * to < 0 ? fraction(0, from, to) : undefined;
  const start = fraction(barStart(from, to), from, to);
  const at = value === undefined || Number.isNaN(value) ? undefined : fraction(value, from, to);
  // out by the end the bar starts at: there is nothing to fill
  const pastStart = over && at === start;
  return (
    <Instrument
      name={name}
      detail={detail}
      value={says}
      idle={idle}
      className={`level-instrument${over ? " over" : ""}${pastStart ? " past-start" : ""}`}
    >
      <div className="dial-face" {...meter(name, from, to, value, says)}>
        <div ref={track} className="dial-track" aria-hidden="true">
          {at !== undefined && !pastStart && (
            <i
              className="dial-bar"
              style={{ left: `${Math.min(at, start) * 100}%`, width: `${Math.abs(at - start) * 100}%` }}
            />
          )}
          {zero !== undefined && <i className="dial-zero" style={{ left: `${zero * 100}%` }} />}
          <Labels major={scale.major} />
        </div>
      </div>
    </Instrument>
  );
}

// The page controlsBrowser.test.ts drives: the Board's Slider and Knob at its card sizes, each keeping what it sends
// (window.sent), and both before a run. Taller than its window, so a wheel that isn't taken scrolls it. ?theme=dark.
// ?late=<ms>: the host answers that long after it is sent a value, as a run does; window.say sets a control's value from
// outside, and window.stop ends its run.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { KnobInstrument, SliderInstrument, type SliderInstrumentProps } from "../../src/plot/InstrumentFaces.tsx";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";
document.documentElement.dataset.app = "simplicial";

const late = Number(new URLSearchParams(location.search).get("late") ?? 0);
const sent: [string, number][] = [];
const dragged: string[] = [];
const say: Record<string, (value: number) => void> = {};
const stop: Record<string, () => void> = {};
Object.assign(window, { sent, dragged, say, stop });

type Control = Omit<SliderInstrumentProps, "value" | "live" | "onChange"> & { live?: boolean };

/** A control as a host has it: the value it latched is the one it is shown. */
function Host({ as: Face, live = true, ...p }: Control & { as: typeof SliderInstrument }) {
  const [value, setValue] = useState(p.initial);
  const [going, setGoing] = useState(true);
  say[p.name] = setValue;
  stop[p.name] = () => setGoing(false);
  return (
    <Face
      {...p}
      value={value}
      live={live && going}
      onChange={(v) => {
        sent.push([p.name, v]);
        if (late) setTimeout(() => setValue(v), late);
        else setValue(v);
      }}
    />
  );
}

const SIZES = { compact: [1, 1], normal: [2, 1], large: [2, 2] } as const;
const slider = SliderInstrument,
  knob = KnobInstrument;
const trim = { from: -2, to: 2, initial: 0, unit: "rad/s" };

const cards: [string, keyof typeof SIZES, Control & { as: typeof SliderInstrument }][] = [
  ["slider", "normal", { as: slider, name: "target", from: 0, to: 10, initial: 7, unit: "rad/s" }],
  ["knob", "compact", { as: knob, name: "trim", ...trim }],
  ["stepped", "compact", { as: knob, name: "load", from: 0, to: 1, step: 0.05, initial: 0.2, unit: "Nm" }],
  ["small", "compact", { as: slider, name: "small", from: -1000, to: 1000, initial: 250 }],
  ["long", "compact", { as: slider, name: "long", from: -0.00001234, to: 0.00001234, initial: 0 }],
  ["still", "compact", { as: slider, name: "still", from: 0, to: 10, initial: 7, live: false }],
  ["rest", "compact", { as: knob, name: "rest", ...trim, initial: 1, live: false }],
  ["wide", "large", { as: slider, name: "wide", from: 0, to: 1, initial: 0.25 }],
  ["gain", "large", { as: knob, name: "gain", from: 0, to: 50, initial: 4 }],
];

createRoot(document.getElementById("root")!).render(
  <div style={{ display: "flex", flexWrap: "wrap", gap: 12, padding: 12, background: "var(--surface-panel)" }}>
    {cards.map(([id, size, control]) => {
      const [w, h] = SIZES[size];
      return (
        // draggable as the Board's card is while it is arranged
        <div
          key={id}
          id={id}
          className={`size-${size}`}
          style={{ width: 182 * w - 12, height: 128 * h - 12 }}
          draggable
          onDragStart={() => dragged.push(id)}
        >
          <Host {...control} />
        </div>
      );
    })}
    <div style={{ width: "100%", height: 900 }} />
  </div>,
);

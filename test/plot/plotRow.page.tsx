// The page plotRowBrowser.test.ts drives: one Scope's row at every width. sweep() gives it 2 to 26 signals in turn and
// every width from the narrowest to the widest; grow() gives it numbers that get longer as a run goes on.
import { remeasure, rowFault } from "./rowSweep.ts";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Scope } from "../../src/plot/scope/index.ts";
import type { ScopeChannel } from "../../src/plot/scope/types.ts";

declare global {
  interface Window {
    ready: () => Promise<number>;
    sweep: (counts: number[], from: number, to: number, step: number) => string[];
    grow: (counts: number[], from: number, to: number, step: number) => string[];
    /** A Scope of `n` signals, `width` wide, each last at 1.5 V; `live` false: a result; `small`: a small tile's. */
    scope: (n: number, width: number, live: boolean, small: boolean) => void;
    /** One sample more, `value` in every signal of the Scope `scope` drew. */
    next: (value: number) => void;
  }
}

const LONG = "Step response of the closed loop with the tuned controller";

const channelsOf = (n: number, bufs: { times: number[]; values: number[] }[]): ScopeChannel[] =>
  bufs.slice(0, n).map((buf, k) => ({ id: `s${k}`, label: `signal ${k + 1}`, unit: "V", buf }));

const box = document.getElementById("root")!;
box.style.cssText = "display:grid;height:300px;width:900px";
const errors: string[] = [];
const root = createRoot(box, { onUncaughtError: (e) => errors.push(String(e).slice(0, 90)) });
let mounts = 0;

/** A Scope of `n` signals; `value` is what each has last. */
function run(n: number, value: number, live = true, name = n % 2 ? LONG : "Scope", small = false) {
  const bufs = Array.from({ length: n }, () => ({ times: [0, 1], values: [0, value] }));
  const key = ++mounts;
  let version = 1;
  const draw = () =>
    flushSync(() =>
      root.render(
        <Scope
          key={key}
          // a long name on every other count: it must not take the keys' room
          name={name}
          channels={channelsOf(n, bufs)}
          version={version}
          live={live}
          small={small}
          settings={{}}
          onSettings={() => {}}
          taps={[{ id: "gain.y", label: "gain.y" }]}
          onTap={() => {}}
        />,
      ),
    );
  draw();
  return (next: number) => {
    for (const b of bufs) {
      b.times.push(b.times.length);
      b.values.push(next);
    }
    version++;
    draw();
  };
}

/** The first few faults: enough to read what went wrong. */
function faults(step: (note: (n: number, width: number) => void) => void) {
  const found: string[] = [];
  const note = (n: number, width: number) => {
    const fault = errors.shift() ?? rowFault(box, n);
    if (fault) found.push(`${n} signals at ${width}: ${fault}`);
    if (found.length > 4) throw new Error(found.join("\n"));
  };
  try {
    step(note);
  } catch (e) {
    found.push(String(e));
  }
  return found.slice(0, 5);
}

/** The page is ready once a row has been drawn in its fonts: in a fallback face the figures are all one width. */
window.ready = async () => {
  run(2, 1);
  await document.fonts.ready;
  return document.fonts.size;
};

window.scope = (n, width, live, small) => {
  box.style.width = `${width}px`;
  window.next = run(n, 1.5, live, "Scope", small);
};

window.sweep = (counts, from, to, step) =>
  faults((note) => {
    for (const n of counts) {
      run(n, 1);
      // each count at every `step`th width, from its own start: together they take every width
      for (let width = from + (n % step); width <= to; width += step) {
        box.style.width = `${width}px`;
        remeasure();
        note(n, width);
      }
    }
  });

window.grow = (counts, from, to, step) =>
  faults((note) => {
    for (const n of counts)
      for (let width = from; width <= to; width += step) {
        box.style.width = `${width}px`;
        const next = run(n, 1);
        remeasure();
        for (const value of [12.5, 1234.5, -12345.6, 1.2345678e7, -1.2345678e-7]) {
          next(value);
          note(n, width);
        }
      }
  });

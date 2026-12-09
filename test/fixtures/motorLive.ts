// A live run for the demo and the live tests: a DC motor driven by a controller's command that steps between +10 V
// and −6 V each second (`ctrl.u`, every 10 ms, held), its speed (`motor.w`) and current (`motor.i`) on the solver's
// 1 ms steps, a `step` event at each change of the command. `advance(s)` runs it on by `s` seconds of simulated time,
// the same rows each time for the same calls, so a test steps it exactly; `start()` runs it in real time.
import type { TomlTable } from "../../src/pbr/manifest.ts";
import { LiveResults } from "../../src/results/resultsLive.ts";

export const MOTOR_LIVE: TomlTable = {
  title: "Motor, running",
  results: {
    run: { status: "running", start: 0 },
    table: [
      { id: "main", kind: "variable" },
      { id: "ctrl", kind: "fixed", dt: 0.01 },
    ],
    signal: [
      { id: "motor.w", table: "main", name: "Motor speed", unit: "rad/s", path: "motor.inertia.w" },
      { id: "motor.i", table: "main", name: "Current", unit: "A", path: "motor.coil.i" },
      { id: "ctrl.u", table: "ctrl", name: "Command", unit: "V", path: "ctrl.u", interpolation: "hold" },
    ],
    view: [{ name: "Speed and command", mode: "time", signals: ["motor.w", "motor.i", "ctrl.u"] }],
  },
};

/** The command at `t`: +10 V in even seconds, −6 V in odd ones. */
const command = (t: number) => (Math.floor(t + 1e-9) % 2 === 0 ? 10 : -6);

export type MotorLive = {
  results: LiveResults;
  /** Simulated time so far. */
  readonly t: number;
  /** Run on by `seconds` of simulated time. */
  advance: (seconds: number) => void;
  /** Run in real time (at `speed` × real time) until `stop`. */
  start: (speed?: number) => void;
  stop: () => void;
};

export function motorLive(): MotorLive {
  const results = new LiveResults(MOTOR_LIVE);
  const h = 0.001;
  let k = 0; // steps taken
  let w = 0,
    i = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  const advance = (seconds: number) => {
    const until = Math.round((k * h + seconds) / h);
    const main: number[][] = [];
    const ctrl: number[][] = [];
    for (; k < until; k++) {
      const t = k * h;
      const u = command(t);
      if (k % 10 === 0) ctrl.push([t, u]);
      if (k && k % 1000 === 0) results.event({ t, kind: "step", name: `u ${u} V`, value: null, note: null });
      // An armature (R 1 Ω, L 5 mH, K 0.1) on an inertia with friction: speed and current, Euler steps.
      const di = (u - i * 1 - 0.1 * w) / 0.005;
      const dw = (0.1 * i - 0.002 * w) / 0.001;
      i += h * di;
      w += h * dw;
      main.push([t, w, i]);
    }
    results.append("main", main);
    results.append("ctrl", ctrl);
  };
  return {
    results,
    get t() {
      return k * h;
    },
    advance,
    start(speed = 1) {
      if (timer) return;
      let last = performance.now();
      timer = setInterval(() => {
        const now = performance.now();
        advance(((now - last) / 1000) * speed);
        last = now;
      }, 30);
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}

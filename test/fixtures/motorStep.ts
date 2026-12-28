// The mockup's motor step (results-format-0adc) as a real results file, written by the kit's ResultsWriter and read
// back by readResults: a DC motor's speed and current on the solver's variable steps (`main`), the controller's
// command at 10 ms held as stairs (`ctrl`), its mode on a `changes` table, a load put on at 1 s (an event), and two
// saved views. The demo, ResultsPlot's browser test and the UI example's Results plot section all draw it. `gain`
// changes the run (a run compared with it); the same gain gives the same bytes (bit-identical). `speedId` renames the
// speed signal (a model whose part was given another name).
import { memoryStore } from "../../src/pbr/write.ts";
import { readResults, type Results } from "../../src/results/resultsRead.ts";
import { ResultsWriter } from "../../src/results/resultsWrite.ts";

function speed(t: number, gain: number) {
  const tau = 0.12 / gain;
  const w = 104.6 * (1 - Math.exp(-t / tau) * (1 + t / tau));
  const dip = t >= 1 && t < 1.6 ? -18 * Math.exp(-(t - 1) / 0.08) * Math.sin(Math.min(Math.PI, (t - 1) * 18)) : 0;
  return Math.max(0, w + dip);
}
function current(t: number, gain: number) {
  const i0 = 10 * gain * Math.exp(-t / 0.15) * (t > 0 ? 1 : 0);
  const i1 = t >= 1 ? 8 * Math.exp(-(t - 1) / 0.2) : 0;
  return 1.2 + i0 + i1 - (t < 0.02 ? 1.2 * (1 - t / 0.02) : 0);
}
const command = (t: number, gain: number) =>
  (t < 0.3 ? 12 : t < 1 ? 7 : t < 1.4 ? 10.5 : 7.2) * (gain === 1 ? 1 : 0.95);

/** The motor step run as a read results file. */
export async function motorStep(opts: { gain?: number; title?: string; speedId?: string } = {}): Promise<Results> {
  const gain = opts.gain ?? 1;
  const speedId = opts.speedId ?? "motor.w";
  const w = new ResultsWriter({
    store: memoryStore(),
    manifest: {
      created: new Date("2026-12-09T14:42:09Z"),
      title: opts.title ?? "Motor step, pole-placed gain",
      origin: { app: "simplicial", app_version: "0.4.1", engine_version: "0.4.1" },
      results: {
        guaranteed: true,
        run: { status: "finished", start: 0, stop: 5 },
        solver: { name: "rk45", rtol: 1e-6 },
        table: [
          { id: "main", kind: "variable" },
          { id: "ctrl", kind: "fixed", dt: 0.01 },
          { id: "modes", kind: "changes" },
        ],
        signal: [
          { id: speedId, table: "main", name: "Motor speed", unit: "rad/s", path: "motor.inertia.w" },
          { id: "motor.i", table: "main", name: "Current", unit: "A", path: "motor.coil.i" },
          { id: "mass.s", table: "main", name: "Position", unit: "m", path: "load.mass.s" },
          { id: "ctrl.u", table: "ctrl", name: "Control", unit: "V", path: "ctrl.u", interpolation: "hold" },
          {
            id: "mode",
            table: "modes",
            name: "Mode",
            unit: "1",
            path: "ctrl.mode",
            type: "i64",
            interpolation: "hold",
          },
        ],
        view: [
          { name: "Motor step", mode: "time", signals: [speedId, "motor.i", "ctrl.u"] },
          {
            name: "Speed and command",
            mode: "time",
            signals: [speedId, "ctrl.u"],
            x: [0.8, 1.6],
            cursors: [1.0, 1.2],
            display_units: { [speedId]: "rpm" },
          },
        ],
      },
    },
  });
  // The solver's steps: small where the motor starts and where the load comes on, larger between.
  const main = await w.table("main", ["t", speedId, "motor.i", "mass.s"]);
  let s = 0;
  for (let t = 0, i = 0; t <= 5 + 1e-12; i++) {
    const at = Math.min(t, 5);
    await main.row([at, speed(at, gain), current(at, gain), s]);
    if (at === 5) break;
    const h = at < 0.2 || (at >= 1 && at < 1.3) ? 0.0005 : 0.002 + 0.0005 * Math.sin(i);
    // The load at 1 s is an event: two rows at t = 1, the left limit then the right.
    if (at < 1 && at + h >= 1) {
      await main.row([1, speed(1 - 1e-9, gain), current(1 - 1e-9, gain), s]);
      t = 1;
    } else t = at + h;
    s += (speed(at, gain) * h) / 400;
  }
  const ctrl = await w.table("ctrl", ["t", "ctrl.u"]);
  for (let k = 0; k <= 500; k++) await ctrl.row([k / 100, command(k / 100, gain)]);
  const modes = await w.table("modes", ["t", "mode"]);
  for (const [t, m] of [
    [0, 1n],
    [0.3, 2n],
    [1, 3n],
  ] as const)
    await modes.row([t, m]);
  await w.event({ t: 1, kind: "mode", name: "load on" });
  await w.event({ t: 5, kind: "stop", name: "stop" });
  const written = await w.finish();
  return readResults(await new Response(written.zip()).blob());
}

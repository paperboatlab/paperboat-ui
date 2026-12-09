// ResultsPlot (paperboat-ui#306; the approved mockup results-format-0adc): the mockup's motor step written as a real
// results file and drawn by the kit. `npm run demo`, then open demo/results.html (?theme=dark). The first plot compares
// the run with the same run from Julix (bit-identical); + compare adds a run with another gain. Under it, two plots
// with linked x, and a thumbnail; then a live run (stage 7), followed as it runs, and replayed to a playhead after it
// stopped, and the kit's Scope on the same run (its own props, a ScopeChannel per signal: the Scope is ResultsPlot in
// live mode). Narrow the window to see the bar and legend wrap.
// resultsBrowser.test.ts opens this page too: window.results says what the plots did, and window.results.live drives
// the live run (stop its clock, advance it, finish it, cut it at a playhead); window.results.scope is the Scope's
// settings as it last set them. ?still keeps the live run's clock off. The first plot's ⋯ › Export and Import (stage 8)
// save into window.results.exported (each file's path, type and bytes), as an app writes them; ?shell gives the page
// a Paperboat window's save dialog that answers at once (~/<the name>), else the path is typed.
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import type { TomlTable } from "../src/pbr/manifest.ts";
import { PlotLink } from "../src/plot/core/link.ts";
import { ResultsPlot, type ResultsPlotFile } from "../src/plot/ResultsPlot.tsx";
import type { LiveTrigger } from "../src/plot/resultsplot/live.ts";
import { Scope, type ScopeChannel, type ScopeSettings } from "../src/plot/scope/index.ts";
import type { LiveResults } from "../src/results/resultsLive.ts";
import type { Results } from "../src/results/resultsRead.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { type MotorLive, motorLive } from "../test/fixtures/motorLive.ts";
import { motorStep } from "../test/fixtures/motorStep.ts";

const q = new URLSearchParams(location.search);
const w = window as unknown as {
  results: {
    saved: TomlTable[];
    ready: boolean;
    compared: number;
    errors: string[];
    live?: MotorLive;
    triggers: (LiveTrigger | undefined)[];
    scope?: ScopeSettings;
    exported: { path: string; type: string; bytes: Uint8Array }[];
    imported: { title: string; signals: string[]; path: string | null }[];
    notices: string[];
  };
};
w.results = { saved: [], ready: false, compared: 0, errors: [], triggers: [], exported: [], imported: [], notices: [] };
if (q.has("shell"))
  (window as { paperboatShell?: unknown }).paperboatShell = {
    pickSave: async (name?: string) => `/home/demo/${name ?? "results"}`,
    pickFile: async () => null,
    pickFolder: async () => null,
    reveal: () => {},
  };
window.addEventListener("error", (e) => w.results.errors.push(`${e.message} ${e.error?.stack ?? ""}`));

const CSS = `
.demo { font: var(--size-sm) var(--font-sans); color: var(--text); background: var(--surface-ground); min-height: 100vh; padding: 16px; box-sizing: border-box; display: grid; gap: 16px; }
.demo h2 { font: 600 var(--size-xs) var(--font-sans); text-transform: uppercase; letter-spacing: 0.04em; margin: 0 0 6px; color: var(--text-muted); }
.demo .card { border: 1px solid var(--line); border-radius: var(--radius-lg); overflow: hidden; background: var(--surface-panel); }
.demo .tall { height: 340px; }
.demo .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
.demo .short { height: 260px; }
.demo .thumb { height: 170px; max-width: 420px; }
.demo .scope-card { height: 300px; display: grid; margin-top: 12px; }
.demo .live-keys { margin-top: 8px; font: var(--size-xs) var(--font-sans); display: flex; gap: 8px; align-items: center; }
`;

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [runs, setRuns] = useState<ResultsPlotFile[] | null>(null);
  const [imported, setImported] = useState<ResultsPlotFile | null>(null);
  const link = useMemo(() => new PlotLink(), []);
  useEffect(() => {
    void Promise.all([motorStep(), motorStep({ title: "Motor step, from Julix" })]).then(([a, b]) => {
      setRuns([
        { results: a, label: "motor-step.pbr" },
        { results: b, label: "motor-step-julix.pbr" },
      ]);
      w.results.ready = true;
    });
  }, []);
  if (!runs) return <div className="demo">Writing the results files…</div>;
  const main = runs[0].results as Results;
  return (
    <div className="demo">
      <style>{CSS}</style>
      <section>
        <h2>Results plot · compared</h2>
        <div className="card tall" id="main-plot">
          <ResultsPlot
            results={runs}
            onSaveView={(v) => w.results.saved.push(v)}
            onCompare={() =>
              void motorStep({ gain: 1.2, title: "Motor step, gain 1.2" }).then((r) => {
                w.results.compared++;
                setRuns((rs) => [...(rs ?? []), { results: r, label: "motor-step-gain.pbr" }]);
              })
            }
            onRemove={(i) => setRuns((rs) => (rs ?? []).filter((_, j) => j !== i))}
            home="/home/demo"
            save={async (path, data) => {
              w.results.exported.push({ path, type: data.type, bytes: new Uint8Array(await data.arrayBuffer()) });
            }}
            onImport={(r, path) => {
              w.results.imported.push({
                title: String(r.manifest.title ?? ""),
                signals: r.signals.map((x) => x.id),
                path,
              });
              setImported({ results: r, label: path ?? "imported" });
            }}
            onNotice={(text) => w.results.notices.push(text)}
          />
        </div>
      </section>
      {imported && (
        <section>
          <h2>Imported</h2>
          <div className="card short" id="imported-plot">
            <ResultsPlot results={[imported]} />
          </div>
        </section>
      )}
      <section>
        <h2>Linked x · a lane per unit</h2>
        <div className="row">
          <div className="card short" id="linked-a">
            <ResultsPlot results={[main]} link={link} />
          </div>
          <div className="card short" id="linked-b">
            <ResultsPlot results={[main]} link={link} view={main.views[1]} layout="lanes" />
          </div>
        </div>
      </section>
      <LiveSection />
      <section>
        <h2>Thumbnail</h2>
        <div className="card thumb">
          <ResultsPlot results={[main]} small />
        </div>
      </section>
    </div>
  );
}

/** A live run: followed as it runs (the last 4 s), then stopped and replayed to a playhead. */
function LiveSection() {
  const run = useMemo(() => motorLive(), []);
  const [state, setState] = useState<"running" | "stopped" | "replay">("running");
  const [playhead, setPlayhead] = useState(0);
  useEffect(() => {
    w.results.live = run;
    run.advance(1.5);
    if (!q.has("still")) run.start();
    return () => run.stop();
  }, [run]);
  const stop = () => {
    run.stop();
    run.results.finish();
    setPlayhead(run.t);
    setState("stopped");
  };
  return (
    <section>
      <h2>Live · a run as it runs, then replayed; the Scope on it</h2>
      <div className="card tall" id="live-plot">
        <ResultsPlot results={[run.results]} window={4} onTrigger={(t) => w.results.triggers.push(t)} />
      </div>
      <LiveScope run={run.results} live={state === "running"} replay={state === "replay"} />
      <div className="live-keys">
        {state === "running" ? (
          <button type="button" className="key sm" onClick={stop}>
            Stop the run
          </button>
        ) : (
          <label>
            Replay{" "}
            <input
              type="range"
              aria-label="Playhead"
              min={0}
              max={run.t}
              step={0.01}
              value={playhead}
              onChange={(e) => {
                const t = Number(e.target.value);
                setPlayhead(t);
                setState("replay");
                run.results.cut(t >= run.t ? null : t);
              }}
            />{" "}
            {playhead.toFixed(2)} s
          </label>
        )}
      </div>
    </section>
  );
}

/** The Scope's channels from a live run: each signal's samples as the run has them (up to a replay's playhead). */
const SCOPE_CHANNELS = [
  { id: "motor.w", label: "w", unit: "rad/s", table: "main" },
  { id: "motor.i", label: "i", unit: "A", table: "main" },
  { id: "ctrl.u", label: "u", unit: "V", table: "ctrl" },
];
const channelsOf = (r: LiveResults): ScopeChannel[] =>
  SCOPE_CHANNELS.map(({ table, ...c }) => {
    const d = r.doubles(table, c.id);
    const n = d?.n ?? 0;
    return { ...c, buf: { times: d ? d.t.subarray(0, n) : [], values: d ? d.v.subarray(0, n) : [] } };
  });

/** The kit's Scope on the live run, as Simplicial's Board shows one: its channels and their version, its settings kept
 * here as a Board keeps them (the last 4 s, tracking). */
function LiveScope({ run, live, replay }: { run: LiveResults; live: boolean; replay: boolean }) {
  const [version, setVersion] = useState(run.version);
  const [settings, setSettings] = useState<ScopeSettings>({ timeSpanMode: "tracking", window: 4 });
  w.results.scope = settings;
  useEffect(() => {
    let raf = 0;
    const stop = run.subscribe(() => {
      raf ||= requestAnimationFrame(() => {
        raf = 0;
        setVersion(run.version);
      });
    });
    return () => {
      stop();
      cancelAnimationFrame(raf);
    };
  }, [run]);
  const channels = useMemo(() => channelsOf(run), [run, version]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="scope-card" id="live-scope">
      <Scope
        name="scope1"
        channels={channels}
        version={version}
        live={live}
        replay={replay}
        settings={settings}
        onSettings={setSettings}
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);

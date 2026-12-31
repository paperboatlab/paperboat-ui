// The page fingerBrowser.test.ts drives: a Plot2D, a ResultsPlot and a Scope on the same samples, one under the other in
// a page that scrolls. window.limits is what the Plot2D last said it shows ([] before any move), window.picture(which)
// a plot's canvas as drawn and window.span() the ResultsPlot's x range; an error the page throws lands in window.errors.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { Scope } from "../../src/plot/scope/index.ts";
import { ScopeSource } from "../../src/plot/scope/source.ts";

const page = window as unknown as {
  limits: number[];
  picture: (which: string) => string;
  span: () => string;
  errors: string[];
};
page.errors = [];
page.limits = [];
window.addEventListener("error", (e) => page.errors.push(`${e.message} ${e.error?.stack ?? ""}`));
page.picture = (which) => document.querySelector<HTMLCanvasElement>(`${which} canvas`)!.toDataURL();
page.span = () => document.querySelector<HTMLElement>("#results .pb-results")!.dataset.span!;

const t = Array.from({ length: 401 }, (_, i) => i / 40);
const x = t.map((s) => Math.cos(2 * s));
const channels = [{ id: "x", label: "x", unit: "m", buf: { times: t, values: x } }];
const run = new ScopeSource().sync(channels, false, false);
const box = { height: 300, display: "grid" };

createRoot(document.getElementById("root")!).render(
  <>
    <div style={{ height: 100 }} />
    <div id="figure" style={box}>
      <Plot2D wheel="ctrl" series={[{ x: t, y: x, label: "x" }]} onViewChange={(v) => (page.limits = [...v.limits])} />
    </div>
    <div id="results" style={box}>
      <ResultsPlot wheel="ctrl" results={[run]} />
    </div>
    <div id="scope" style={box}>
      <Scope name="scope1" channels={channels} version={1} live={false} settings={{}} />
    </div>
    <div style={{ height: 1500 }} />
  </>,
);

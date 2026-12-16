// The page dblclickBrowser.test.ts drives: a Plot2D, a ResultsPlot and a Scope on the same samples, one under the
// other. window.span(which) is the x range a plot shows; an error the page throws lands in window.errors.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { Scope } from "../../src/plot/scope/index.ts";
import { ScopeSource } from "../../src/plot/scope/source.ts";

const page = window as unknown as { span: (which: string) => string; view: string; errors: string[] };
page.errors = [];
page.view = "";
window.addEventListener("error", (e) => page.errors.push(`${e.message} ${e.error?.stack ?? ""}`));
page.span = (which) =>
  which === "#figure" ? page.view : document.querySelector<HTMLElement>(`${which} .pb-results`)!.dataset.span!;

const t = Array.from({ length: 401 }, (_, i) => i / 40);
const x = t.map((s) => Math.cos(2 * s));
const channels = [{ id: "x", label: "x", unit: "m", buf: { times: t, values: x } }];
const run = new ScopeSource().sync(channels, false, false);
const box = { width: 600, height: 260, display: "grid" };

createRoot(document.getElementById("root")!).render(
  <>
    <div id="figure" style={box}>
      <Plot2D series={[{ x: t, y: x, label: "x" }]} onViewChange={(v) => (page.view = v.atHome ? "" : `${v.limits}`)} />
    </div>
    <div id="results" style={box}>
      <ResultsPlot results={[run]} />
    </div>
    <div id="scope" style={box}>
      <Scope name="scope1" channels={channels} version={1} live={false} settings={{}} />
    </div>
  </>,
);

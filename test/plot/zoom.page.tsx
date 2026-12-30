// The page zoomBrowser.test.ts drives: a Plot2D, a ResultsPlot and a Scope with a trigger on the same samples, in a box
// that can be zoomed as a Board's page is. window.zoom(page, box) sets the interface scale as a browser tab takes it and
// the box's zoom; window.span(which) is the x range a plot shows, window.level the trigger's level.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { Scope, type ScopeSettings } from "../../src/plot/scope/index.ts";
import { ScopeSource } from "../../src/plot/scope/source.ts";
import { applyScale, type Scale } from "../../src/theme/scale.ts";

const page = window as unknown as {
  zoom: (scale: Scale, box: number) => void;
  span: (which: string) => string;
  view: string;
  level: number;
  errors: string[];
};
page.errors = [];
page.view = "";
page.level = 0;
window.addEventListener("error", (e) => page.errors.push(`${e.message} ${e.error?.stack ?? ""}`));
page.zoom = (scale, box) => {
  applyScale(scale);
  document.getElementById("page")!.style.zoom = String(box);
};
page.span = (which) =>
  which === "#figure" ? page.view : document.querySelector<HTMLElement>(`${which} .pb-results`)!.dataset.span!;

const t = Array.from({ length: 401 }, (_, i) => i / 40);
const x = t.map((s) => Math.cos(2 * s));
const channels = [{ id: "x", label: "x", unit: "m", buf: { times: t, values: x } }];
const run = new ScopeSource().sync(channels, false, false);
const box = { width: 600, height: 260, display: "grid" };

function Screen() {
  const [settings, set] = useState<ScopeSettings>({ trigger: { source: "x", level: 0 } });
  page.level = settings.trigger?.level ?? 0;
  return <Scope name="scope1" channels={channels} version={1} live={false} settings={settings} onSettings={set} />;
}

createRoot(document.getElementById("root")!).render(
  <div id="page">
    <div id="figure" style={box}>
      <Plot2D series={[{ x: t, y: x, label: "x" }]} onViewChange={(v) => (page.view = v.atHome ? "" : `${v.limits}`)} />
    </div>
    <div id="results" style={box}>
      <ResultsPlot results={[run]} />
    </div>
    <div id="scope" style={box}>
      <Screen />
    </div>
  </div>,
);

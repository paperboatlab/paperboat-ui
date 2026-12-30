// The page plotBarBrowser.test.ts drives: the plots' row and bar (src/plot/bar/) where they fold. #many: a live Scope of
// 26 signals in a wide box, given another sample by window.step(). #low: a Scope lower than a short plot's limit.
// #figure: a figure with a title and two labelled curves, in a box whose height window.tall(px) sets.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { Scope, type ScopeSettings } from "../../src/plot/scope/index.ts";
import type { ScopeChannel } from "../../src/plot/scope/types.ts";

declare global {
  interface Window {
    step: () => void;
    tall: (px: number) => void;
  }
}

const bufs = Array.from({ length: 26 }, () => ({ times: [] as number[], values: [] as number[] }));
let now = 0;
const sample = () => {
  now += 1 / 30;
  bufs.forEach((b, k) => {
    b.times.push(now);
    b.values.push(2 + Math.sin(now * (1 + k / 7)));
  });
};
for (let i = 0; i < 300; i++) sample();

const channelsOf = (n: number): ScopeChannel[] =>
  bufs.slice(0, n).map((buf, k) => ({ id: `s${k}`, label: `signal ${k + 1}`, unit: "V", buf }));

function One({
  name,
  n,
  width,
  height,
  version,
}: Record<"n" | "width" | "height" | "version", number> & { name: string }) {
  const [settings, setSettings] = useState<ScopeSettings>({ window: 10, timeSpanMode: "tracking" });
  return (
    <div id={name} style={{ width, height, display: "grid" }}>
      <Scope
        name={name}
        channels={channelsOf(n)}
        version={version}
        live
        settings={settings}
        onSettings={setSettings}
        taps={[{ id: "gain.y", label: "gain.y" }]}
        onTap={() => {}}
      />
    </div>
  );
}

const x = Array.from({ length: 50 }, (_, i) => i / 5);

function Page() {
  const [version, setVersion] = useState(1);
  const [height, setHeight] = useState(300);
  window.step = () => {
    sample();
    setVersion((v) => v + 1);
  };
  window.tall = setHeight;
  return (
    <>
      <One name="many" n={26} width={760} height={300} version={version} />
      <One name="low" n={2} width={360} height={180} version={version} />
      <div id="figure" style={{ width: 420, height, display: "grid" }}>
        <Plot2D
          title="Step response"
          series={[
            { x, y: x.map((t) => 1 - Math.exp(-t)), label: "position" },
            { x, y: x.map((t) => Math.exp(-t)), label: "speed" },
          ]}
        />
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);

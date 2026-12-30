// The page plotMoreBrowser.test.ts drives: two live Scopes of 8 signals and what their popovers do. window.moreSize sets a
// Scope's box, window.moreSet its settings (a trigger turned on or off from outside the bar), window.moreStep runs both on.
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Scope, type ScopeSettings } from "../../src/plot/scope/index.ts";

declare global {
  interface Window {
    moreSize: (name: string, width: number, height: number) => void;
    moreSet: (name: string, patch: Partial<ScopeSettings>) => void;
    moreStep: (samples: number) => void;
  }
}

const bufs = Array.from({ length: 8 }, () => ({ times: [] as number[], values: [] as number[] }));
let now = 0;
const sample = () => {
  now += 1 / 30;
  bufs.forEach((b, k) => {
    b.times.push(now);
    b.values.push(Math.sin(2 * Math.PI * now * (1 + k / 7)));
  });
};
for (let i = 0; i < 90; i++) sample();
const channels = bufs.map((buf, k) => ({ id: `s${k}`, label: `signal ${k + 1}`, unit: "V", buf }));

const sizes: Record<string, (s: [number, number]) => void> = {};
const patches: Record<string, (p: Partial<ScopeSettings>) => void> = {};
let tick: () => void = () => {};

function One({ name, version }: { name: string; version: number }) {
  const [size, setSize] = useState<[number, number]>([700, 340]);
  const [settings, setSettings] = useState<ScopeSettings>({ window: 2, timeSpanMode: "tracking" });
  sizes[name] = setSize;
  patches[name] = (p) => setSettings((s) => ({ ...s, ...p }));
  return (
    <div id={name} style={{ width: size[0], height: size[1], display: "grid", marginBottom: 8 }}>
      <Scope
        name={name}
        channels={[...channels]}
        version={version}
        live
        settings={settings}
        onSettings={setSettings}
        taps={["gain.y", "sum.y", "step.y"].map((id) => ({ id, label: id }))}
        onTap={() => {}}
      />
    </div>
  );
}

function Page() {
  const [version, setVersion] = useState(1);
  tick = () => setVersion((v) => v + 1);
  return (
    <>
      <One name="one" version={version} />
      <One name="two" version={version} />
    </>
  );
}

window.moreSize = (name, width, height) => flushSync(() => sizes[name]([width, height]));
window.moreSet = (name, patch) => flushSync(() => patches[name](patch));
window.moreStep = (samples) => {
  for (let i = 0; i < samples; i++) sample();
  flushSync(tick);
};

createRoot(document.getElementById("root")!).render(<Page />);

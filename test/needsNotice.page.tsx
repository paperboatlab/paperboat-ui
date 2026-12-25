// The page needsNoticeBrowser.test.ts opens in Chromium: NeedsNotice with a short name, VehicleInterfaces 2.0.2 and a
// name of 40 letters, one row each with its own words and key (the long name in the words and the key too). `?w=` is the notice's width, `?theme=dark`.
// `?said`: a notice whose rows and title a test moves (window.work, window.retitle); window.said lists each thing its
// status line has held, the empty it starts with too.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { useTheme } from "../src/index.ts";
import { type NeedRow, NeedsNotice } from "../src/packages/index.ts";

const q = new URLSearchParams(location.search);
const need = (name: string, version: string, more: Partial<NeedRow> = {}): NeedRow => ({
  kind: "modelica-library",
  name,
  range: version,
  state: "missing",
  have: null,
  from: null,
  install: { package: name, version, update: false },
  sub: "Modelica library",
  ...more,
});
const needs = [
  need("IBPSA", "3.0.0", {
    state: "old",
    have: "2.1.0",
    install: { package: "IBPSA", version: "3.0.0", update: true },
  }),
  need("VehicleInterfaces", "2.0.2"),
  need("BuildingPerformanceSimulationLibraryKit", "1.12.0"),
  need("AixLib", "1.3.2", { state: "unknown", install: null }),
];
const none = () => {};

function App() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  return (
    <div
      style={{
        background: "var(--surface-panel)",
        boxSizing: "border-box",
        padding: 8,
        width: Number(q.get("w") ?? 1000) + 16,
      }}
    >
      <NeedsNotice
        title="PumpStation.mo uses 3 libraries you don't have."
        text="Read from its uses() annotation. The model opens; it checks once they are loaded."
        needs={needs}
        onInstall={none}
        onInstallAll={none}
        onFind={none}
        onHide={none}
      />
    </div>
  );
}

declare global {
  interface Window {
    said: string[];
    work: (name: string, work: NeedRow["work"]) => void;
    retitle: (title: string) => void;
  }
}
function Said() {
  const [rows, setRows] = useState(needs);
  const [title, setTitle] = useState("PumpStation.mo needs 4 libraries.");
  window.work = (name, work) => setRows((all) => all.map((r) => (r.name === name ? { ...r, work } : r)));
  window.retitle = setTitle;
  return <NeedsNotice title={title} needs={rows} onInstall={none} onHide={none} />;
}
window.said = [];
new MutationObserver(() => {
  const line = document.querySelector('.needs-notice [role="status"]');
  if (line && line.textContent !== window.said.at(-1)) window.said.push(line.textContent ?? "");
}).observe(document.body, { subtree: true, childList: true, characterData: true });

createRoot(document.getElementById("root") as HTMLElement).render(q.has("said") ? <Said /> : <App />);
